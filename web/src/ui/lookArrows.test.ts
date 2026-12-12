import { placeArrows, scrawl, type Rect } from "$ui/lookArrows";

const panel: Rect = { x: 520, y: 260, w: 440, h: 380 };
// the classic option, inside the popup near its top
const button: Rect = { x: 544, y: 320, w: 392, h: 120 };
const aim = { x: button.x + button.w / 2, y: button.y + button.h / 2 };

describe("the theme chooser's arrows", () => {
  const arrows = placeArrows({ w: 1480, h: 900 }, panel, button);

  it("are four or five, from different directions", () => {
    expect(arrows.length).toBeGreaterThanOrEqual(4);
    expect(arrows.length).toBeLessThanOrEqual(5);
    const sides = new Set(
      arrows.map((a) => Math.round(Math.atan2(a.y - aim.y, a.x - aim.x) / (Math.PI / 4))),
    );
    expect(sides.size).toBeGreaterThanOrEqual(4);
  });

  it("all point at the classic option, none from below it (that would cross the other option)", () => {
    for (const a of arrows) {
      const toward = (Math.atan2(aim.y - a.y, aim.x - a.x) * 180) / Math.PI;
      const off = Math.abs(((a.angle - toward + 540) % 360) - 180);
      expect(off).toBeLessThanOrEqual(4.01);
      expect(a.y).toBeLessThanOrEqual(button.y + button.h);
    }
  });

  it("stay off the popup and on the screen", () => {
    for (const a of arrows) {
      const half = a.length / 2;
      const clear =
        a.x + half < panel.x ||
        a.x - half > panel.x + panel.w ||
        a.y + half < panel.y ||
        a.y - half > panel.y + panel.h;
      expect(clear).toBe(true);
      expect(a.x - half).toBeGreaterThanOrEqual(0);
      expect(a.y - half).toBeGreaterThanOrEqual(0);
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
