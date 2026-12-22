import { TEXTURE_CANVAS } from "$theme/art/canvas";

/**
 * The dust round the error stamp (classic look): a thin haze that creeps out from under the plate
 * and then lies still, so the stamp sits in the picture and not on top of it. Painted small, in a few dithered shades, scaled up with hard
 * pixels; the space round the table shows through it.
 */

/** the picture is this many pixels square */
export const DUST_SIZE = 190;
/** how long until it lies still */
export const DUST_SETTLED_S = 0.45;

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
  [84, 71, 114],
  [112, 98, 142],
] as const;
const clamp = (v: number) => Math.min(1, Math.max(0, v));

export function dustPainter(canvas: HTMLCanvasElement): (seconds: number) => void {
  canvas.width = canvas.height = DUST_SIZE;
  const ctx = canvas.getContext("2d", TEXTURE_CANVAS);
  const noise = (cloud ??= makeCloud());
  const sample = (x: number, y: number) =>
    noise[(Math.floor(y) & (TILE - 1)) * TILE + (Math.floor(x) & (TILE - 1))] ?? 0;
  const picture = new ImageData(DUST_SIZE, DUST_SIZE);
  // the plate it comes from under: as wide as the stamp, turned as it is
  const [cos, sin] = [Math.cos(0.14), Math.sin(0.14)];
  const [wide, high] = [0.2, 0.075];

  /** `seconds` since the stamp hit */
  return (seconds) => {
    const done = clamp(seconds / DUST_SETTLED_S);
    /** how far out it reaches */
    const reach = 0.17 * (1 - (1 - done) ** 3);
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
        const n = sample(x, y) * 0.62 + sample(x * 1.9 + 40, y * 1.9) * 0.38;
        const thick = reach === 0 ? 0 : clamp(1 - (out + 0.02) / reach) * clamp(n * 1.9 - 0.3);
        const level = thick * 4 + (BAYER[(y & 3) * 4 + (x & 3)] ?? 0) - 0.5;
        const step = Math.min(SHADES.length, Math.floor(level));
        const i = (y * DUST_SIZE + x) * 4;
        const shade = SHADES[step - 1];
        if (!shade) {
          data[i + 3] = 0;
          continue;
        }
        // a little red ink in what comes from right under the plate
        const ink = clamp(1 - Math.abs(out) / 0.04) * 0.25;
        data[i] = shade[0] + (226 - shade[0]) * ink;
        data[i + 1] = shade[1] * (1 - ink * 0.7);
        data[i + 2] = shade[2] * (1 - ink * 0.7);
        data[i + 3] = 60 + step * 36;
      }
    ctx?.putImageData(picture, 0, 0);
  };
}
