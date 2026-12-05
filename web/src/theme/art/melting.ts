import { TEXTURE_CANVAS } from "$theme/art/canvas";
/**
 * Melting pocket clocks floating in space (original pixel art, after the inspiration boards).
 * Painted with paths at the backdrop's low resolution, then alpha-snapped so edges stay pixel-hard.
 */
export interface MeltingClock {
  /** centre, in backdrop pixels */
  readonly x: number;
  readonly y: number;
  /** radius, in backdrop pixels */
  readonly r: number;
  /** rotation in radians */
  readonly angle: number;
  /** 0..1 how much the lower half sags */
  readonly sag: number;
  readonly seed: number;
}

const BODY = "#6b3fa0";
const BODY_DARK = "#3d2260";
const FACE = "#8f63cc";
const FACE_LIGHT = "#a983dd";
const RIM = "#e6c35c";
const RIM_DARK = "#8a6a24";
const INK = "#24123c";

export function paintMeltingClock(target: CanvasRenderingContext2D, clock: MeltingClock): void {
  const size = Math.ceil(clock.r * 4.2);
  const layer = document.createElement("canvas");
  layer.width = size;
  layer.height = size;
  const ctx = layer.getContext("2d", TEXTURE_CANVAS);
  if (!ctx) return;
  let state = clock.seed;
  const rand = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const c = size / 2;
  const r = clock.r;

  // outline of a clock whose lower half droops into drips
  const outline = (radius: number) => {
    const points: [number, number][] = [];
    const drips = [rand(), rand(), rand()].map((v) => 0.35 + v * 0.3);
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const below = Math.max(0, Math.sin(a));
      let sag = below ** 1.6 * clock.sag * radius * 0.9;
      for (const [k, d] of drips.entries()) {
        const centre = Math.PI * d + k * 0.02;
        sag += Math.max(0, 1 - Math.abs(a - centre) * 7) ** 2 * clock.sag * radius * (0.5 + k * 0.25);
      }
      const squash = 1 - below * 0.12 * clock.sag;
      points.push([
        c + Math.cos(a) * radius * (1 + below * 0.15 * clock.sag),
        c + Math.sin(a) * radius * squash + sag,
      ]);
    }
    return points;
  };
  const fill = (points: [number, number][], colour: string) => {
    ctx.beginPath();
    points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
  };
  const seed = state;
  fill(outline(r + 1.6), RIM_DARK);
  state = seed;
  fill(outline(r + 0.9), RIM);
  state = seed;
  fill(outline(r), BODY_DARK);
  state = seed;
  fill(outline(r * 0.94), BODY);
  state = seed;
  fill(outline(r * 0.84), FACE);
  // a soft highlight on the upper left
  ctx.fillStyle = FACE_LIGHT;
  ctx.beginPath();
  ctx.ellipse(c - r * 0.3, c - r * 0.35, r * 0.28, r * 0.16, -0.6, 0, Math.PI * 2);
  ctx.fill();
  // ticks bend with the melt
  ctx.fillStyle = INK;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const below = Math.max(0, Math.sin(a));
    const rr = r * 0.72;
    const x = c + Math.cos(a) * rr;
    const y = c + Math.sin(a) * rr + below ** 1.6 * clock.sag * r * 0.7;
    const s = i % 3 === 0 ? 1.6 : 1;
    ctx.fillRect(Math.round(x - s / 2), Math.round(y - s / 2), Math.ceil(s), Math.ceil(s));
  }
  // hands
  ctx.strokeStyle = INK;
  ctx.lineCap = "square";
  const hand = (a: number, length: number, width: number) => {
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.lineTo(c + Math.cos(a) * length, c + Math.sin(a) * length);
    ctx.stroke();
  };
  hand(rand() * Math.PI * 2, r * 0.42, Math.max(1, r * 0.11));
  hand(rand() * Math.PI * 2, r * 0.62, Math.max(1, r * 0.07));
  ctx.fillStyle = RIM;
  ctx.fillRect(Math.round(c - 1), Math.round(c - 1), 2, 2);
  // the winding crown on top
  ctx.fillStyle = RIM;
  ctx.fillRect(
    Math.round(c - r * 0.12),
    Math.round(c - r - r * 0.35),
    Math.ceil(r * 0.24),
    Math.ceil(r * 0.3),
  );

  // snap alpha so every pixel is either fully on or off
  const image = ctx.getImageData(0, 0, size, size);
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = (image.data[i] ?? 0) > 110 ? 255 : 0;
  ctx.putImageData(image, 0, 0);

  target.save();
  target.translate(clock.x, clock.y);
  target.rotate(clock.angle);
  target.drawImage(layer, -c, -c);
  target.restore();
}
