import { TEXTURE_CANVAS } from "$theme/art/canvas";

/**
 * The flying saucer that beams players up when they join (Arrival): a wide, flattened disc seen
 * from slightly below, in layered bands of deep blue to violet, a row of lit portholes along its
 * rim, a small glass dome on top and a glowing emitter underneath. Pixel art, painted once at
 * UFO_W×UFO_H and scaled up with hard pixels.
 */
export const UFO_W = 132;
export const UFO_H = 46;
/** where the beam comes out, in art pixels */
export const UFO_EMITTER = { x: 66, y: 37 } as const;

type RGB = readonly [number, number, number];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const hash = (x: number, y: number) => {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
};

/** colours of the hull, dark to light */
const HULL: readonly RGB[] = [
  [14, 12, 34],
  [26, 26, 64],
  [40, 44, 98],
  [58, 66, 136],
  [84, 98, 176],
  [122, 140, 214],
  [176, 192, 246],
];

export function paintUfo(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = UFO_W;
  canvas.height = UFO_H;
  const ctx = canvas.getContext("2d", TEXTURE_CANVAS);
  if (!ctx) return canvas;
  const image = ctx.createImageData(UFO_W, UFO_H);
  const d = image.data;
  const cx = UFO_W / 2;
  const put = (x: number, y: number, c: RGB, a = 255) => {
    const i = (y * UFO_W + x) * 4;
    d[i] = c[0];
    d[i + 1] = c[1];
    d[i + 2] = c[2];
    d[i + 3] = a;
  };
  const shade = (x: number, y: number, k: number): RGB => {
    const t = Math.max(0, Math.min(1, k)) * (HULL.length - 1);
    const dither = ((BAYER[(y % 4) * 4 + (x % 4)] ?? 0) + 0.5) / 16 - 0.5;
    return HULL[Math.max(0, Math.min(HULL.length - 1, Math.round(t + dither)))] ?? [0, 0, 0];
  };

  for (let y = 0; y < UFO_H; y++) {
    for (let x = 0; x < UFO_W; x++) {
      const u = (x + 0.5 - cx) / cx; // -1..1 across
      // the dome: a small cap on top
      const dome = ((x + 0.5 - cx) / 15) ** 2 + ((y + 0.5 - 13) / 9) ** 2;
      // the disc: a wide, flat ellipse, with a thicker lower body
      const disc = ((x + 0.5 - cx) / 64) ** 2 + ((y + 0.5 - 24) / 8) ** 2;
      const belly = ((x + 0.5 - cx) / 44) ** 2 + ((y + 0.5 - 30) / 8) ** 2;
      if (dome <= 1 && y < 20) {
        // glass: dark violet with a sheen on the upper left
        const sheen = ((x + 0.5 - (cx - 5)) / 6) ** 2 + ((y + 0.5 - 9) / 3) ** 2 < 1;
        put(x, y, sheen ? [168, 150, 240] : dome > 0.75 ? [40, 30, 90] : [66, 52, 140]);
        continue;
      }
      if (disc <= 1) {
        // bands across the rim: lit from above, darker towards the edge and the underside
        const v = (y + 0.5 - 24) / 8; // -1 top .. 1 bottom
        let k = 0.75 - 0.45 * Math.abs(u) ** 2.2 - 0.25 * Math.max(0, v);
        if (Math.abs(v + 0.25) < 0.12) k += 0.18; // a bright ridge
        if (Math.abs(v - 0.35) < 0.1) k -= 0.25; // a groove
        if (disc > 0.88) k = Math.min(k, 0.22); // the dark outline
        put(x, y, shade(x, y, k + (hash(x, y) - 0.5) * 0.08));
        // portholes along the rim
        if (Math.abs(v - 0.05) < 0.14 && x % 7 === 3 && Math.abs(u) < 0.86) {
          const warm = hash(x, 3) > 0.82;
          put(x, y, warm ? [255, 176, 92] : [150, 236, 255]);
        }
        continue;
      }
      if (belly <= 1 && y > 24) {
        // the underside: darker, with a ring of panels and the emitter
        const k = 0.35 - 0.2 * Math.abs(u) - 0.15 * ((y - 24) / 14);
        put(x, y, shade(x, y, k));
        const ring = ((x + 0.5 - cx) / 22) ** 2 + ((y + 0.5 - 33) / 4) ** 2;
        if (Math.abs(ring - 1) < 0.18) put(x, y, HULL[3] ?? [58, 66, 136]);
        const emitter = ((x + 0.5 - cx) / 9) ** 2 + ((y + 0.5 - 35) / 2.6) ** 2;
        if (emitter < 1) put(x, y, emitter < 0.4 ? [236, 252, 255] : [150, 220, 255]);
        if (belly > 0.86) put(x, y, HULL[0] ?? [0, 0, 0]);
      }
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
