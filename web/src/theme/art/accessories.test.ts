import { ACCESSORIES } from "$theme/art/accessories";
import type { HandSkin } from "$protocol/generated/HandSkin";
import { flatColours } from "$theme/art/flatHand";
import { handModel } from "$theme/art/handTurn";
import {
  DEFAULT_SKIN,
  HAND_H,
  HAND_TIP_Y,
  HAND_W,
  type HandKind,
  handPixels,
  skinKey,
} from "$theme/art/hands";

const KINDS: readonly HandKind[] = ["left", "right", "palm"];
const worn = ACCESSORIES.flatMap((accessory) => KINDS.map((kind) => ({ accessory, kind })));

describe("hands with something on", () => {
  it.each(worn)("$accessory, $kind: stays in the box, and reaches as far as a bare hand", (look) => {
    const draw = (accessory: typeof look.accessory) =>
      handPixels(look.kind, { Human: { tone: 1, accessory } });
    const pixels = draw(look.accessory);
    expect(pixels.filter(([x, y]) => x < 0 || y < 0 || x >= HAND_W || y >= HAND_H)).toEqual([]);
    const top = (all: typeof pixels) => Math.min(...all.map(([, y]) => y));
    // (a mitten is a row or two longer or shorter than fingers)
    expect(Math.abs(top(pixels) - top(draw(null)))).toBeLessThanOrEqual(1 + HAND_TIP_Y);
    expect(pixels.every(([, , colour]) => /^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(colour))).toBe(true);
  });
});

/** a newer server's skins, for a page that does not know them */
describe("a skin this page cannot draw", () => {
  it.each([
    ["wears something new: the hand without it", { Human: { tone: 1, accessory: "Oven" } }],
    ["is of a new kind: the usual hand", { Alien: { eyes: 3 } }],
  ])("%s", (_, unknown) => {
    const skin = unknown as unknown as HandSkin;
    expect(handPixels("right", skin)).toEqual(handPixels("right", DEFAULT_SKIN));
    expect(flatColours(skin)).toEqual(flatColours(DEFAULT_SKIN));
    expect(handModel(skin)).toEqual(handModel(DEFAULT_SKIN));
    expect(skinKey(skin)).toBe(skinKey(DEFAULT_SKIN));
  });
});
