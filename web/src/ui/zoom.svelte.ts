import { session } from "$app/session.svelte";

/**
 * The whole UI is laid out for one reference screen and scaled to fit the real one, so it looks
 * the same on every screen: only the aspect ratio changes the layout, never the pixel count.
 * - Classic: always scaled to the reference (up on big screens, down on small laptops).
 * - Minimal, wide layouts: scaled up on big screens, never down (a landscape phone keeps its own
 *   compact layout).
 * - Minimal on a phone held upright: not scaled; that layout is made for the phone's own size.
 * Applied as CSS zoom on the app (App.svelte); the classic table's renderer reads it to stay sharp.
 */
export const REFERENCE = { width: 1600, height: 1000 } as const;

/** ms without a change after which the window's size counts as settled */
const RESTS_MS = 250;

class Zoom {
  #width = $state(innerWidth);
  #height = $state(innerHeight);

  /** the window's size is changing right now (its edge is being dragged) */
  #moving = false;
  /** its size when it last came to rest (a new object each time) */
  #rest = $state.raw({ width: innerWidth, height: innerHeight });

  constructor() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const measure = () => {
      if (this.#width === innerWidth && this.#height === innerHeight) return;
      this.#width = innerWidth;
      this.#height = innerHeight;
      this.#moving = true;
      clearTimeout(timer);
      timer = setTimeout(() => {
        this.#moving = false;
        this.#rest = { width: innerWidth, height: innerHeight };
      }, RESTS_MS);
    };
    addEventListener("resize", measure);
    // a phone's address bar sliding in or out, or the phone turned: not every browser tells the
    // window of it (or tells it before the size has changed)
    window.visualViewport?.addEventListener("resize", measure);
    addEventListener("pageshow", measure);
  }

  /** the window's size is changing: what is costly to fit to it can wait for `settled` */
  get moving(): boolean {
    return this.#moving;
  }
  /** how much the UI is scaled, once the window rests; whoever reads it runs again at every rest */
  get settled(): number {
    return this.#scale(this.#rest);
  }

  /** how much the UI is scaled */
  get value(): number {
    return this.#scale({ width: this.#width, height: this.#height });
  }
  #scale({ width, height }: { width: number; height: number }): number {
    const fit = Math.min(width / REFERENCE.width, height / REFERENCE.height);
    if (session.settings.look === "classic") return fit;
    if (height > width) return 1;
    return Math.max(1, fit);
  }
  /**
   * how much the popups over everything are scaled (the theme chooser, toasts, the connection
   * banner): like the app, but never down (they must stay readable on a phone, whatever look)
   */
  get overlay(): number {
    return Math.max(1, this.value);
  }
  /** the screen in the UI's own (unscaled) pixels */
  get width(): number {
    return this.#width / this.value;
  }
  get height(): number {
    return this.#height / this.value;
  }
}

export const zoom = new Zoom();
