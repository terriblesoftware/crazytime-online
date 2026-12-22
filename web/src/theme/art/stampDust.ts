import { TEXTURE_CANVAS } from "$theme/art/canvas";

/**
 * The dust the error stamp knocks out of the table (classic look): a cloud bursting from under the
 * plate on all sides, thinning as it rolls out, and a haze that stays round it, so the stamp sits
 * in the picture and not on top of it. Painted small, in a few dithered shades, scaled up with hard
 * pixels; the space round the table shows through it.
 */

/** the picture is this many pixels square */
export const DUST_SIZE = 190;

const TILE = 128;
/** cloudy noise, 0..1, that repeats every TILE pixels */
let cloud: Float32Array | null = null;

function makeCloud(): Float32Array {
  let seed = 90210;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out = new Float32Array(TILE * TILE);
  let total = 0;
  for (const [cells, weight] of [
    [6, 0.5],
    [13, 0.3],
    [29, 0.2],
  ] as const) {
    const grid = Array.from({ length: cells * cells }, rand);
    const at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)] ?? 0;
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const [u, v] = [(x / TILE) * cells, (y / TILE) * cells];
        const [i, j] = [Math.floor(u), Math.floor(v)];
        const fx = (u - i) ** 2 * (3 - 2 * (u - i));
        const fy = (v - j) ** 2 * (3 - 2 * (v - j));
        const top = at(i, j) * (1 - fx) + at(i + 1, j) * fx;
        const low = at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx;
        out[y * TILE + x] = (out[y * TILE + x] ?? 0) + (top * (1 - fy) + low * fy) * weight;
      }
    total += weight;
  }
  return out.map((v) => v / total);
}

// prettier-ignore
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
/** the dust's shades, thin to thick */
const SHADES = [
  [58, 47, 86],
  [96, 82, 128],
  [146, 131, 172],
  [198, 186, 214],
] as const;
const clamp = (v: number) => Math.min(1, Math.max(0, v));

export function dustPainter(canvas: HTMLCanvasElement): (seconds: number) => void {
  canvas.width = canvas.height = DUST_SIZE;
  const ctx = canvas.getContext("2d", TEXTURE_CANVAS);
  const noise = (cloud ??= makeCloud());
  const sample = (x: number, y: number) =>
    noise[(Math.floor(y) & (TILE - 1)) * TILE + (Math.floor(x) & (TILE - 1))] ?? 0;
  const picture = new ImageData(DUST_SIZE, DUST_SIZE);
  // the plate it bursts from under: as wide as the stamp, turned as it is
  const [cos, sin] = [Math.cos(0.14), Math.sin(0.14)];
  const [wide, high] = [0.35, 0.13];

  /** `seconds` since the stamp hit */
  return (seconds) => {
    const t = Math.max(0, seconds);
    /** how far the front has rolled, how much of the burst is left, how thick the haze is */
    const front = 0.4 * (1 - Math.exp(-t / 0.2));
    const burst = Math.exp(-t / 0.42);
    const haze = clamp(t / 0.12) * 0.55;
    const { data } = picture;
    for (let y = 0; y < DUST_SIZE; y++)
      for (let x = 0; x < DUST_SIZE; x++) {
        const px = (x + 0.5) / DUST_SIZE - 0.5;
        const py = (y + 0.5) / DUST_SIZE - 0.5;
        const u = px * cos - py * sin;
        const v = px * sin + py * cos;
        const dx = Math.abs(u) - wide;
        const dy = Math.abs(v) - high;
        const out = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(0, Math.max(dx, dy));
        // the billows ride outwards with the front, and slowly turn over
        const r = Math.hypot(px, py) + 0.001;
        const ride = front * 95;
        const n =
          sample(x - (px / r) * ride, y - (py / r) * ride) * 0.62 +
          sample(x * 1.9 - (px / r) * ride * 1.4 + 40, y * 1.9 - (py / r) * ride * 1.4 + t * 9) * 0.38;
        const reach = front * (0.62 + 0.75 * n);
        const ahead = clamp((reach - out) / 0.05);
        const crest = Math.exp(-(((reach - out) / 0.075) ** 2));
        const thick =
          t === 0
            ? 0
            : ahead * burst * (0.35 + 0.95 * crest) * clamp(n * 2.6 - 0.62) +
              haze * clamp(1 - (out + 0.02) / 0.3) * clamp(n * 1.7 - 0.25) * 0.8;
        const level = clamp(thick) * 5 + (BAYER[(y & 3) * 4 + (x & 3)] ?? 0) - 0.5;
        const step = Math.min(4, Math.floor(level));
        const i = (y * DUST_SIZE + x) * 4;
        const shade = SHADES[step - 1];
        if (!shade) {
          data[i + 3] = 0;
          continue;
        }
        // red ink in what comes from right under the plate
        const ink = clamp(1 - Math.abs(out) / 0.05) * 0.4;
        data[i] = shade[0] + (226 - shade[0]) * ink;
        data[i + 1] = shade[1] * (1 - ink * 0.7);
        data[i + 2] = shade[2] * (1 - ink * 0.7);
        data[i + 3] = 70 + step * 38;
      }
    ctx?.putImageData(picture, 0, 0);
  };
}
