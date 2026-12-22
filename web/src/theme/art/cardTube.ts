import { TEXTURE_CANVAS } from "$theme/art/canvas";

/**
 * The liquid in the glass tubes of the classic look's seat order (ui/CardTube.svelte): a tube on its
 * side, filled from the left. The colours belong to the tube, deep at its foot and bright at its far
 * end, and the liquid shows as much of them as there is of it; fizz and a few bigger bubbles drift
 * up to the surface, and the light in the glass lies over it all. Then the tube itself: its wall and
 * its two turned steel caps.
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
  const fizz: Bubble[] = Array.from({ length: 46 }, () => ({
    x: rand() * TUBE_W,
    y: 3 + rand() * (TUBE_H - 6),
    r: rand() < 0.25 ? 0.9 : 0.55,
    speed: 2 + rand() * 5,
    sway: rand() * 6,
  }));
  const big: Bubble[] = [2.9, 2.1, 1.6, 1.4].map((r, i) => ({
    x: ((i + rand()) / 4) * TUBE_W,
    y: 8 + rand() * (TUBE_H - 16),
    r,
    speed: 3.5 + rand() * 3,
    sway: rand() * 6,
  }));
  const picture = new ImageData(TUBE_W, TUBE_H);

  /** `level` 0..1; `slosh`: how far the surface leans, in pixels */
  return (level, seconds, slosh) => {
    if (!ctx) return;
    // (the last card still shows)
    const end = level > 0 ? Math.max(6, level * TUBE_W) : 0;
    const { data } = picture;
    for (let y = 0; y < TUBE_H; y++) {
      const v = ((y + 0.5) / TUBE_H) * 2 - 1;
      /** 1 in the middle of the tube, 0 at the glass */
      const round = Math.sqrt(1 - v * v);
      // the surface clings to the glass, and leans when the level has just changed
      const edge = end - round * 2.4 + slosh * v;
      for (let x = 0; x < TUBE_W; x++) {
        const i = (y * TUBE_W + x) * 4;
        const under = edge - x;
        let [r, g, b] = [9, 13, 24];
        if (level > 0 && under > 0) {
          const light = (0.3 + 0.5 * (x / TUBE_W)) * (0.55 + 0.45 * round);
          const low = clamp(light * 2);
          const high = clamp(light * 2 - 1) * 0.75;
          [r, g, b] = [0, 1, 2].map((c) => {
            const dark = (DEEP[c] ?? 0) + ((BODY[c] ?? 0) - (DEEP[c] ?? 0)) * low;
            return dark + ((BRIGHT[c] ?? 0) - dark) * high;
          }) as [number, number, number];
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
      y: p.y + Math.sin(seconds * 0.9 + p.sway) * 0.9,
    });
    for (const p of fizz) {
      const { x, y } = at(p);
      if (x > end - 5) continue;
      ctx.fillStyle = `rgb(214 252 255 / ${String(0.28 + 0.4 * (x / TUBE_W))})`;
      ctx.beginPath();
      ctx.arc(x, y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const p of big) {
      const { x, y } = at(p);
      if (x > end - p.r - 4 || x < p.r) continue;
      ctx.beginPath();
      ctx.arc(x, y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = "rgb(160 240 252 / 45%)";
      ctx.fill();
      ctx.strokeStyle = "rgb(6 60 84 / 70%)";
      ctx.lineWidth = 0.7;
      ctx.stroke();
      ctx.fillStyle = "rgb(255 255 255 / 85%)";
      ctx.fillRect(x - p.r * 0.5, y - p.r * 0.6, p.r * 0.7, p.r * 0.6);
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
