/**
 * The theme chooser's arrows (D96): five red arrows scribbled over the screen round the classic
 * option, as if drawn in Paint on a screenshot afterwards: from different directions, their tips
 * at the button's edge, their shafts over the popup and the other option if that is where they
 * fall, but never over a word, each drawn in its own poor, hurried way. Still. Pure: placed from
 * the screen, the button and the words, the same every time for the same layout (a fixed seed).
 * Unit-tested.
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
 * No two come out alike.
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
  return strokes;
}

/**
 * Arrows round `panel` on a `screen`, all pointing at `target` (a point inside the panel), none
 * over the panel or each other. A bigger screen gets more of them; a phone may get none.
 */
export function placeArrows(
  screen: { readonly w: number; readonly h: number },
  target: Rect,
  /** what must stay readable: the words on the popup */
  avoid: readonly Rect[] = [],
  /** the empty space in the other option's button (between its name and its picture), if any */
  gap: Rect | null = null,
  seed = 7,
): Arrow[] {
  const rand = random(seed);
  const arrows: Arrow[] = [];
  const taken: Rect[] = [];
  const middle = { x: target.x + target.w / 2, y: target.y + target.h / 2 };
  /** the arrow's shaft and head would cover a word */
  const coversText = (x: number, y: number, length: number, angle: number) => {
    const t = (angle * Math.PI) / 180;
    const [ux, uy] = [Math.cos(t), Math.sin(t)];
    for (let s = -0.5; s <= 0.5; s += 0.04) {
      // across the arrow: thin along the shaft, as wide as the barbs near the tip
      const half = s > 0.25 ? length * 0.16 : 6;
      for (const across of [-half, 0, half]) {
        const px = x + ux * s * length - uy * across;
        const py = y + uy * s * length + ux * across;
        if (avoid.some((r) => px > r.x - 4 && px < r.x + r.w + 4 && py > r.y - 4 && py < r.y + r.h + 4))
          return true;
      }
    }
    return false;
  };
  for (const direction of DIRECTIONS) {
    // try a few ways of drawing it from this side until one leaves the words alone
    for (let attempt = 0; attempt < 80; attempt++) {
      const length = 100 + rand() * 50;
      // aimed at some point of the button (not always its middle: one from above may need to
      // come down beside the title)
      const aim = {
        x: middle.x + (rand() - 0.5) * target.w * 0.7,
        y: middle.y + (rand() - 0.5) * target.h * 0.5,
      };
      const spread = 20 + attempt;
      const around = ((direction + (rand() - 0.5) * spread) * Math.PI) / 180;
      const [dx, dy] = [Math.cos(around), Math.sin(around)];
      // where a line from the aim leaves the button: the tip goes about there (a little short of
      // it, or a little over it, drawn in a hurry)
      const right = dx > 0 ? target.x + target.w - aim.x : aim.x - target.x;
      const down = dy > 0 ? target.y + target.h - aim.y : aim.y - target.y;
      const edge = Math.min(
        Math.abs(dx) > 1e-6 ? right / Math.abs(dx) : Infinity,
        Math.abs(dy) > 1e-6 ? down / Math.abs(dy) : Infinity,
      );
      const tip = edge + (rand() - 0.4) * 30;
      const x = aim.x + dx * (tip + length / 2);
      const y = aim.y + dy * (tip + length / 2);
      const angle = (Math.atan2(aim.y - y, aim.x - x) * 180) / Math.PI + (rand() - 0.5) * 6;
      const box = boxOf(x, y, length);
      if (!inside(box, screen) || taken.some((t) => overlaps(box, t, -length * 0.3))) continue;
      if (coversText(x, y, length, angle)) continue;
      taken.push(box);
      arrows.push({ x, y, length, angle, strokes: scrawl(rand), pen: 4 + rand() * 3 });
      break;
    }
  }
  // and one from inside the other option, straight up at this one
  if (gap && gap.w >= 30 && gap.h >= 50) {
    const tipY = target.y + target.h - 4;
    const tailY = gap.y + gap.h - 6;
    const length = tailY - tipY;
    const x = gap.x + gap.w / 2;
    arrows.push({
      x,
      y: (tipY + tailY) / 2,
      length,
      angle: -90 + (rand() - 0.5) * 6,
      strokes: scrawl(rand),
      pen: 4 + rand() * 3,
    });
  }
  return arrows;
}

/** "pick this", scribbled at the tail of an arrow beside the popup */
export interface Label {
  /** where the words end (right-aligned there), and their middle height */
  readonly x: number;
  readonly y: number;
  /** degrees, a little off level */
  readonly tilt: number;
}

/**
 * Where to write "pick this": just before the tail of the first arrow drawn from the left or
 * from above-left (reading into the arrow), if there is room for `width` × `height` there.
 */
export function placeLabel(
  arrows: readonly Arrow[],
  screen: { readonly w: number; readonly h: number },
  width: number,
  height: number,
): Label | null {
  for (const a of arrows) {
    const t = (a.angle * Math.PI) / 180;
    // only an arrow pointing rightwards: its tail is on the left, where the words read into it
    if (Math.cos(t) < 0.4) continue;
    const tail = { x: a.x - (Math.cos(t) * a.length) / 2, y: a.y - (Math.sin(t) * a.length) / 2 };
    const x = tail.x - 8;
    const y = tail.y;
    if (x - width >= 6 && y - height / 2 >= 6 && y + height / 2 <= screen.h - 6) return { x, y, tilt: -6 };
  }
  return null;
}

/**
 * where the arrows come from (degrees from the button, clockwise from the right; up is -90): all
 * round its top half (the fifth comes up from inside the other option)
 */
const DIRECTIONS = [180, -135, -90, -40];
