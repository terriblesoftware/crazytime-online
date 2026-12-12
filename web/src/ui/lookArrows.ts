/**
 * The theme chooser's arrows (D96): a handful of red arrows scrawled close round the classic
 * option (outside the popup), every one pointing at it, each drawn in its own hurried way, like
 * arrows chalked on a wall round the right door; and beside the popup the big marquee arrow with
 * light bulbs. Pure: placed from the screen, the popup and the button, the same every time for
 * the same layout (a fixed seed). Unit-tested (lookArrows.test.ts).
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
  /** a scribble's strokes, pointing right in a 100 × 40 box (each one drawn differently) */
  readonly strokes: readonly string[];
  /** a scribble's pen, thicker or thinner */
  readonly pen: number;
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

const f = (n: number) => n.toFixed(1);

/**
 * One arrow scrawled in a hurry, pointing right in a 100 × 40 box: a wobbly shaft (sometimes
 * gone over twice), a lopsided head with uneven barbs (sometimes scribbled over), now and then a
 * couple of motion lines at its tail. No two come out alike.
 */
export function scrawl(rand: () => number): string[] {
  const jitter = (n: number) => (rand() - 0.5) * n;
  const tipX = 92 + jitter(6);
  const tipY = 20 + jitter(6);
  const tailX = 6 + rand() * 14;
  const tailY = 20 + jitter(12);
  // the shaft: a curve that sags or bulges, sometimes drawn twice, a little apart
  const bend = jitter(16);
  const shaft = (dy: number) =>
    `M${f(tailX + jitter(4))} ${f(tailY + dy)} Q${f((tailX + tipX) / 2 + jitter(10))} ${f(20 + bend + dy)} ${f(tipX - 2 + jitter(3))} ${f(tipY + dy * 0.4)}`;
  const strokes = [shaft(0)];
  if (rand() < 0.45) strokes.push(shaft(jitter(7) || 3));
  // the head: two barbs of different lengths and angles, the tip not quite meeting
  const barb = (side: number) => {
    const length = 14 + rand() * 12;
    const angle = (150 + jitter(30)) * (Math.PI / 180) * side;
    return `M${f(tipX + jitter(2))} ${f(tipY + jitter(2))} L${f(tipX + Math.cos(angle) * length)} ${f(tipY + Math.sin(angle) * length)}`;
  };
  strokes.push(barb(1), barb(-1));
  // gone over again, a bit off
  if (rand() < 0.35) strokes.push(barb(rand() < 0.5 ? 1 : -1));
  // motion lines at the tail
  if (rand() < 0.3) {
    for (const dy of [-7, 7]) {
      const x = tailX - 4 + jitter(4);
      strokes.push(
        `M${f(x - 8 - rand() * 6)} ${f(tailY + dy + jitter(3))} L${f(x)} ${f(tailY + dy + jitter(3))}`,
      );
    }
  }
  return strokes;
}

/**
 * Arrows round `panel` on a `screen`, all pointing at `target` (a point inside the panel), none
 * over the panel or each other. A bigger screen gets more of them; a phone may get none.
 */
export function placeArrows(
  screen: { readonly w: number; readonly h: number },
  panel: Rect,
  target: Rect,
  seed = 7,
): Arrow[] {
  const rand = random(seed);
  const arrows: Arrow[] = [];
  const taken: Rect[] = [];
  const aim = { x: target.x + target.w * 0.3, y: target.y + target.h / 2 };
  const angleTo = (x: number, y: number) => (Math.atan2(aim.y - y, aim.x - x) * 180) / Math.PI;

  // the big marquee arrow, level with the target, on whichever side has room (right first)
  const room = Math.max(screen.w - (panel.x + panel.w), panel.x) - 24;
  const big = Math.min(240, room);
  if (big >= 120) {
    const right = screen.w - (panel.x + panel.w) >= panel.x;
    const x = right ? panel.x + panel.w + 16 + big / 2 : panel.x - 16 - big / 2;
    const y = Math.min(Math.max(aim.y, big / 6 + 8), screen.h - big / 6 - 8);
    arrows.push({ x, y, length: big, angle: angleTo(x, y), kind: "marquee", strokes: [], pen: 0, delay: 0 });
    // its own box is long and flat
    taken.push({ x: x - big / 2, y: y - big / 5, w: big, h: (big * 2) / 5 });
  }

  // the scrawls: SCRAWLS of them, as close round the button as they fit (outside the popup)
  const cx = target.x + target.w / 2;
  const cy = target.y + target.h / 2;
  const candidates: { x: number; y: number; length: number; distance: number }[] = [];
  for (let i = 0; i < 600; i++) {
    const around = rand() * Math.PI * 2;
    const length = 84 + rand() * 50;
    // from just outside the button's reach to a couple of hundred pixels further
    const distance = Math.hypot(target.w, target.h) / 2 + 40 + rand() * 280;
    candidates.push({
      x: cx + Math.cos(around) * distance,
      y: cy + Math.sin(around) * distance,
      length,
      distance,
    });
  }
  candidates.sort((a, b) => a.distance - b.distance);
  for (const c of candidates) {
    if (arrows.length - (big >= 120 ? 1 : 0) >= SCRAWLS) break;
    const box = boxOf(c.x, c.y, c.length);
    if (!inside(box, screen) || overlaps(box, panel, 8) || taken.some((t) => overlaps(box, t, 10))) continue;
    taken.push(box);
    arrows.push({
      x: c.x,
      y: c.y,
      length: c.length,
      // a little off, as if drawn quickly by hand
      angle: angleTo(c.x, c.y) + (rand() - 0.5) * 8,
      kind: "scribble",
      strokes: scrawl(rand),
      pen: 3.6 + rand() * 2.8,
      delay: rand() * 1.2,
    });
  }
  return arrows;
}

/** how many scrawled arrows there are round the button (when they fit) */
export const SCRAWLS = 7;
