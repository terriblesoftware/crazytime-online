import { bubbleAnchor, geometry, polar, rotateSeats, seatAngle } from "$scene/geometry";

describe("geometry", () => {
  it("doubles the sides for small tables", () => {
    expect(geometry(3).sides).toBe(6);
    expect(geometry(4).sides).toBe(8);
    expect(geometry(7).sides).toBe(7);
  });

  it("shrinks cards above eight players", () => {
    expect(geometry(8).card).toBe(8.6);
    expect(geometry(12).card).toBeLessThan(8.6);
  });

  it("puts you at the bottom and the next player to your left", () => {
    const you = polar(seatAngle(0, 6), 30);
    const next = polar(seatAngle(1, 6), 30);
    expect(you.y).toBeGreaterThan(70);
    expect(Math.abs(you.x - 50)).toBeLessThan(1e-9);
    expect(next.x).toBeLessThan(50);
  });

  it("keeps piles inside the felt and bubbles on screen for every table size", () => {
    for (let seats = 3; seats <= 12; seats++) {
      const g = geometry(seats);
      expect(g.pileRadius + g.card * 0.75).toBeLessThan(g.apothem);
      for (let i = 0; i < seats; i++) {
        const b = bubbleAnchor(i, g);
        expect(b.x).toBeGreaterThanOrEqual(14);
        expect(b.x).toBeLessThanOrEqual(86);
        expect(b.y).toBeGreaterThanOrEqual(13);
      }
    }
  });

  it("rotates seats so you come first", () => {
    expect(rotateSeats([1, 2, 3, 4], (s) => s === 3)).toEqual([3, 4, 1, 2]);
    expect(rotateSeats([1, 2, 3], (s) => s === 9)).toEqual([1, 2, 3]);
  });
});
