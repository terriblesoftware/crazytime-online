import { paintMeltingClock } from "$theme/art/melting";
import { paintWormhole } from "$theme/art/wormhole";
import { TEXTURE_CANVAS } from "$theme/art/canvas";

/** where melting clocks float, as fractions of the backdrop (kept clear of the table and controls) */
export interface ClockSpot {
  readonly x: number;
  readonly y: number;
  /** radius as a fraction of the shorter side */
  readonly r: number;
  readonly angle: number;
  readonly sag: number;
}

/** around the game table: the left and right edges, away from the portal, pool, ERROR and clock */
export const TABLE_CLOCKS: readonly ClockSpot[] = [
  { x: 0.04, y: 0.36, r: 0.07, angle: -0.5, sag: 0.8 },
  { x: 0.965, y: 0.5, r: 0.075, angle: 0.4, sag: 0.9 },
  { x: 0.07, y: 0.63, r: 0.045, angle: 0.9, sag: 0.6 },
  { x: 0.93, y: 0.27, r: 0.04, angle: -1.1, sag: 0.7 },
];

/**
 * Pixel-art space backdrop: dithered nebula, warped grid lines, stars and (optionally) melting
 * clocks, rendered at quarter resolution for a chunky look. Deterministic for a given seed and size.
 */
/** a wormhole on the backdrop, in fractions of the backdrop (radius of the shorter side) */
export interface HoleSpot {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

export function drawSpace(
  width: number,
  height: number,
  seed = 7,
  scale = 4,
  clocks: readonly ClockSpot[] = [],
  holes: readonly HoleSpot[] = [],
): HTMLCanvasElement {
  const w = Math.max(32, Math.round(width / scale));
  const h = Math.max(32, Math.round(height / scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", TEXTURE_CANVAS);
  if (!ctx) return canvas;
  let state = seed;
  const rand = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const blobs = Array.from({ length: 5 }, () => ({
    x: rand() * w,
    y: rand() * h,
    r: (0.25 + rand() * 0.35) * Math.max(w, h),
  }));
  const bayer = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
  ];
  const shades: readonly (readonly [number, number, number])[] = [
    [12, 9, 24],
    [26, 15, 48],
    [46, 22, 86],
    [78, 38, 134],
  ];
  const image = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (const b of blobs) v += Math.max(0, 1 - Math.hypot(x - b.x, (y - b.y) * 1.3) / b.r) ** 2;
      const level = Math.min(3, Math.floor(v * 3.2 + (bayer[y & 3]?.[x & 3] ?? 0) / 16));
      const [r, g, bl] = shades[level] ?? [0, 0, 0];
      const i = (y * w + x) * 4;
      image.data[i] = r;
      image.data[i + 1] = g;
      image.data[i + 2] = bl;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  ctx.strokeStyle = "rgba(120,80,200,.22)";
  ctx.lineWidth = 1;
  for (let k = -6; k < 14; k++) {
    ctx.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const y = Math.round((k * h) / 8 + Math.sin((x / w) * 3 + k) * h * 0.06) + 0.5;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  for (let s = 0; s < (w * h) / 90; s++) {
    const x = Math.floor(rand() * w);
    const y = Math.floor(rand() * h);
    const b = rand();
    ctx.fillStyle = b > 0.92 ? "#fff6d8" : b > 0.6 ? "#d8c8ff" : "#7d6aa8";
    ctx.fillRect(x, y, 1, 1);
    if (b > 0.985) {
      ctx.fillRect(x - 1, y, 3, 1);
      ctx.fillRect(x, y - 1, 1, 3);
    }
  }
  const short = Math.min(w, h);
  for (const hole of holes) {
    paintWormhole(ctx, { x: hole.x * w, y: hole.y * h, r: hole.r * short, tilt: 0.42, angle: -0.35 });
  }
  clocks.forEach((spot, i) => {
    paintMeltingClock(ctx, {
      x: spot.x * w,
      y: spot.y * h,
      r: Math.max(4, spot.r * short),
      angle: spot.angle,
      sag: spot.sag,
      seed: seed * 31 + i * 977,
    });
  });
  return canvas;
}
