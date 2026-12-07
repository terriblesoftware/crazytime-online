import { TEXTURE_CANVAS } from "$theme/art/canvas";

/**
 * The spaceship's bay door (Arrival): two heavy halves meeting in an interlocking zig-zag seam,
 * in the game's purple steel, softly lit from above. Each half: panel grooves, grip ribs along its
 * outer edge, riveted plaques with an embossed chevron pointing the way it opens, a raised centre
 * brace with a louvred vent, bolts and a row of small indicator lights, a header strip with vent
 * slots, a tread-plate kick plate, scratches and speckled wear. Pixel art at art-pixel size w×h (a quarter of the screen); the halves are cut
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

/** the door as an image URL for a w×h door, painted once and kept (call ahead while idle) */
let cached: { w: number; h: number; url: string } | null = null;
export function bayDoorUrl(w: number, h: number): string {
  if (cached?.w !== w || cached.h !== h) cached = { w, h, url: paintBayDoor(w, h).toDataURL() };
  return cached.url;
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
  const u = Math.max(1, Math.round(h / 160));
  // light from above: a dithered lighter band at the top, a darker one at the bottom
  for (let y = 0; y < h; y++) {
    const f = y / h;
    const lit = Math.max(0, 1 - f / 0.35);
    const dark = Math.max(0, (f - 0.7) / 0.3);
    for (let x = (y % 2) * 1; x < w; x += 2) {
      const r = random();
      if (r < lit * 0.55) rect(x, y, 1, 1, "#2e2943");
      else if (r < dark * 0.5) rect(x, y, 1, 1, "#1d192b");
    }
  }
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
    /** a groove cut across: a dark line with a lit edge under it */
    const groove = (gx: number, gy: number, gw: number) => {
      rect(gx, gy, gw, u, DARK);
      rect(gx, gy + u, gw, 1, "#3a3452");
    };
    const vgroove = (gx: number, gy: number, gh: number) => {
      rect(gx, gy, u, gh, DARK);
      rect(gx + u, gy, 1, gh, "#3a3452");
    };
    const inner = left ? x0 + 6 * u : x0 + 3 * u;
    const innerW = hw - 9 * u;
    // panel grooves across the half, and one down by the outer edge
    groove(inner, h * 0.32, innerW);
    groove(inner, h * 0.66, innerW);
    const stripX = left ? x0 + 14 * u : x1 - 15 * u;
    vgroove(stripX, 6 * u, h - 12 * u);
    // grip ribs on the outer strip
    const ribX = left ? x0 + 6 * u : x1 - 13 * u;
    for (let ry = h * 0.3; ry < h * 0.7; ry += 4 * u) {
      rect(ribX, ry, 6 * u, u, DARK);
      rect(ribX, ry + u, 6 * u, 1, LIGHT);
    }
    // a header strip with vent slots
    slab(x0 + (left ? 16 * u : 3 * u), 4 * u, hw - 20 * u, 8 * u, BRACE);
    for (let sx = x0 + (left ? 20 * u : 7 * u); sx < x0 + hw - (left ? 6 * u : 19 * u); sx += 6 * u) {
      rect(sx, 6 * u, 3 * u, 4 * u, "#06050a");
      rect(sx, 10 * u - 1, 3 * u, 1, "#3a3452");
    }
    // a tread-plate kick plate along the bottom
    const ky = h - 16 * u;
    slab(x0 + (left ? 16 * u : 3 * u), ky, hw - 20 * u, 12 * u, "#2a2540");
    for (let ty = ky + 3 * u; ty < ky + 10 * u; ty += 3 * u) {
      for (
        let tx = x0 + (left ? 19 * u : 6 * u) + ((ty / (3 * u)) % 2) * 2 * u;
        tx < x0 + hw - (left ? 6 * u : 19 * u);
        tx += 4 * u
      ) {
        rect(tx, ty, 2 * u, u, LIGHT);
        rect(tx, ty + u, 2 * u, 1, DARK);
      }
    }
    // the centre brace across the door, with a louvred vent
    const by = h * 0.4;
    const bh = h * 0.2;
    slab(x0 + 4, by, hw - 8, bh, BRACE);
    const vw = hw * 0.46;
    const vx = x0 + (hw - vw) / 2;
    const vh = bh * 0.5;
    const vy = by + (bh - vh) / 2;
    rect(vx, vy, vw, vh, DARK);
    // bolts at the brace's ends, and a row of indicator lights above the vent
    for (const bx of [x0 + 9, x1 - 10]) {
      rivet(bx, by + bh * 0.3);
      rivet(bx, by + bh * 0.7);
    }
    for (let k = 0; k < 5; k++) {
      const lx = vx + (vw * (k + 0.5)) / 5 - u;
      const ly = by + (vy - by) / 2 - u;
      rect(lx - 1, ly - 1, 2 * u + 2, 2 * u + 2, "#06050a");
      rect(lx, ly, 2 * u, 2 * u, k === 2 ? "#e0a040" : "#5fd8e8");
      rect(lx, ly, u, u, "#ffffff");
    }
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
      // an inset border and an embossed chevron pointing the way this half opens
      rect(px + 3 * u, py + 3 * u, pw - 6 * u, 1, "#1a1626");
      rect(px + 3 * u, py + ph - 3 * u, pw - 6 * u, 1, LIGHT);
      const cx = px + pw / 2;
      const cy = py + ph / 2;
      const dir = left ? -1 : 1;
      for (let c = -1; c <= 1; c++) {
        const ox = cx + c * 6 * u;
        for (let t = 0; t < 4 * u; t++) {
          rect(ox + dir * (4 * u - t) * 0.6, cy - t, 2 * u, 1, t % 2 ? LIGHT : "#3d3754");
          rect(ox + dir * (4 * u - t) * 0.6, cy + t, 2 * u, 1, "#1a1626");
        }
      }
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
