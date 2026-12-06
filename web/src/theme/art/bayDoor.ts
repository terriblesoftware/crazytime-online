import { TEXTURE_CANVAS } from "$theme/art/canvas";

/**
 * The spaceship's bay door (Arrival), as heavy-duty pixel-art steel in the same style as the
 * table's rail: two thick halves meeting in an interlocking zig-zag seam lined with hazard stripes;
 * each half has a rounded steel frame, rounded reinforcement ribs studded with domed rivets,
 * recessed panels with cross bracing, brushed grain, dents, scratches and grime. Painted pixel by
 * pixel on a short steel ramp with ordered dithering, lit from the top left. The halves are cut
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

type RGB = readonly [number, number, number];

/** the rail's steel ramp, dark to light */
const RAMP: readonly RGB[] = [
  [10, 8, 16],
  [26, 22, 36],
  [44, 39, 58],
  [64, 58, 82],
  [86, 79, 106],
  [110, 102, 132],
  [138, 130, 160],
  [170, 163, 190],
  [208, 202, 224],
];
/** hazard stripes: worn amber and soot */
const AMBER: readonly RGB[] = [
  [92, 62, 18],
  [150, 104, 30],
  [204, 150, 52],
];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const hash = (x: number, y: number) => {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
};
function noise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** the seam's x (pixels) at row y, and whether this row is a tooth's horizontal edge */
function seamAt(w: number, h: number, y: number): number {
  const f = y / h;
  let x = 0.5;
  for (let i = 0; i < DOOR_SEAM.length - 1; i++) {
    const a = DOOR_SEAM[i];
    const b = DOOR_SEAM[i + 1];
    if (a && b && f >= a[1] && f <= b[1] && a[0] === b[0]) x = a[0];
  }
  return x * w;
}

export function paintBayDoor(w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", TEXTURE_CANVAS);
  if (!ctx) return canvas;

  /** brightness 0..1 per pixel (-1: the darkest outline), and hazard paint where set */
  const level = new Float32Array(w * h);
  const hazard = new Int8Array(w * h).fill(-1);
  const u = Math.max(1, Math.round(h / 150)); // one "unit" of detail, in pixels
  const random = rng(97);

  // the bare steel: brushed grain across, speckle, blotchy grime
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const grain = (noise(x * 0.04, y * 0.8) - 0.5) * 0.1 + (hash(x, y) - 0.5) * 0.07;
      const grime = noise(x * 0.025 + 7, y * 0.025) > 0.66 ? 0.07 : 0;
      level[y * w + x] = 0.4 + grain - grime;
    }
  }
  const add = (x: number, y: number, k: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = y * w + x;
    if (level[i] !== undefined) level[i] += k;
  };
  const set = (x: number, y: number, k: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    level[y * w + x] = k;
  };

  /** a rounded steel bar from (x0,y0) to (x1,y1), axis aligned: lit crown, dark flanks, outline */
  const bar = (x0: number, y0: number, x1: number, y1: number) => {
    const horizontal = x1 - x0 >= y1 - y0;
    for (let y = Math.floor(y0); y < y1; y++) {
      for (let x = Math.floor(x0); x < x1; x++) {
        const v = horizontal ? (y - y0) / (y1 - y0) : (x - x0) / (x1 - x0);
        const edge = horizontal ? Math.min(y - y0, y1 - 1 - y) : Math.min(x - x0, x1 - 1 - x);
        if (edge < 1) {
          set(x, y, -1);
          continue;
        }
        const crown = Math.exp(-(((v - 0.33) / 0.16) ** 2));
        const grain =
          (noise(horizontal ? x * 0.05 : y * 0.05, v * 9) - 0.5) * 0.12 + (hash(x, y) - 0.5) * 0.06;
        set(x, y, 0.3 + 0.42 * crown - 0.2 * Math.max(0, v - 0.6) + grain);
      }
    }
  };
  /** a recessed panel: the top/left inner walls in shadow, bottom/right walls lit */
  const recess = (x0: number, y0: number, x1: number, y1: number) => {
    const wall = 2 * u;
    for (let y = Math.floor(y0); y < y1; y++) {
      for (let x = Math.floor(x0); x < x1; x++) {
        const top = y - y0;
        const left = x - x0;
        const bottom = y1 - 1 - y;
        const right = x1 - 1 - x;
        let k = -0.08;
        if (Math.min(top, left) < wall && top <= bottom && left <= right) k = -0.2;
        else if (bottom < wall || right < wall) k = 0.12;
        add(x, y, k);
      }
    }
    // cross bracing: two raised diagonal straps
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    for (let y = Math.floor(y0) + wall; y < y1 - wall; y++) {
      for (let x = Math.floor(x0) + wall; x < x1 - wall; x++) {
        for (const s of [1, -1]) {
          // distance from the diagonal
          const px = x - x0;
          const py = s > 0 ? y - y0 : y1 - y;
          const d = (px * dy - py * dx) / len;
          const half = 2.2 * u;
          if (Math.abs(d) > half + 1) continue;
          if (Math.abs(d) > half) set(x, y, 0.08);
          else set(x, y, 0.36 + (s * d > 0 ? 0.1 : -0.06) + (hash(x, y) - 0.5) * 0.06);
        }
      }
    }
  };
  const rivet = (cx: number, cy: number, r: number) => {
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) {
      for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
        const ox = x + 0.5 - cx;
        const oy = y + 0.5 - cy;
        const d = Math.hypot(ox, oy);
        if (d > r + 0.8) continue;
        if (d > r) set(x, y, 0.08);
        else set(x, y, 0.5 + (0.3 * -(ox + oy)) / (r * 1.4) + (d < r * 0.35 ? 0.12 : 0));
      }
    }
  };

  for (const left of [true, false]) {
    const x0 = left ? 0 : w / 2;
    const x1 = left ? w / 2 : w;
    const hw = x1 - x0;
    const frame = 7 * u;
    // ribs across the half, with recessed panels between them
    const ribs = [0.2, 0.47, 0.8].map((f) => f * h);
    const ribH = 9 * u;
    const inner0 = left ? x0 + frame : x0 + 16 * u;
    const inner1 = left ? x1 - 16 * u : x1 - frame;
    let top = frame;
    for (const ry of ribs) {
      recess(inner0 + 3 * u, top + 3 * u, inner1 - 3 * u, ry - 3 * u);
      top = ry + ribH;
    }
    recess(inner0 + 3 * u, top + 3 * u, inner1 - 3 * u, h - frame - 3 * u);
    for (const ry of ribs) {
      bar(inner0, ry, inner1, ry + ribH);
      for (let rx = inner0 + 6 * u; rx < inner1 - 4 * u; rx += 11 * u) rivet(rx, ry + ribH / 2, 1.6 * u);
    }
    // the heavy frame round the outer three sides
    bar(x0, 0, x1, frame);
    bar(x0, h - frame, x1, h);
    if (left) bar(0, 0, frame, h);
    else bar(w - frame, 0, w, h);
    const outerX = left ? frame / 2 : w - frame / 2;
    for (let ry = frame + 8 * u; ry < h - frame - 4 * u; ry += 14 * u) rivet(outerX, ry, 1.5 * u);
    for (let rx = x0 + 12 * u; rx < x1 - 8 * u; rx += 18 * u) {
      rivet(rx, frame / 2, 1.4 * u);
      rivet(rx, h - frame / 2, 1.4 * u);
    }
    // dents: dimples whose lit side faces away from the light
    for (let k = 0; k < 6; k++) {
      const cx = x0 + hw * (0.15 + random() * 0.7);
      const cy = h * (0.08 + random() * 0.84);
      const r = (3 + random() * 6) * u;
      for (let y = Math.floor(cy - r); y < cy + r; y++) {
        for (let x = Math.floor(cx - r); x < cx + r; x++) {
          const ox = x - cx;
          const oy = y - cy;
          const d = Math.hypot(ox, oy);
          if (d < r) add(x, y, ((ox + oy) / r) * 0.16 - 0.05);
        }
      }
    }
    // scratches: thin slanted lines, light or dark
    for (let k = 0; k < 14; k++) {
      const sx = x0 + random() * hw;
      const sy = random() * h;
      const len = (6 + random() * 22) * u;
      const slope = (random() - 0.5) * 0.6;
      const tone = random() < 0.6 ? 0.2 : -0.16;
      for (let t = 0; t < len; t++) add(Math.round(sx + t), Math.round(sy + t * slope), tone);
    }
  }

  // hazard stripes along the zig-zag seam, then the seam itself
  const band = 9 * u;
  for (let y = 0; y < h; y++) {
    const sx = seamAt(w, h, y);
    for (let x = Math.floor(sx - band); x < sx + band; x++) {
      if (x < 0 || x >= w) continue;
      const d = Math.abs(x + 0.5 - sx);
      if (d < 1.5) {
        set(x, y, -1); // the gap
        continue;
      }
      if (d > band - 1) {
        set(x, y, 0.06);
        continue;
      }
      // diagonal stripes, worn through to the steel in places
      const stripe = Math.floor((x + y) / (6 * u)) % 2 === 0;
      const worn = noise(x * 0.3, y * 0.3) > 0.72;
      if (stripe && !worn) {
        const i = y * w + x;
        hazard[i] = d < band * 0.35 ? 2 : hash(x, y) > 0.3 ? 1 : 0;
      } else set(x, y, 0.16 + (hash(x, y) - 0.5) * 0.06);
    }
  }
  // the teeth's horizontal edges: a dark gap too
  for (const [, fy] of DOOR_SEAM) {
    const y = Math.round(fy * h);
    const a = seamAt(w, h, y - 1);
    const b = seamAt(w, h, y + 1);
    for (let x = Math.floor(Math.min(a, b)); x <= Math.max(a, b); x++) {
      set(x, y, -1);
      set(x, y + 1, -1);
    }
  }

  const image = ctx.createImageData(w, h);
  const data = image.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const k = level[i] ?? 0;
      let colour: RGB;
      const paint = hazard[i] ?? -1;
      if (paint >= 0) colour = AMBER[paint] ?? [0, 0, 0];
      else if (k < 0) colour = RAMP[0] ?? [0, 0, 0];
      else {
        const t = Math.max(0, Math.min(1, k)) * (RAMP.length - 2) + 1;
        const dither = ((BAYER[(y % 4) * 4 + (x % 4)] ?? 0) + 0.5) / 16;
        const index = Math.min(RAMP.length - 1, Math.floor(t + dither - 0.5));
        colour = RAMP[Math.max(1, index)] ?? [0, 0, 0];
      }
      data[i * 4] = colour[0];
      data[i * 4 + 1] = colour[1];
      data[i * 4 + 2] = colour[2];
      data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
