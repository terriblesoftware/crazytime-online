import { ACCESSORIES } from "$theme/art/accessories";
import { HAND_H, HAND_TIP_Y, HAND_W, type HandKind, handPixels } from "$theme/art/hands";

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
