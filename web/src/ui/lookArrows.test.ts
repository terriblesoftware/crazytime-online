import { SCRAWLS, placeArrows, scrawl, type Rect } from "$ui/lookArrows";

const panel: Rect = { x: 520, y: 260, w: 440, h: 380 };
// the classic option, inside the popup near its top
const button: Rect = { x: 544, y: 320, w: 392, h: 120 };
const aim = { x: button.x + button.w * 0.3, y: button.y + button.h / 2 };

describe("the theme chooser's arrows", () => {
  const arrows = placeArrows({ w: 1480, h: 900 }, panel, button);
  const scrawls = arrows.filter((a) => a.kind === "scribble");

  it("are a handful round the button, and the marquee beside the popup", () => {
    expect(scrawls).toHaveLength(SCRAWLS);
    expect(arrows.filter((a) => a.kind === "marquee")).toHaveLength(1);
  });

  it("stay close to the button", () => {
    for (const a of scrawls) {
      const distance = Math.hypot(a.x - (button.x + button.w / 2), a.y - (button.y + button.h / 2));
      expect(distance).toBeLessThan(Math.hypot(button.w, button.h) / 2 + 300);
    }
  });

  it("all point at the classic option", () => {
    for (const a of arrows) {
      const toward = (Math.atan2(aim.y - a.y, aim.x - a.x) * 180) / Math.PI;
      const off = Math.abs(((a.angle - toward + 540) % 360) - 180);
      expect(off).toBeLessThanOrEqual(4.01);
    }
  });

  it("stay off the popup and on the screen", () => {
    for (const a of scrawls) {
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

  it("are each drawn differently, and the same every time", () => {
    const drawings = new Set(scrawls.map((a) => a.strokes.join(" ")));
    expect(drawings.size).toBe(scrawls.length);
    expect(placeArrows({ w: 1480, h: 900 }, panel, button)).toEqual(arrows);
    // every scrawl has a shaft and a two-barbed head at least
    let seed = 1;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 50; i++) expect(scrawl(rand).length).toBeGreaterThanOrEqual(3);
  });

  it("keep out of the way on a phone, where the popup fills the screen", () => {
    const phone = placeArrows(
      { w: 390, h: 844 },
      { x: 16, y: 200, w: 358, h: 420 },
      { x: 40, y: 260, w: 310, h: 100 },
    );
    expect(phone.every((a) => a.kind === "scribble")).toBe(true);
  });
});
