import { TEXTURE_CANVAS } from "$theme/art/canvas";

/**
 * The liquid in the glass tubes of the classic look's seat order (ui/CardTube.svelte): a tube on its
 * side, filled from the left. The colours belong to the tube, deep at its foot and bright at its far
 * end, and the liquid shows as much of them as there is of it. It is not evenly mixed: thicker and
 * thinner streaks of it curl slowly through one another. Fizz and a few small bubbles drift up to the
 * surface, and the light in the glass lies over it all. Then the tube itself: its wall and its two
 * turned steel caps.
 */
export const TUBE_W = 104;
export const TUBE_H = 28;
/** the whole thing, with the liquid in the middle of it */
export const FRAME_W = 140;
export const FRAME_H = 44;

interface Bubble {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly speed: number;
  readonly sway: number;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const DEEP = [6, 44, 66] as const;
const BODY = [26, 142, 176] as const;
const BRIGHT = [128, 236, 250] as const;

/** from deep to body by `low`, and on to bright by `high` */
const blend = (deep: number, body: number, bright: number, low: number, high: number) => {
  const dark = deep + (body - deep) * low;
  return dark + (bright - dark) * high;
};

/** `seed`: every tube fizzes a little differently */
export function tubePainter(
  canvas: HTMLCanvasElement,
  seed: number,
): (level: number, seconds: number, slosh: number) => void {
  canvas.width = TUBE_W;
  canvas.height = TUBE_H;
  const ctx = canvas.getContext("2d", TEXTURE_CANVAS);
  let state = (seed * 7919 + 4243) % 2147483647;
  const rand = () => (state = (state * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 5; i++) rand();
  const fizz: Bubble[] = Array.from({ length: 22 }, () => ({
    x: rand() * TUBE_W,
    y: 3 + rand() * (TUBE_H - 6),
    r: 0.6 + rand() * 0.5,
    speed: 4 + rand() * 6,
    sway: rand() * 6,
  }));
  const sizes = [3.4, 2.8, 2.4, 2, 1.8];
  const big: Bubble[] = sizes.map((r, i) => ({
    x: ((((i * 3) % 5) + rand() * 0.8) / 5) * TUBE_W,
    y: r + 2 + rand() * (TUBE_H - 2 * r - 4),
    r,
    speed: 5 + rand() * 5,
    sway: rand() * 6,
  }));
  const picture = new ImageData(TUBE_W, TUBE_H);
  /** the streaks, one value for every 2 x 2 pixels (`across` x `down` of them) */
  const [across, down] = [TUBE_W / 2, TUBE_H / 2];
  const streaks = new Float32Array(across * down);
  const phase = rand() * 40;
  /**
   * How thick the liquid is, thin and bright .. thick and dark: streaks lying along the tube, bent by
   * slower and wider currents. A spot's bends are a part from its column plus a part from its row, so
   * the sines of each are worked out once a column and row, and put together (sin(a + b)) a spot.
   */
  const column = new Float32Array(across * 4);
  const mix = (end: number, s: number) => {
    const columns = Math.min(across, Math.ceil(end / 2));
    for (let i = 0; i < columns; i++) {
      const x = i * 2;
      const bendX = x + 5 * Math.sin(x * 0.07 - s * 0.35);
      const bendY = 6 * Math.sin(x * 0.085 - s * 0.6 + phase) + 2.5 * Math.sin(x * 0.19 + s * 0.45);
      const a = bendY * 0.36 + bendX * 0.05 - s * 0.4;
      const b = bendX * 0.13 - bendY * 0.24 - s * 0.7 + phase;
      column.set([Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b)], i * 4);
    }
    for (let j = 0; j < down; j++) {
      const y = j * 2;
      const bendX = 9 * Math.sin(y * 0.16 + s * 0.5 + phase);
      const a = y * 0.36 + bendX * 0.05;
      const b = bendX * 0.13 - y * 0.24;
      const [sinA, cosA, sinB, cosB] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b)];
      for (let i = 0; i < columns; i++) {
        const c = i * 4;
        const long = (column[c] ?? 0) * cosA + (column[c + 1] ?? 0) * sinA;
        const slant = (column[c + 2] ?? 0) * cosB + (column[c + 3] ?? 0) * sinB;
        streaks[j * across + i] = 1 - 0.42 * (0.62 * long + 0.38 * slant);
      }
    }
  };

  /** `level` 0..1; `slosh`: how far the surface leans, in pixels */
  return (level, seconds, slosh) => {
    if (!ctx) return;
    // (the last card still shows)
    const end = level > 0 ? Math.max(6, level * TUBE_W) : 0;
    const { data } = picture;
    if (level > 0) mix(end, seconds);
    for (let y = 0; y < TUBE_H; y++) {
      const v = ((y + 0.5) / TUBE_H) * 2 - 1;
      /** 1 in the middle of the tube, 0 at the glass */
      const round = Math.sqrt(1 - v * v);
      // the surface clings to the glass, and leans when the level has just changed
      const edge = end - round * 2.4 + slosh * v;
      for (let x = 0; x < TUBE_W; x++) {
        const i = (y * TUBE_W + x) * 4;
        const under = edge - x;
        let r = 9;
        let g = 13;
        let b = 24;
        if (level > 0 && under > 0) {
          const streak = streaks[(y >> 1) * across + (x >> 1)] ?? 1;
          const light = (0.3 + 0.5 * (x / TUBE_W)) * (0.55 + 0.45 * round) * streak;
          const low = clamp(light * 2);
          const high = clamp(light * 2 - 1) * 0.75;
          r = blend(DEEP[0], BODY[0], BRIGHT[0], low, high);
          g = blend(DEEP[1], BODY[1], BRIGHT[1], low, high);
          b = blend(DEEP[2], BODY[2], BRIGHT[2], low, high);
          // the surface has a bright skin
          const skin = under < 1.6 ? 0.75 : under < 3.4 ? 0.28 : 0;
          r += (214 - r) * skin;
          g += (250 - g) * skin;
          b += (255 - b) * skin;
        }
        const shade = 0.5 + 0.5 * clamp(round * 1.7);
        data[i] = r * shade;
        data[i + 1] = g * shade;
        data[i + 2] = b * shade;
        data[i + 3] = 255;
      }
    }
    ctx.putImageData(picture, 0, 0);

    const at = (p: Bubble) => ({
      x: (p.x + p.speed * seconds) % TUBE_W,
      y: p.y + Math.sin(seconds * 1.3 + p.sway) * 1.1,
    });
    for (const p of fizz) {
      const { x, y } = at(p);
      if (x > end - 5) continue;
      ctx.fillStyle = `rgb(214 252 255 / ${String(0.4 + 0.4 * (x / TUBE_W))})`;
      ctx.beginPath();
      ctx.arc(x, y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const p of big) {
      const { x, y } = at(p);
      // it grows out of the foot, and is gone where it meets the surface
      const r = Math.min(p.r, x * 0.6);
      if (x > end - r - 2.5 || r < 0.8) continue;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = "rgb(150 240 255 / 42%)";
      ctx.fill();
      ctx.strokeStyle = "rgb(224 252 255 / 92%)";
      ctx.lineWidth = 0.9;
      ctx.stroke();
      // dark under it, and a gleam on it
      ctx.beginPath();
      ctx.arc(x, y, r + 0.7, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.strokeStyle = "rgb(4 52 76 / 75%)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x - r * 0.32, y - r * 0.36, Math.max(0.6, r * 0.26), 0, Math.PI * 2);
      ctx.fillStyle = "#fff";
      ctx.fill();
    }

    // the light in the glass: a long gleam along the top, a faint one below
    ctx.fillStyle = "rgb(255 255 255 / 34%)";
    ctx.fillRect(5, 5, TUBE_W - 34, 3);
    ctx.fillRect(TUBE_W - 24, 5, 9, 3);
    ctx.fillStyle = "rgb(255 255 255 / 9%)";
    ctx.fillRect(3, 8, TUBE_W - 6, 3);
    ctx.fillRect(5, TUBE_H - 6, TUBE_W - 10, 2);
  };
}

/** the shine on a turned piece of steel across its height (`v` -1 at the top .. 1 at the bottom) */
function steel(v: number): readonly [number, number, number] {
  const shine = Math.exp(-(((v + 0.48) / 0.2) ** 2));
  const under = Math.exp(-(((v - 0.72) / 0.16) ** 2)) * 0.28;
  const base = 0.26 + 0.42 * Math.sqrt(Math.max(0, 1 - v * v)) - 0.16 * Math.max(0, v);
  const k = base + shine * 0.62 + under;
  return [Math.min(255, 158 * k + 26), Math.min(255, 148 * k + 22), Math.min(255, 190 * k + 34)];
}

/** the glass wall and the caps, painted once over the liquid */
export function paintTubeFrame(canvas: HTMLCanvasElement): void {
  canvas.width = FRAME_W;
  canvas.height = FRAME_H;
  const g = canvas.getContext("2d", TEXTURE_CANVAS);
  if (!g) return;
  const top = (FRAME_H - TUBE_H) / 2;
  // the wall above and below the liquid: an outline, thick glass that catches the light, a dark edge
  const wall = (y: number, colour: string) => {
    g.fillStyle = colour;
    g.fillRect(8, y, FRAME_W - 16, 1);
  };
  ["#07050c", "#5b6c8c", "#33415c", "#121828"].forEach((colour, i) => {
    wall(top - 4 + i, colour);
  });
  ["#121828", "#2a3650", "#465674", "#07050c"].forEach((colour, i) => {
    wall(top + TUBE_H + i, colour);
  });

  /** a turned part `w` wide and `h` high, `x` in from the left end; the same on the right */
  const part = (x: number, w: number, h: number, dim: (column: number) => number) => {
    const y0 = (FRAME_H - h) / 2;
    for (const side of [0, 1]) {
      const left = side === 0 ? x : FRAME_W - x - w;
      g.fillStyle = "#07050c";
      g.fillRect(left - 1, y0 - 1, w + 2, h + 2);
      for (let c = 0; c < w; c++) {
        const k = dim(side === 0 ? c : w - 1 - c);
        for (let y = 0; y < h; y++) {
          const [r, gr, b] = steel(((y + 0.5) / h) * 2 - 1);
          g.fillStyle = `rgb(${String(r * k)} ${String(gr * k)} ${String(b * k)})`;
          g.fillRect(left + c, y0 + y, 1, 1);
        }
      }
    }
  };
  // from the outside in: a small end stud, the knurled cap, a polished collar, the rubber seal
  part(1, 3, 18, () => 0.72);
  part(5, 6, 40, (c) => (c === 0 ? 1.12 : c % 2 === 0 ? 0.98 : 0.62));
  part(12, 3, 36, (c) => (c === 1 ? 1.25 : 0.95));
  g.fillStyle = "#0a0811";
  for (const x of [16, FRAME_W - 18]) g.fillRect(x, top - 3, 2, TUBE_H + 6);
}
