import { TEXTURE_CANVAS } from "$theme/art/canvas";

/**
 * The spaceship's bay door (Arrival): two heavy halves meeting in an interlocking zig-zag seam,
 * riveted plaques, a raised centre brace with a louvred vent, scratches and speckled wear, in the
 * game's purple steel. Pixel art at art-pixel size w×h (a quarter of the screen); the halves are cut
 * apart along DOOR_SEAM by the client, so the same picture serves both.
 */

/** the seam as fractions of the door: the left half's right edge, top to bottom */
export const DOOR_SEAM: readonly (readonly [number, number])[] = [
  [0.5, 0],
  [0.5, 0.28],
  [0.465, 0.28],
  [0.465, 0.4],
  [0.535, 0.4],
  [0.535, 0.6],
  [0.465, 0.6],
  [0.465, 0.72],
  [0.5, 0.72],
  [0.5, 1],
];

const BASE = "#262236";
const LIGHT = "#4a4466";
const DARK = "#110e19";
const BRACE = "#2f2a45";
const PLAQUE = "#2b2640";
const RIVET_LIT = "#9c94b8";
const RIVET_DARK = "#0b0912";

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export function paintBayDoor(w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", TEXTURE_CANVAS);
  if (!ctx) return canvas;
  const random = rng(97);
  const rect = (x: number, y: number, rw: number, rh: number, c: string) => {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(rw), Math.round(rh));
  };
  /** a raised slab: lit top and left edges, dark bottom and right, an outline */
  const slab = (x: number, y: number, rw: number, rh: number, fill: string) => {
    rect(x, y, rw, rh, DARK);
    rect(x + 1, y + 1, rw - 2, rh - 2, fill);
    rect(x + 1, y + 1, rw - 2, 1, LIGHT);
    rect(x + 1, y + 1, 1, rh - 2, LIGHT);
    rect(x + 1, y + rh - 2, rw - 2, 1, "#1a1626");
    rect(x + rw - 2, y + 1, 1, rh - 2, "#1a1626");
  };
  const rivet = (x: number, y: number) => {
    rect(x - 1, y - 1, 3, 3, RIVET_DARK);
    rect(x - 1, y - 1, 2, 2, RIVET_LIT);
    rect(x, y, 1, 1, "#6a6286");
  };

  rect(0, 0, w, h, BASE);
  // speckled wear over the steel
  for (let i = 0; i < (w * h) / 14; i++) {
    const x = Math.floor(random() * w);
    const y = Math.floor(random() * h);
    rect(x, y, 1, 1, random() < 0.5 ? "#2c2840" : "#211d30");
  }

  for (const [x0, x1] of [
    [0, w / 2],
    [w / 2, w],
  ] as const) {
    const hw = x1 - x0;
    const left = x0 === 0;
    // the half's own bevelled edge, on its outer three sides (the middle is the zig-zag seam)
    rect(x0, 0, hw, 2, DARK);
    rect(x0, h - 2, hw, 2, DARK);
    rect(left ? 0 : w - 2, 0, 2, h, DARK);
    rect(x0, 2, hw, 1, LIGHT);
    rect(x0, h - 3, hw, 1, "#1a1626");
    rect(left ? 2 : w - 3, 2, 1, h - 4, left ? LIGHT : "#1a1626");
    // the centre brace across the door, with a louvred vent
    const by = h * 0.4;
    const bh = h * 0.2;
    slab(x0 + 4, by, hw - 8, bh, BRACE);
    const vw = hw * 0.46;
    const vx = x0 + (hw - vw) / 2;
    const vh = bh * 0.5;
    const vy = by + (bh - vh) / 2;
    rect(vx, vy, vw, vh, DARK);
    for (let sx = vx + 2; sx < vx + vw - 2; sx += 4) {
      rect(sx, vy + 1, 2, vh - 2, "#06050a");
      rect(sx + 2, vy + 1, 1, vh - 2, "#3a3452");
    }
    // riveted plaques above and below the brace
    for (const py of [h * 0.12, h * 0.73]) {
      const pw = hw * 0.48;
      const ph = h * 0.15;
      const px = x0 + (hw - pw) / 2;
      slab(px, py, pw, ph, PLAQUE);
      rivet(px + 4, py + 4);
      rivet(px + pw - 5, py + 4);
      rivet(px + 4, py + ph - 5);
      rivet(px + pw - 5, py + ph - 5);
    }
    // rivets down the outer edge
    const outer = x0 === 0 ? x0 + 7 : x1 - 8;
    for (let ry = 10; ry < h - 8; ry += 18) rivet(outer, ry);
    // a few scratches
    for (let k = 0; k < 4; k++) {
      const sx = x0 + 10 + random() * (hw - 30);
      const sy = 10 + random() * (h - 30);
      for (let t = 0; t < 7; t++) rect(sx + t, sy - t, 1, 1, "#3d3754");
    }
  }

  // the seam: a dark gap along the zig-zag, a lit lip just right of it and a shadow just left
  const trace = (dx: number, colour: string, width: number) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    DOOR_SEAM.forEach(([fx, fy], i) => {
      const x = Math.round(fx * w) + dx;
      const y = Math.round(fy * h);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  };
  ctx.imageSmoothingEnabled = false;
  trace(2, "#3d3754", 1);
  trace(-2, "#1a1626", 1);
  trace(0, DARK, 3);
  return canvas;
}
