/**
 * The theme chooser's arrows (D96): red arrows scattered round the popup, outside it, every one
 * pointing at the classic option, like arrows chalked on a wall round the right door. One of them
 * is the big marquee arrow with light bulbs. Pure: placed from the screen, the popup and the
 * target, the same every time for the same layout (a fixed seed). Unit-tested (lookArrows.test.ts).
 */

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface Arrow {
  /** the arrow's middle */
  readonly x: number;
  readonly y: number;
  /** its length (its height is about a third of that) */
  readonly length: number;
  /** degrees, clockwise from pointing right; the tip points at the target */
  readonly angle: number;
  readonly kind: "scribble" | "marquee";
  /** one of a few hand-drawn shapes */
  readonly variant: number;
  /** seconds, so they do not all wiggle in step */
  readonly delay: number;
}

/** a small seeded random generator (mulberry32) */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** the box an arrow of `length` covers, whatever its angle (a square round its middle) */
const boxOf = (x: number, y: number, length: number): Rect => ({
  x: x - length / 2,
  y: y - length / 2,
  w: length,
  h: length,
});

const overlaps = (a: Rect, b: Rect, margin = 0): boolean =>
  a.x < b.x + b.w + margin &&
  b.x < a.x + a.w + margin &&
  a.y < b.y + b.h + margin &&
  b.y < a.y + a.h + margin;

const inside = (a: Rect, screen: { w: number; h: number }): boolean =>
  a.x >= 4 && a.y >= 4 && a.x + a.w <= screen.w - 4 && a.y + a.h <= screen.h - 4;

/**
 * Arrows round `panel` on a `screen`, all pointing at `target` (a point inside the panel), none
 * over the panel or each other. A bigger screen gets more of them; a phone may get none.
 */
export function placeArrows(
  screen: { readonly w: number; readonly h: number },
  panel: Rect,
  target: { readonly x: number; readonly y: number },
  seed = 7,
): Arrow[] {
  const rand = random(seed);
  const arrows: Arrow[] = [];
  const taken: Rect[] = [];
  const angleTo = (x: number, y: number) => (Math.atan2(target.y - y, target.x - x) * 180) / Math.PI;

  // the big marquee arrow, level with the target, on whichever side has room (right first)
  const room = Math.max(screen.w - (panel.x + panel.w), panel.x) - 24;
  const big = Math.min(240, room);
  if (big >= 120) {
    const right = screen.w - (panel.x + panel.w) >= panel.x;
    const x = right ? panel.x + panel.w + 16 + big / 2 : panel.x - 16 - big / 2;
    const y = Math.min(Math.max(target.y, big / 6 + 8), screen.h - big / 6 - 8);
    arrows.push({ x, y, length: big, angle: angleTo(x, y), kind: "marquee", variant: 0, delay: 0 });
    // its own box is long and flat
    taken.push({ x: x - big / 2, y: y - big / 5, w: big, h: (big * 2) / 5 });
  }

  // the scribbles: as many as fit (up to 14), anywhere round the panel
  const want = Math.min(14, Math.floor((screen.w * screen.h) / 90_000));
  const cx = panel.x + panel.w / 2;
  const cy = panel.y + panel.h / 2;
  const reach = Math.hypot(screen.w, screen.h) / 2;
  for (let tries = 0; tries < 400 && arrows.length < want + 1; tries++) {
    const around = rand() * Math.PI * 2;
    const length = 70 + rand() * 70;
    const out = Math.hypot(panel.w, panel.h) / 2 + 20 + rand() * reach * 0.6;
    const x = cx + Math.cos(around) * out;
    const y = cy + Math.sin(around) * out;
    const box = boxOf(x, y, length);
    if (!inside(box, screen) || overlaps(box, panel, 8) || taken.some((t) => overlaps(box, t, 6))) continue;
    taken.push(box);
    arrows.push({
      x,
      y,
      length,
      // a little off, as if drawn quickly by hand
      angle: angleTo(x, y) + (rand() - 0.5) * 8,
      kind: "scribble",
      variant: Math.floor(rand() * 3),
      delay: rand() * 1.2,
    });
  }
  return arrows;
}
