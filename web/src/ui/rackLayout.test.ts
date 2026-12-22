import { MIN_CARD, rackLayout, rackPlaces } from "$ui/rackLayout";

describe("the rules rack", () => {
  it("lays three cards to a row in a column of the usual width", () => {
    expect(rackLayout(310, 8)).toEqual({ columns: 3, size: 98 });
    expect(rackLayout(332, 8)).toEqual({ columns: 3, size: 105 });
    expect(rackLayout(404, 8)).toEqual({ columns: 3, size: 129 });
  });

  it("lays two to a row when three would be too small to read", () => {
    const narrow = rackLayout(260, 8);
    expect(narrow.columns).toBe(2);
    expect(narrow.size).toBeGreaterThanOrEqual(MIN_CARD);
  });

  it("fills the rack's width, whatever the number of rules", () => {
    for (const width of [220, 300, 332, 380, 420]) {
      const { columns, size } = rackLayout(width, 8);
      expect(columns * size + (columns - 1) * 8).toBeLessThanOrEqual(width);
      expect(columns * size + (columns - 1) * 8).toBeGreaterThan(width - columns);
    }
  });

  it("shows empty places down to the bottom of the rack, in whole rows", () => {
    const layout = { columns: 3, size: 98 };
    expect(rackPlaces(2, layout, 330, 8)).toBe(9);
    expect(rackPlaces(2, layout, 309, 8)).toBe(6);
    // more cards than fit scroll; their last row is still a whole one
    expect(rackPlaces(10, layout, 330, 8)).toBe(12);
    expect(rackPlaces(0, layout, 40, 8)).toBe(0);
  });
});
