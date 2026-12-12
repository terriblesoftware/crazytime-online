import { placeArrows, placeLabel, scrawl, type Rect } from "$ui/lookArrows";

// the classic option, inside the popup near its top, and the words round it
const button: Rect = { x: 544, y: 320, w: 392, h: 120 };
const words: Rect[] = [
  { x: 640, y: 278, w: 200, h: 28 }, // "Choose a theme"
  { x: 830, y: 306, w: 110, h: 26 }, // the Recommended tape
  { x: 570, y: 366, w: 170, h: 26 }, // CLASSIC
  { x: 560, y: 520, w: 110, h: 26 }, // Minimal
];
const aim = { x: button.x + button.w / 2, y: button.y + button.h / 2 };

describe("the theme chooser's arrows", () => {
  const arrows = placeArrows({ w: 1480, h: 900 }, button, words);

  it("are four from round the top, from different directions", () => {
    expect(arrows).toHaveLength(4);
    const sides = new Set(
      arrows.map((a) => Math.round(Math.atan2(a.y - aim.y, a.x - aim.x) / (Math.PI / 4))),
    );
    expect(sides.size).toBe(arrows.length);
  });

  it("all point into the classic option, their tips near its edge", () => {
    for (const a of arrows) {
      const t = (a.angle * Math.PI) / 180;
      const [ux, uy] = [Math.cos(t), Math.sin(t)];
      const tip = { x: a.x + (ux * a.length) / 2, y: a.y + (uy * a.length) / 2 };
      const outside = Math.hypot(
        Math.max(button.x - tip.x, 0, tip.x - (button.x + button.w)),
        Math.max(button.y - tip.y, 0, tip.y - (button.y + button.h)),
      );
      expect(outside).toBeLessThan(30);
      // carried on from the tip, the line runs into the button
      const into = Array.from({ length: 60 }, (_, k) => ({
        x: tip.x + ux * k * 4,
        y: tip.y + uy * k * 4,
      })).some(
        (p) => p.x > button.x && p.x < button.x + button.w && p.y > button.y && p.y < button.y + button.h,
      );
      expect(into).toBe(true);
    }
  });

  it("never run over a word", () => {
    for (const a of arrows) {
      const t = (a.angle * Math.PI) / 180;
      for (let s = -0.5; s <= 0.5; s += 0.02) {
        const px = a.x + Math.cos(t) * s * a.length;
        const py = a.y + Math.sin(t) * s * a.length;
        const hit = words.some((r) => px > r.x && px < r.x + r.w && py > r.y && py < r.y + r.h);
        expect(hit).toBe(false);
      }
    }
  });

  it("are each drawn differently, plain arrows, and the same every time", () => {
    expect(new Set(arrows.map((a) => a.strokes.join(" "))).size).toBe(arrows.length);
    expect(placeArrows({ w: 1480, h: 900 }, button, words)).toEqual(arrows);
    let seed = 1;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 50; i++) {
      // a shaft (maybe twice) and a head (maybe gone over): no motion lines
      const strokes = scrawl(rand).length;
      expect(strokes).toBeGreaterThanOrEqual(3);
      expect(strokes).toBeLessThanOrEqual(5);
    }
  });
});

describe("the arrow from inside the other option, and the scribbled words", () => {
  // the gap in the minimal button between its name and its picture
  const gap: Rect = { x: 690, y: 500, w: 120, h: 100 };
  const arrows = placeArrows({ w: 1480, h: 900 }, button, words, gap);

  it("points straight up from the gap at the classic option", () => {
    expect(arrows).toHaveLength(5);
    const up = arrows.at(-1);
    expect(up).toBeDefined();
    if (!up) return;
    expect(Math.abs(up.angle + 90)).toBeLessThanOrEqual(3);
    expect(up.x).toBeGreaterThan(gap.x);
    expect(up.x).toBeLessThan(gap.x + gap.w);
    // its tip at the classic option's bottom edge
    expect(up.y - up.length / 2).toBeCloseTo(button.y + button.h - 4);
  });

  it('writes "pick this" before the tail of an arrow pointing rightwards, on the screen', () => {
    const label = placeLabel(arrows, { w: 1480, h: 900 }, 130, 44);
    expect(label).not.toBeNull();
    if (!label) return;
    expect(label.x - 130).toBeGreaterThanOrEqual(0);
    const leading = arrows.some((a) => {
      const t = (a.angle * Math.PI) / 180;
      const tail = { x: a.x - (Math.cos(t) * a.length) / 2, y: a.y - (Math.sin(t) * a.length) / 2 };
      return Math.hypot(tail.x - 8 - label.x, tail.y - label.y) < 1;
    });
    expect(leading).toBe(true);
  });
});
