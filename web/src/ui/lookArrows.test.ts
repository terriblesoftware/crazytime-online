import { placeArrows, type Rect } from "$ui/lookArrows";

const panel: Rect = { x: 520, y: 260, w: 440, h: 380 };
const target = { x: 740, y: 380 };

describe("the theme chooser's arrows", () => {
  const arrows = placeArrows({ w: 1480, h: 900 }, panel, target);

  it("fill a big screen, one of them the marquee", () => {
    expect(arrows.length).toBeGreaterThanOrEqual(8);
    expect(arrows.filter((a) => a.kind === "marquee")).toHaveLength(1);
  });

  it("all point at the classic option", () => {
    for (const a of arrows) {
      const toward = (Math.atan2(target.y - a.y, target.x - a.x) * 180) / Math.PI;
      const off = Math.abs(((a.angle - toward + 540) % 360) - 180);
      expect(off).toBeLessThanOrEqual(4.01);
    }
  });

  it("stay off the popup and on the screen", () => {
    for (const a of arrows) {
      if (a.kind !== "scribble") continue;
      const half = a.length / 2;
      const clear =
        a.x + half < panel.x ||
        a.x - half > panel.x + panel.w ||
        a.y + half < panel.y ||
        a.y - half > panel.y + panel.h;
      expect(clear).toBe(true);
      expect(a.x - half).toBeGreaterThanOrEqual(0);
      expect(a.y + half).toBeLessThanOrEqual(900);
    }
  });

  it("are the same every time (no jumping about on a redraw)", () => {
    expect(placeArrows({ w: 1480, h: 900 }, panel, target)).toEqual(arrows);
  });

  it("keep out of the way on a phone, where the popup fills the screen", () => {
    const phone = placeArrows({ w: 390, h: 844 }, { x: 16, y: 200, w: 358, h: 420 }, { x: 195, y: 300 });
    expect(phone.every((a) => a.kind === "scribble")).toBe(true);
  });
});
