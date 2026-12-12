/**
 * The theme chooser's arrows (D96): five red arrows scribbled over the screen round the classic
 * option, as if drawn in Paint on a screenshot afterwards: from different directions, their tips
 * at the button's edge, their shafts over the popup and the other option if that is where they
 * fall, each drawn in its own poor, hurried way. Still. Pure: placed from the screen and the
 * button, the same every time for the same layout (a fixed seed). Unit-tested.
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
  /** a scribble's strokes, pointing right in a 100 × 40 box (each one drawn differently) */
  readonly strokes: readonly string[];
  /** a scribble's pen, thicker or thinner */
  readonly pen: number;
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
  _panel: Rect,
  target: Rect,
  seed = 7,
): Arrow[] {
  const rand = random(seed);
  const arrows: Arrow[] = [];
  const taken: Rect[] = [];
  const aim = { x: target.x + target.w / 2, y: target.y + target.h / 2 };
  const angleTo = (x: number, y: number) => (Math.atan2(aim.y - y, aim.x - x) * 180) / Math.PI;
  for (const direction of DIRECTIONS) {
    const length = 100 + rand() * 50;
    const around = ((direction + (rand() - 0.5) * 20) * Math.PI) / 180;
    const [dx, dy] = [Math.cos(around), Math.sin(around)];
    // where a line from the button's middle leaves the button: the tip goes about there (a
    // little short of it, or a little over it, drawn in a hurry)
    const edge = Math.min(
      Math.abs(dx) > 1e-6 ? target.w / 2 / Math.abs(dx) : Infinity,
      Math.abs(dy) > 1e-6 ? target.h / 2 / Math.abs(dy) : Infinity,
    );
    const tip = edge + (rand() - 0.4) * 30;
    const x = aim.x + dx * (tip + length / 2);
    const y = aim.y + dy * (tip + length / 2);
    const box = boxOf(x, y, length);
    if (!inside(box, screen) || taken.some((t) => overlaps(box, t, -length * 0.3))) continue;
    taken.push(box);
    arrows.push({
      x,
      y,
      length,
      // a little off, as if drawn quickly by hand
      angle: angleTo(x, y) + (rand() - 0.5) * 8,
      strokes: scrawl(rand),
      pen: 4 + rand() * 3,
    });
  }
  return arrows;
}

/**
 * where the arrows come from (degrees from the button, clockwise from the right; up is -90): all
 * round its top half, and one from the lower right, across the other option
 */
const DIRECTIONS = [180, -135, -90, -40, 25];
