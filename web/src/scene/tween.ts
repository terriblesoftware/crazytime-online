/** A tiny tween engine driven by the Pixi ticker. */

export type Ease = (t: number) => number;

export const ease = {
  linear: (t: number) => t,
  outCubic: (t: number) => 1 - (1 - t) ** 3,
  inCubic: (t: number) => t ** 3,
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  outBack: (t: number) => {
    const c = 1.70158;
    return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
  },
  /** stepped, for a pixel-art feel */
  steps: (n: number) => (t: number) => Math.min(1, Math.floor(t * n) / (n - 1)),
} satisfies Record<string, Ease | ((n: number) => Ease)>;

/** anything that can be destroyed (Pixi display objects); tweens on it stop once it is */
export interface Owner {
  readonly destroyed: boolean;
}

interface Running {
  elapsed: number;
  readonly delay: number;
  readonly duration: number;
  readonly update: (t: number) => void;
  readonly done: () => void;
  readonly owner: Owner | undefined;
  /** a pause (wait), not motion: it keeps its real length even with animations off */
  readonly hold: boolean;
}

export interface TweenOptions {
  readonly ms: number;
  readonly delay?: number;
  readonly ease?: Ease;
  /** stop (and resolve) silently once this is destroyed */
  readonly owner?: Owner;
}

function isOwner(value: unknown): value is Owner {
  return typeof value === "object" && value !== null && "destroyed" in value;
}

export class Tweens {
  #running = new Set<Running>();
  /** with animations off every motion is over at once (order and awaits still hold); pauses
   *  (wait) keep their length, so what the table shows stays up as long as with animations */
  instant = false;

  /** animate numeric properties of `target` to `values`; resolves when finished (or skipped) */
  to<K extends string>(
    target: NoInfer<Record<K, number>>,
    values: Partial<Record<K, number>>,
    options: TweenOptions,
  ): Promise<void> {
    const keys = Object.keys(values) as K[];
    const from = keys.map((key) => target[key]);
    const curve = options.ease ?? ease.outCubic;
    const owner = options.owner ?? (isOwner(target) ? target : undefined);
    return this.run({ ...options, owner }, (t) => {
      const k = curve(t);
      keys.forEach((key, i) => {
        const a = from[i] ?? 0;
        const b = values[key] ?? a;
        target[key] = a + (b - a) * k;
      });
    });
  }

  /** run `update(t)` with t from 0 to 1 */
  run(options: TweenOptions, update: (t: number) => void): Promise<void> {
    return new Promise((resolve) => {
      this.#running.add({
        elapsed: 0,
        delay: options.delay ?? 0,
        duration: Math.max(1, options.ms),
        update,
        done: resolve,
        owner: options.owner,
        hold: false,
      });
    });
  }

  /** a pause: unlike motion it lasts its real time even with animations off (bubbles stay up
   *  as long, a revealed card stays readable as long, the end of a round stays visible as long) */
  wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.#running.add({
        elapsed: 0,
        delay: 0,
        duration: Math.max(1, ms),
        update: () => undefined,
        done: resolve,
        owner: undefined,
        hold: true,
      });
    });
  }

  tick(deltaMs: number): void {
    for (const tween of this.#running) {
      const step = this.instant && !tween.hold ? 1e6 : deltaMs;
      if (tween.owner?.destroyed) {
        this.#running.delete(tween);
        tween.done();
        continue;
      }
      tween.elapsed += step;
      const t = (tween.elapsed - tween.delay) / tween.duration;
      if (t < 0) continue;
      try {
        tween.update(Math.min(1, t));
      } catch (error) {
        // one broken animation must never stop the others (or the render loop)
        console.error("tween failed", error);
        this.#running.delete(tween);
        tween.done();
        continue;
      }
      if (t >= 1) {
        this.#running.delete(tween);
        tween.done();
      }
    }
  }

  /** jump every running tween to its end state */
  finishAll(): void {
    for (const tween of this.#running) {
      try {
        if (!tween.owner?.destroyed) tween.update(1);
      } catch {
        // ignore: we are skipping anyway
      }
      tween.done();
    }
    this.#running.clear();
  }

  get active(): number {
    return this.#running.size;
  }
}
