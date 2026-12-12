import { TABLE_REACH, tableHeight, type Box } from "$ui/minimal/tableFit";

/** the controls in a stage's bottom corners: the error button left, the keypad right */
const corners = (w: number, h: number, pad = { w: 300, h: 330 }, error = 140): Box[] => [
  { x: 0, y: h - error, w: error, h: error },
  { x: w - pad.w, y: h - pad.h, w: pad.w, h: pad.h },
];

describe("the minimal table's place on a wide screen", () => {
  it("is right in the middle when the controls are far enough to the sides", () => {
    // a very wide stage: the table is as tall as the stage, the controls sit beside it
    expect(tableHeight(2400, 1000, 1000 - 342, corners(2400, 1000))).toBe(1000);
  });

  it("moves up only as far as it must to clear the controls", () => {
    const [w, h] = [1100, 900];
    const least = h - 342;
    const tall = tableHeight(w, h, least, corners(w, h));
    // more centred than stacking the controls under the table, but not all the way
    expect(tall).toBeGreaterThan(least);
    expect(tall).toBeLessThan(h);
    // and the table's circle just clears the keypad's corner
    const r = (TABLE_REACH / 100) * Math.min(w, tall);
    const [cx, cy] = [w / 2, tall / 2];
    const [px, py] = [w - 300, h - 330];
    expect(Math.hypot(cx - px, cy - py)).toBeGreaterThanOrEqual(r - 1);
  });

  it("never goes below the height left above the controls, and always clears them", () => {
    for (const [w, h] of [
      [600, 900],
      [900, 700],
      [1300, 800],
      [1800, 1000],
    ] as const) {
      const least = h - 342;
      const tall = tableHeight(w, h, least, corners(w, h));
      expect(tall).toBeGreaterThanOrEqual(least);
      const r = (TABLE_REACH / 100) * Math.min(w, tall);
      // the keypad's top-left corner is outside the table's circle (or below the table area)
      const [px, py] = [w - 300, h - 330];
      const nearest = Math.hypot(Math.max(0, px - w / 2), Math.max(0, py - tall / 2));
      expect(nearest >= r - 1 || tall === least).toBe(true);
    }
  });
});
