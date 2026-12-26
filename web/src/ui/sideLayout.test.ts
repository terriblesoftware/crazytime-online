import { sideLayout } from "$ui/sideLayout";

const plain = { larger: false, folded: false };

describe("the columns beside the classic table", () => {
  it("a squarer screen: the sidebar narrows, then the table gives way", () => {
    expect(sideLayout(1656, 984 + 16, plain)).toEqual({ side: { width: 300, zoom: 1 }, table: 984 });
    expect(sideLayout(1600, 1000, plain)).toEqual({ side: { width: 285, zoom: 1 }, table: 943 });
  });

  it("a wider one: the sidebar is drawn larger into what is left over, and the table keeps its size", () => {
    const { side, table } = sideLayout(1778, 1000, plain);
    expect(table).toBe(984);
    expect(side.width).toBe(300);
    expect(side.zoom).toBeCloseTo(358 / 300);
    // the rules column still has its widest
    expect(1778 - table - side.width * side.zoom - 16).toBeCloseTo(420);
    expect(sideLayout(2400, 1000, plain).side.zoom).toBe(1.3);
  });

  it("asked for larger, the table gives it the room", () => {
    const large = sideLayout(1600, 1067, { ...plain, larger: true });
    expect(large.side).toEqual({ width: 285, zoom: 1.3 });
    expect(large.table).toBeLessThan(sideLayout(1600, 1067, plain).table);
    expect(1600 - large.table - 285 * 1.3 - 16).toBeCloseTo(356);
  });

  it("folded away, the table gets its room", () => {
    expect(sideLayout(1600, 1067, { ...plain, folded: true }).table).toBeGreaterThan(
      sideLayout(1600, 1067, plain).table,
    );
  });
});
