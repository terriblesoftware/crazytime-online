import { TEXTURE_CANVAS } from "$theme/art/canvas";

/**
 * The table's metal rail as pixel art: an old, used steel bar with a rounded profile, brushed
 * grain along each edge, scratches, a few dents and grime in the corners, and bolted corner
 * brackets. Painted once per table shape into a texture that covers the whole 100×100 world and is
 * scaled up with nearest filtering. Colours come from a short ramp with ordered dithering, so it
 * reads as hand-placed pixels rather than a gradient.
 */
export const RAIL_PX = 560;

interface Pt {
  readonly x: number;
  readonly y: number;
}

type RGB = readonly [number, number, number];

/** a cool steel ramp with a faint purple cast, dark to light */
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
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const hash = (x: number, y: number) => {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
};
/** smooth value noise */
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

interface Mark {
  readonly edge: number;
  /** position along the edge, 0..1 */
  readonly at: number;
  /** position across the rail, 0 (inner) .. 1 (outer) */
  readonly across: number;
  readonly size: number;
  readonly tone: number;
}

/**
 * @param inner the cloth's corners (world units, 0..100), clockwise or not
 * @param width how far the rail reaches out from the cloth, in world units
 */
export function paintRail(inner: readonly Pt[], width: number, seed = 7): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = RAIL_PX;
  canvas.height = RAIL_PX;
  const ctx = canvas.getContext("2d", TEXTURE_CANVAS);
  const n = inner.length;
  if (!ctx || n < 3) return canvas;

  // per edge: start, unit tangent, outward normal, length
  const cx = inner.reduce((s, p) => s + p.x, 0) / n;
  const cy = inner.reduce((s, p) => s + p.y, 0) / n;
  const edges = inner.map((a, i) => {
    const b = inner[(i + 1) % n] ?? a;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const tx = (b.x - a.x) / len;
    const ty = (b.y - a.y) / len;
    let nx = ty;
    let ny = -tx;
    // make sure the normal points away from the middle
    if (((a.x + b.x) / 2 - cx) * nx + ((a.y + b.y) / 2 - cy) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    return { a, tx, ty, nx, ny, len };
  });

  const random = rng(seed);
  const scratches: Mark[] = [];
  const dents: Mark[] = [];
  for (let e = 0; e < n; e++) {
    for (let k = 0; k < 7; k++) {
      scratches.push({
        edge: e,
        at: random(),
        across: 0.15 + random() * 0.75,
        size: 1.2 + random() * 5,
        tone: random() < 0.6 ? 1 : -1,
      });
    }
    for (let k = 0; k < 2 + Math.floor(random() * 2); k++) {
      dents.push({
        edge: e,
        at: 0.12 + random() * 0.76,
        across: 0.2 + random() * 0.6,
        size: 0.35 + random() * 0.45,
        tone: 0,
      });
    }
  }
  // light from the top left (world y grows downwards)
  const lx = -Math.SQRT1_2;
  const ly = -Math.SQRT1_2;
  const bracket = width * 1.12;
  const corners = inner.map((p, i) => {
    // the bracket sits on the rail's middle line, out along the corner's bisector
    const e0 = edges[(i - 1 + n) % n];
    const e1 = edges[i];
    const bx = (e0?.nx ?? 0) + (e1?.nx ?? 0);
    const by = (e0?.ny ?? 0) + (e1?.ny ?? 0);
    const bl = Math.hypot(bx, by) || 1;
    const out = (width * 0.5) / Math.cos(Math.PI / n);
    return { x: p.x + (bx / bl) * out, y: p.y + (by / bl) * out, ax: bx / bl, ay: by / bl };
  });

  const unitOf = () => 100 / RAIL_PX;
  // per edge, so each pixel only looks at its own edge's marks
  const scratchesOf = edges.map((_, e) => scratches.filter((m) => m.edge === e));
  const dentsOf = edges.map((_, e) => dents.filter((m) => m.edge === e));
  // a bracket only matters within its plate's reach of the corner
  const reach = (bracket * 0.62 + unitOf()) * Math.SQRT2;

  const image = ctx.createImageData(RAIL_PX, RAIL_PX);
  const data = image.data;
  const unit = 100 / RAIL_PX;
  for (let py = 0; py < RAIL_PX; py++) {
    for (let px = 0; px < RAIL_PX; px++) {
      const x = (px + 0.5) * unit;
      const y = (py + 0.5) * unit;
      // the distance outside the cloth: the largest over the (convex) polygon's edges
      let d = -Infinity;
      let e = 0;
      for (let i = 0; i < n; i++) {
        const edge = edges[i];
        if (!edge) continue;
        const di = (x - edge.a.x) * edge.nx + (y - edge.a.y) * edge.ny;
        if (di > d) {
          d = di;
          e = i;
        }
      }
      const edge = edges[e];
      if (!edge || d < -unit * 0.9 || d > width + unit * 1.2) continue;
      const along = (x - edge.a.x) * edge.tx + (y - edge.a.y) * edge.ty;
      const v = d / width;
      const facing = edge.nx * lx + edge.ny * ly;

      let level: number;
      if (d < 0) {
        level = -1; // a dark seam where rail meets cloth
      } else if (d > width) {
        level = -1; // the outline
      } else {
        // a rounded bar: dark inner bevel, a lit crown, a darker outer fall-off
        const crown = Math.exp(-(((v - 0.34) / 0.13) ** 2));
        const profile =
          v < 0.09 ? 0.18 : v > 0.86 ? 0.32 : 0.48 + 0.36 * crown - 0.22 * Math.max(0, v - 0.55);
        // brushed grain along the edge, plus fine speckle
        const grain = (noise(along * 0.9, d * 7) - 0.5) * 0.16 + (hash(px, py) - 0.5) * 0.08;
        // grime gathers on the inner side and towards the corners
        const toCorner = Math.min(along, edge.len - along);
        const grime = Math.max(0, 1 - toCorner / 4) * 0.14 + (v < 0.2 ? 0.06 : 0);
        const blotch = noise(along * 0.35 + e * 9, d * 0.8) > 0.68 ? 0.08 : 0;
        let k = profile * (0.78 + 0.3 * facing) + grain - grime - blotch;
        for (const s of scratchesOf[e] ?? []) {
          const start = s.at * edge.len;
          if (along < start || along > start + s.size) continue;
          // a thin, slightly slanted line
          const lineV = s.across + ((along - start) / s.size) * 0.08;
          if (Math.abs(v - lineV) * width < unit * 0.55) k += s.tone > 0 ? 0.28 : -0.22;
        }
        for (const dent of dentsOf[e] ?? []) {
          const ox = along - dent.at * edge.len;
          const oy = d - dent.across * width;
          const r = Math.hypot(ox, oy);
          if (r > dent.size) continue;
          // a dimple: the side towards the light falls into shadow, the far side catches it
          const toward = -(ox * (edge.tx * lx + edge.ty * ly) + oy * facing) / dent.size;
          k += -toward * 0.42 - 0.08;
        }
        // rivets along the outer flank, every few units, worn flat on top
        const pitch = edge.len / Math.max(2, Math.round(edge.len / 7));
        const nearest = Math.round(along / pitch) * pitch;
        if (nearest > pitch * 0.5 && nearest < edge.len - pitch * 0.5) {
          const ox = along - nearest;
          const oy = d - width * 0.74;
          const r = Math.hypot(ox, oy);
          const rivet = width * 0.13;
          if (r < rivet + unit * 0.5) {
            const dome = -(ox * (edge.tx * lx + edge.ty * ly) + oy * facing) / rivet;
            k = r > rivet ? 0.12 : 0.55 + 0.3 * dome;
          }
        }
        level = k;
      }

      // bolted corner brackets
      for (const c of corners) {
        const ox = x - c.x;
        const oy = y - c.y;
        if (ox * ox + oy * oy > reach * reach) continue;
        // a square plate turned along the corner bisector
        const u = ox * c.ax + oy * c.ay;
        const w = -ox * c.ay + oy * c.ax;
        const half = bracket * 0.62;
        if (Math.abs(u) > half + unit || Math.abs(w) > half + unit) continue;
        if (Math.abs(u) > half || Math.abs(w) > half) {
          level = -1;
          continue;
        }
        level = 0.3 + (noise(px * 0.5, py * 0.5) - 0.5) * 0.1 + (hash(px, py) - 0.5) * 0.06;
        // a bevelled rim: the sides facing the light (top left on screen) catch it
        const rim = half - unit * 1.2;
        if (Math.abs(u) > rim || Math.abs(w) > rim) {
          const [nx, ny] =
            Math.abs(u) >= Math.abs(w)
              ? [Math.sign(u) * c.ax, Math.sign(u) * c.ay]
              : [-Math.sign(w) * c.ay, Math.sign(w) * c.ax];
          level += nx * lx + ny * ly > 0 ? 0.2 : -0.14;
        }
        // the bolt: a domed head with a slot, lit from the top left
        const r = Math.hypot(ox, oy);
        const bolt = bracket * 0.32;
        if (r < bolt + unit * 0.6) {
          if (r > bolt) level = -1;
          else {
            const dome = -(ox * lx + oy * ly) / bolt;
            level = 0.62 + 0.34 * dome * (1 - (r / bolt) ** 2 * 0.3);
            // the slot, turned a little differently on each bolt
            const turn = hash(c.x, c.y) * Math.PI;
            const sx = ox * Math.cos(turn) + oy * Math.sin(turn);
            const sy = -ox * Math.sin(turn) + oy * Math.cos(turn);
            if (Math.abs(sy) < unit * 0.55 && Math.abs(sx) < bolt * 0.75) level = 0.1;
          }
        }
      }

      const i = (py * RAIL_PX + px) * 4;
      let colour: RGB;
      if (level < 0) colour = RAMP[0] ?? [0, 0, 0];
      else {
        const t = Math.max(0, Math.min(1, level)) * (RAMP.length - 2) + 1;
        const dither = ((BAYER[(py % 4) * 4 + (px % 4)] ?? 0) + 0.5) / 16;
        const index = Math.min(RAMP.length - 1, Math.floor(t + dither - 0.5));
        colour = RAMP[Math.max(1, index)] ?? [0, 0, 0];
      }
      data[i] = colour[0];
      data[i + 1] = colour[1];
      data[i + 2] = colour[2];
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
