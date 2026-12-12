import { MAX_CARD, MIN_CARD, rackLayout } from "$ui/rackLayout";

describe("the rules rack", () => {
  it("makes two rules as big as a narrow or a wide column allows", () => {
    // a narrow column (4:3 screens): one under the other, the column's width
    expect(rackLayout(200, 700, 2, 8)).toEqual({ columns: 1, size: 200 });
    // a wide one (16:9 and wider): side by side and big, not three small tracks with one empty
    expect(rackLayout(353, 700, 2, 8)).toEqual({ columns: 1, size: 260 });
    expect(rackLayout(560, 700, 2, 8)).toEqual({ columns: 2, size: 260 });
  });

  it("gets smaller only as more rules come in, keeping them all in view", () => {
    let last = Infinity;
    for (let n = 1; n <= 20; n++) {
      const { columns, size } = rackLayout(353, 640, n, 8);
      const rows = Math.ceil(n / columns);
      const inView = rows * size + (rows - 1) * 8 <= 640;
      // while they all fit, each new rule can only make the cards smaller
      if (inView) {
        expect(size).toBeLessThanOrEqual(last);
        last = size;
      }
      expect(size).toBeGreaterThanOrEqual(MIN_CARD);
      expect(columns * size + (columns - 1) * 8).toBeLessThanOrEqual(353);
    }
  });

  it("never goes below readable: too many rules scroll instead", () => {
    const { size, columns } = rackLayout(220, 300, 30, 8);
    expect(size).toBeGreaterThanOrEqual(MIN_CARD);
    expect(size).toBeLessThanOrEqual(MAX_CARD);
    expect(columns).toBe(2);
  });
});
