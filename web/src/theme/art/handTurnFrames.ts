import { whenIdle } from "$lib/idle";
import type { HandSkin } from "$protocol/generated/HandSkin";
import { HAND_H, HAND_W, skinKey } from "$theme/art/hands";
import { type HandModel, TURN_FRAMES, handModel, turnedHand } from "$theme/art/handTurn";

/** a frame takes a few ms at most; there has to be this much time left before the next one is drawn */
const SPARE_MS = 5;
/** and it does not wait longer than this for one, ms */
const LATEST_MS = 500;

/** the turning hand of a skin (theme/art/handTurn), its frames drawn once */
export class TurnFrames {
  #model: HandModel | undefined;
  readonly #frames = new Map<number, ImageData>();

  constructor(readonly skin: HandSkin) {}

  at(frame: number): ImageData {
    let image = this.#frames.get(frame);
    if (!image) {
      this.#model ??= handModel(this.skin);
      image = new ImageData(turnedHand(this.#model, frame / TURN_FRAMES), HAND_W, HAND_H);
      this.#frames.set(frame, image);
    }
    return image;
  }

  /** draws the frames ahead of time, whenever there is nothing else to do; returns what stops it */
  prepare(): () => void {
    let next = 0;
    let stop = () => {};
    const work = (spare: () => number) => {
      if (!this.#model) this.#model = handModel(this.skin);
      else
        do this.at(next++);
        while (next <= TURN_FRAMES && spare() > SPARE_MS);
      if (next <= TURN_FRAMES) stop = whenIdle(work, LATEST_MS);
    };
    stop = whenIdle(work, LATEST_MS);
    return () => stop();
  }
}

let latest: { readonly key: string; readonly frames: TurnFrames } | undefined;

/** the frames for a skin (those of the last one asked for are kept) */
export function turnFrames(skin: HandSkin): TurnFrames {
  const key = skinKey(skin);
  if (latest?.key !== key) latest = { key, frames: new TurnFrames(skin) };
  return latest.frames;
}
