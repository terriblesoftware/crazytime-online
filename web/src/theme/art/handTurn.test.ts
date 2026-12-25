import { ACCESSORIES } from "$theme/art/accessories";
import { HAND_H, HAND_W, handPixels } from "$theme/art/hands";
import { TURN_FRAMES, TURN_MS, along, easeTurn, handModel, stepTurn, turnedHand } from "$theme/art/handTurn";

const FRAMES = Array.from({ length: TURN_FRAMES + 1 }, (_, i) => i / TURN_FRAMES);
const filled = (frame: Uint8ClampedArray) =>
  Array.from({ length: HAND_W * HAND_H }, (_, i) => (frame[i * 4 + 3] ?? 0) > 0);
/** the width of the hand in some rows, on average */
const width = (shape: readonly boolean[], from: number, to: number) =>
  shape.slice(from * HAND_W, to * HAND_W).filter(Boolean).length / (to - from);

describe.each(ACCESSORIES)("a hand wearing %s, turned over", (accessory) => {
  const skin = { Human: { tone: 1, accessory } };
  const model = handModel(skin);
  const shapes = FRAMES.map((turn) => filled(turnedHand(model, turn)));

  it("begins as its back and ends as its palm", () => {
    for (const [shape, kind] of [[shapes[0], "right"] as const, [shapes.at(-1), "palm"] as const]) {
      const sprite = new Set(handPixels(kind, skin).map(([x, y]) => y * HAND_W + x));
      const off = shape?.filter((is, at) => is !== sprite.has(at)).length ?? Infinity;
      // (the watch hangs over the wrist, and the bandage has a loose end)
      expect(off).toBeLessThan(sprite.size * 0.05);
    }
  });

  it("is a solid hand all the way: never thin, nowhere open", () => {
    for (const shape of shapes) {
      expect(width(shape, 26, 36)).toBeGreaterThan(8);
      expect(width(shape, 10, 18)).toBeGreaterThan(4);
      for (let y = 26; y < HAND_H; y++) {
        const row = shape.slice(y * HAND_W, (y + 1) * HAND_W);
        expect(row.slice(row.indexOf(true), row.lastIndexOf(true)).every(Boolean)).toBe(true);
      }
    }
  });
});

describe("the way of the thumb", () => {
  const model = handModel({ Human: { tone: 1, accessory: null } });
  /** how far the hand reaches left and right of the arm, in the thumb's rows */
  const reach = (turn: number) => {
    const shape = filled(turnedHand(model, turn));
    const columns = shape.flatMap((is, at) =>
      is && at >= 20 * HAND_W && at < 26 * HAND_W ? [at % HAND_W] : [],
    );
    return { left: Math.min(...columns), right: Math.max(...columns) };
  };
  it("is from the left, where a right hand's is with its back up, over to the right", () => {
    expect(reach(0).left).toBeLessThan(3);
    expect(reach(0.5).left).toBeGreaterThan(5);
    expect(reach(0.5).right).toBeLessThan(24);
    expect(reach(1).right).toBeGreaterThan(25);
  });
});

describe("the turn's timing", () => {
  it("goes there in its time, and stays", () => {
    expect(stepTurn(0, 1, TURN_MS / 2)).toBe(0.5);
    expect(stepTurn(0.9, 1, TURN_MS)).toBe(1);
    expect(stepTurn(1, 1, 16)).toBe(1);
    expect(stepTurn(0, 0, 16)).toBe(0);
  });
  it("turns back from where it is", () => {
    expect(stepTurn(0.6, 0, 0)).toBe(0.6);
    expect(stepTurn(0.6, 0, TURN_MS / 10)).toBeCloseTo(0.5);
    expect(stepTurn(0.05, 0, TURN_MS)).toBe(0);
  });
  it("never overshoots or goes back, and is the same both ways", () => {
    const turns = FRAMES.map(easeTurn);
    expect(turns[0]).toBe(0);
    expect(turns.at(-1)).toBe(1);
    turns.forEach((turn, i) => {
      if (i) expect(turn).toBeGreaterThan(turns[i - 1] ?? 0);
      expect(turn + easeTurn(1 - i / TURN_FRAMES)).toBeCloseTo(1);
    });
  });
});

it("a line through points is level beyond its ends", () => {
  const line = [
    [2, 10],
    [4, 20],
  ] as const;
  expect([0, 2, 3, 4, 9].map((at) => along(line, at))).toEqual([10, 10, 15, 20, 20]);
});
