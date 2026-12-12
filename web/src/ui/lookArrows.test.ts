import { placeArrows, scrawl, type Rect } from "$ui/lookArrows";

const panel: Rect = { x: 520, y: 260, w: 440, h: 380 };
// the classic option, inside the popup near its top
const button: Rect = { x: 544, y: 320, w: 392, h: 120 };
const aim = { x: button.x + button.w / 2, y: button.y + button.h / 2 };

describe("the theme chooser's arrows", () => {
  const arrows = placeArrows({ w: 1480, h: 900 }, panel, button);

  it("are five, from different directions", () => {
    expect(arrows).toHaveLength(5);
    const sides = new Set(
      arrows.map((a) => Math.round(Math.atan2(a.y - aim.y, a.x - aim.x) / (Math.PI / 4))),
    );
    expect(sides.size).toBe(5);
  });

  it("all point at the classic option, their tips at its edge", () => {
    for (const a of arrows) {
      const toward = (Math.atan2(aim.y - a.y, aim.x - a.x) * 180) / Math.PI;
      const off = Math.abs(((a.angle - toward + 540) % 360) - 180);
      expect(off).toBeLessThanOrEqual(4.01);
      // the tip: half a length from the middle, toward the button
      const t = (toward * Math.PI) / 180;
      const tip = { x: a.x + (Math.cos(t) * a.length) / 2, y: a.y + (Math.sin(t) * a.length) / 2 };
      const outside = Math.hypot(
        Math.max(button.x - tip.x, 0, tip.x - (button.x + button.w)),
        Math.max(button.y - tip.y, 0, tip.y - (button.y + button.h)),
      );
      expect(outside).toBeLessThan(30);
    }
  });

  it("stay on the screen", () => {
    for (const a of arrows) {
      expect(a.x - a.length / 2).toBeGreaterThanOrEqual(0);
      expect(a.y - a.length / 2).toBeGreaterThanOrEqual(0);
    }
  });

  it("are each drawn differently, and the same every time", () => {
    expect(new Set(arrows.map((a) => a.strokes.join(" "))).size).toBe(arrows.length);
    expect(placeArrows({ w: 1480, h: 900 }, panel, button)).toEqual(arrows);
    let seed = 1;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 50; i++) expect(scrawl(rand).length).toBeGreaterThanOrEqual(3);
  });
});
