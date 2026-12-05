/**
 * A wormhole for the space backdrop: a tilted, dithered accretion disk of purple and pink with
 * spiral streaks, a lensed ring standing up behind it, and a black eye. Painted additively over
 * whatever is already on the (low-resolution) canvas.
 */
export interface Wormhole {
  readonly x: number;
  readonly y: number;
  /** outer radius in canvas pixels */
  readonly r: number;
  /** disk tilt: 1 = face on, smaller = flatter */
  readonly tilt: number;
  readonly angle: number;
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export function paintWormhole(ctx: CanvasRenderingContext2D, w: Wormhole): void {
  const pad = Math.ceil(w.r * 1.2);
  const x0 = Math.max(0, Math.floor(w.x - pad));
  const y0 = Math.max(0, Math.floor(w.y - pad));
  const x1 = Math.min(ctx.canvas.width, Math.ceil(w.x + pad));
  const y1 = Math.min(ctx.canvas.height, Math.ceil(w.y + pad));
  if (x1 <= x0 || y1 <= y0) return;
  const image = ctx.getImageData(x0, y0, x1 - x0, y1 - y0);
  const d = image.data;
  const cos = Math.cos(w.angle);
  const sin = Math.sin(w.angle);
  const eye = w.r * 0.28;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const dx = x - w.x;
      const dy = y - w.y;
      // into the disk's frame
      const u = dx * cos + dy * sin;
      const v = (-dx * sin + dy * cos) / w.tilt;
      const rr = Math.hypot(u, v) / w.r;
      const plain = Math.hypot(dx, dy) / w.r;
      const theta = Math.atan2(v, u);
      let glow = 0;
      let hue: readonly [number, number, number] = [170, 90, 255];
      // the disk: bright near the eye, fading out, with spiral streaks
      if (rr > 0.3 && rr < 1.15) {
        const falloff = Math.max(0, 1.15 - rr) ** 1.2 * 3.2;
        const streak = 0.55 + 0.45 * Math.sin(theta * 2 - rr * 14);
        glow = falloff * streak;
        hue = rr < 0.45 ? [255, 210, 255] : rr < 0.65 ? [230, 110, 240] : [140, 70, 230];
      }
      // the lensed ring of light standing up around the eye
      const ring = Math.abs(plain - 0.36);
      if (ring < 0.06) {
        glow = Math.max(glow, (1 - ring / 0.06) * 1.1);
        hue = [250, 200, 255];
      }
      const i = ((y - y0) * (x1 - x0) + (x - x0)) * 4;
      if (plain * w.r < eye) {
        // the black eye swallows everything
        d[i] = 4;
        d[i + 1] = 2;
        d[i + 2] = 10;
        continue;
      }
      if (glow <= 0) continue;
      // dithered, so it stays pixel art
      const threshold = (BAYER[(y % 4) * 4 + (x % 4)] ?? 0) / 16;
      const level = Math.min(1, glow);
      const k = level > threshold ? level : level * 0.45;
      d[i] = Math.min(255, (d[i] ?? 0) + hue[0] * k);
      d[i + 1] = Math.min(255, (d[i + 1] ?? 0) + hue[1] * k);
      d[i + 2] = Math.min(255, (d[i + 2] ?? 0) + hue[2] * k);
    }
  }
  ctx.putImageData(image, x0, y0);
}
