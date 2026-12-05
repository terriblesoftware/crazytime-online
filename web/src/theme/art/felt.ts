import { TEXTURE_CANVAS } from "$theme/art/canvas";

/**
 * The table cloth: a woven pixel felt with a soft spotlight in the middle and darker, worn edges.
 * Drawn once at low resolution and scaled up with nearest filtering, so the weave reads as pixels.
 */
export const FELT_PX = 160;

export function drawFelt(seed = 11): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = FELT_PX;
  canvas.height = FELT_PX;
  const ctx = canvas.getContext("2d", TEXTURE_CANVAS);
  if (!ctx) return canvas;
  const image = ctx.createImageData(FELT_PX, FELT_PX);
  const d = image.data;
  let state = seed;
  const rand = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const c = FELT_PX / 2;
  for (let y = 0; y < FELT_PX; y++) {
    for (let x = 0; x < FELT_PX; x++) {
      const r = Math.hypot(x - c, y - c) / c;
      // spotlight in the middle, falling off towards the rail
      const light = 1.18 - 0.42 * Math.min(1, r) ** 1.6;
      // the weave: alternating threads, and loose fibres
      const weave = (x + y) % 2 === 0 ? 1.04 : 0.97;
      const fibre = rand() < 0.035 ? 1.18 : rand() < 0.05 ? 0.86 : 1;
      const k = light * weave * fibre;
      const i = (y * FELT_PX + x) * 4;
      d[i] = Math.min(255, 40 * k);
      d[i + 1] = Math.min(255, 29 * k);
      d[i + 2] = Math.min(255, 60 * k);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
