import { describe, expect, it } from "vitest";
import { tableRoom } from "$lib/tableRoom";

describe("the room round the classic table", () => {
  it("a tall room: as wide as it is, the corners up and down", () => {
    expect(tableRoom(900, 1016)).toEqual({ size: 900, left: 0, top: 58, out: { x: 0, y: 58 } });
  });

  it("a wide room: as high as it is but for the margin, the corners out to the sides", () => {
    expect(tableRoom(1200, 1000)).toEqual({ size: 984, left: 108, top: 8, out: { x: 108, y: 8 } });
  });

  it("an extreme one: the corner things stay within reach of the table", () => {
    const { size, left, out } = tableRoom(3000, 1000);
    expect(left).toBe(1008);
    expect(out.x).toBeCloseTo(size * 0.3);
    expect(tableRoom(500, 2000).out.y).toBeCloseTo(150);
  });

  it("no room yet", () => {
    expect(tableRoom(0, 0)).toEqual({ size: 0, left: 0, top: 0, out: { x: 0, y: 0 } });
  });
});
