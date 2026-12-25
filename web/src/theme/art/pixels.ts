import { clamp, mix, type Vec } from "$lib/robotArm";

/** Metal, light and shadow drawn pixel by pixel, for things that turn in every direction (robotPixels). */
export type Rgb = readonly [r: number, g: number, b: number];
export type Ramp = readonly Rgb[];

const hex = (s: string): Rgb => [
  parseInt(s.slice(1, 3), 16),
  parseInt(s.slice(3, 5), 16),
  parseInt(s.slice(5, 7), 16),
];
/** a material's few colours, from dark to light */
export const ramp = (...colours: string[]): Ramp => colours.map(hex);
export const shade = (of: Ramp, n: number): Rgb => of[clamp(n, 0, of.length - 1)] ?? LINE;

export const LINE = hex("#07050c");
export const STEEL = ramp(
  "#120e1c",
  "#211b31",
  "#342d49",
  "#4a4364",
  "#676084",
  "#8c85a8",
  "#b7b1cb",
  "#e2deef",
);
export const DARK = ramp("#0a0711", "#120d1e", "#1b1529", "#262037", "#352d4b", "#4a4065", "#6a5f8a");
export const BRASS = ramp("#1e1110", "#3c2218", "#643c22", "#935f2e", "#bf8a42", "#e0b565", "#f8e2a4");
export const RUBBER = ramp("#0a0810", "#17121f", "#262030", "#393148", "#564b68");
export const REDS = ramp("#2a0f14", "#5c1c20", "#93302c", "#c9594a");
export const HAZARD = ramp("#3a2a12", "#7a5a18", "#b98a1e", "#e0b02c", "#f6d560");
export const WHITE = ramp("#4a4364", "#8c85a8", "#cfcae0", "#f4f1fb");

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** 0..15, the same for the same pixel: what dithers */
export const bayer = (x: number, y: number): number => BAYER[(y & 3) * 4 + (x & 3)] ?? 0;
export const noise = (x: number, y: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** the light: from the top left, towards you */
export const LIGHT = [-0.46, -0.62, 0.64] as const;

/** how far a point is from a shape's edge, in the shape's own pixels (negative inside) */
export type Shape = (u: number, v: number) => number;
export const boxOf =
  (w: number, h: number, r = 0): Shape =>
  (u, v) => {
    const [a, b] = [Math.abs(u) - w / 2 + r, Math.abs(v) - h / 2 + r];
    return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r;
  };
export const discOf =
  (r: number): Shape =>
  (u, v) =>
    Math.hypot(u, v) - r;
/** a ring of metal seen from the front: lit outside at the top left, inside at the bottom right */
export const rim = (u: number, v: number, d: number, inner: number, outer: number): number => {
  const q = (d - inner) / (outer - inner);
  const lit = (u * -0.6 + v * -0.8) / (d || 1);
  return q > 0.62 ? 0.5 + lit * 0.42 : q > 0.3 ? 0.62 + lit * 0.14 : 0.36 - lit * 0.34;
};
/** what a curved glass mirrors: a soft window at the top left, a thin edge at the bottom right */
export const mirrored = (u: number, v: number, r: number): number => {
  const d = Math.hypot(u, v) / r;
  const a = Math.atan2(v, u);
  if (d > 0.66 && d < 0.84 && a > -2.75 && a < -1.75) return 0.42;
  if (d > 0.8 && d < 0.9 && a > 0.5 && a < 1.1) return 0.16;
  return 0;
};

type Each = (x: number, y: number) => void;
export interface Plate {
  readonly x: number;
  readonly y: number;
  readonly a?: number;
  /** nothing of it is further away than this */
  readonly r: number;
  readonly shape: Shape;
  readonly mat?: Ramp;
  readonly base?: number;
  readonly bevel?: number;
  readonly shadow?: Vec | null;
  /** its own colour somewhere */
  readonly paint?: (u: number, v: number, d: number, x: number, y: number) => Rgb | null;
}
export interface Turned {
  readonly x: number;
  readonly y: number;
  /** how it leans: the sine of its turn to the right and down */
  readonly lean: Vec;
  /** its outline from the back to the front: depth, radius */
  readonly rings: readonly Vec[];
  /** changes the side's tone */
  readonly side: (tone: number, depth: number, angle: number) => number;
  readonly face: (u: number, v: number, x: number, y: number) => Rgb;
}

export class Pixels {
  readonly image: ImageData;
  readonly #d: Uint8ClampedArray;
  /** drawn on since it was last cleared */
  #from: [number, number] = [Infinity, Infinity];
  #to: [number, number] = [0, 0];

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.image = new ImageData(w, h);
    this.#d = this.image.data;
  }
  /** the part that has something on it: x, y, w, h */
  get dirty(): readonly [number, number, number, number] {
    const [x, y] = this.#from;
    return x > this.w ? [0, 0, 0, 0] : [x, y, this.#to[0] - x, this.#to[1] - y];
  }
  clear(): void {
    const [x, y, w, h] = this.dirty;
    for (let row = y; row < y + h; row++) this.#d.fill(0, (row * this.w + x) * 4, (row * this.w + x + w) * 4);
    this.#from = [Infinity, Infinity];
    this.#to = [0, 0];
  }
  put(x: number, y: number, c: Rgb, a = 1): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || a <= 0) return;
    if (x < this.#from[0]) this.#from[0] = x;
    if (y < this.#from[1]) this.#from[1] = y;
    if (x >= this.#to[0]) this.#to[0] = x + 1;
    if (y >= this.#to[1]) this.#to[1] = y + 1;
    const i = (y * this.w + x) * 4;
    const d = this.#d;
    if (a >= 1) {
      d[i] = c[0];
      d[i + 1] = c[1];
      d[i + 2] = c[2];
      d[i + 3] = 255;
      return;
    }
    const b = (d[i + 3] ?? 0) / 255;
    const o = a + b * (1 - a);
    d[i] = (c[0] * a + (d[i] ?? 0) * b * (1 - a)) / o;
    d[i + 1] = (c[1] * a + (d[i + 1] ?? 0) * b * (1 - a)) / o;
    d[i + 2] = (c[2] * a + (d[i + 2] ?? 0) * b * (1 - a)) / o;
    d[i + 3] = o * 255;
  }
  /** a level 0..1 as one of a material's colours, a little dithered between them */
  tone(mat: Ramp, v: number, x: number, y: number, dither = 0.55): Rgb {
    return shade(mat, Math.round(clamp(v) * (mat.length - 1) + ((bayer(x, y) - 7.5) / 16) * dither));
  }
  each(x0: number, y0: number, x1: number, y1: number, f: Each): void {
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(this.h, y1); y++)
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(this.w, x1); x++) f(x, y);
  }
  /** what is there already gets darker */
  darken(x: number, y: number, k: number): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    for (let n = i; n < i + 3; n++) this.#d[n] = (this.#d[n] ?? 0) * (1 - k);
  }
  /** light falling on what is there, and a faint haze in the empty air */
  glow(cx: number, cy: number, r: number, c: Rgb, k: number, air: number): void {
    this.each(cx - r, cy - r, cx + r + 1, cy + r + 1, (x, y) => {
      const q = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
      if (q >= 1) return;
      const v = Math.round((1 - q) ** 2 * k * 9 + ((bayer(x, y) - 7.5) / 16) * 0.8) / 9;
      if (v <= 0) return;
      const i = (y * this.w + x) * 4;
      if ((this.#d[i + 3] ?? 0) <= 200) {
        this.put(x, y, c, v * air);
        return;
      }
      for (const n of [0, 1, 2] as const) {
        const was = this.#d[i + n] ?? 0;
        this.#d[i + n] = Math.min(255, was + c[n] * v * (0.25 + was / 255));
      }
    });
  }
  /** a flat plate, lit at its edges */
  plate({
    x,
    y,
    a = 0,
    r,
    shape,
    mat = STEEL,
    base = 0.42,
    bevel = 1.6,
    shadow = [2, 3],
    paint,
  }: Plate): void {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    if (shadow) {
      const [sx, sy] = shadow;
      this.each(x - r, y - r, x + r + sx, y + r + sy, (px, py) => {
        const [u, v] = [px - sx + 0.5 - x, py - sy + 0.5 - y];
        if (shape(u * c + v * s, -u * s + v * c) < 0.6) this.darken(px, py, 0.5);
      });
    }
    this.each(x - r, y - r, x + r + 1, y + r + 1, (px, py) => {
      const [qx, qy] = [px + 0.5 - x, py + 0.5 - y];
      const [u, v] = [qx * c + qy * s, -qx * s + qy * c];
      const d = shape(u, v);
      if (d > 1) return;
      const own = d > 0 ? LINE : paint?.(u, v, d, px, py);
      if (own) {
        this.put(px, py, own);
        return;
      }
      let k = base + (noise(Math.floor(u / 5) + 3, Math.round(v)) - 0.5) * 0.1 - v * 0.004;
      if (d > -bevel) {
        const gx = shape(u + 0.6, v) - shape(u - 0.6, v);
        const gy = shape(u, v + 0.6) - shape(u, v - 0.6);
        const m = Math.hypot(gx, gy) || 1;
        k = base - (((gx * c - gy * s) / m) * 0.55 + ((gx * s + gy * c) / m) * 0.8) * 0.32;
      }
      this.put(px, py, this.tone(mat, k, px, py));
    });
  }
  /** a round bar from one point to another */
  bar(a: Vec, b: Vec, r: number, mat: Ramp): void {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [dx, dy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    this.each(
      Math.min(a[0], b[0]) - r - 2,
      Math.min(a[1], b[1]) - r - 2,
      Math.max(a[0], b[0]) + r + 3,
      Math.max(a[1], b[1]) + r + 3,
      (px, py) => {
        const [u, v] = [px + 0.5 - a[0], py + 0.5 - a[1]];
        const along = u * dx + v * dy;
        const across = -u * dy + v * dx;
        const d = along < 0 || along > len ? 99 : Math.abs(across) - r;
        if (d > 1) return;
        const s = clamp(across / r, -1, 1);
        const lit = Math.max(0, -dy * s * LIGHT[0] + dx * s * LIGHT[1] + Math.sqrt(1 - s * s) * LIGHT[2]);
        this.put(px, py, d > 0 ? LINE : this.tone(mat, 0.12 + lit * 0.62 + lit ** 14 * 0.35, px, py));
      },
    );
  }
  /** a hose along some points; `ribbed`: how far its ribs are apart */
  hose(points: readonly Vec[], r: number, mat: Ramp, ribbed = 0): void {
    const parts: { a: Vec; ex: number; ey: number; m: number; from: number }[] = [];
    let long = 0;
    points.forEach((b, i) => {
      const a = points[i - 1];
      if (!a) return;
      const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
      parts.push({ a, ex, ey, m: ex * ex + ey * ey || 1, from: long });
      long += Math.hypot(ex, ey);
    });
    const xs = points.map((q) => q[0]);
    const ys = points.map((q) => q[1]);
    this.each(
      Math.min(...xs) - r - 2,
      Math.min(...ys) - r - 2,
      Math.max(...xs) + r + 2,
      Math.max(...ys) + r + 2,
      (x, y) => {
        let [best, lit, at] = [99, 0, 0];
        for (const { a, ex, ey, m, from } of parts) {
          if (Math.abs(x - a[0]) > 14 || Math.abs(y - a[1]) > 14) continue;
          const [px, py] = [x + 0.5 - a[0], y + 0.5 - a[1]];
          const t = clamp((px * ex + py * ey) / m);
          const [qx, qy] = [px - ex * t, py - ey * t];
          const d = Math.hypot(qx, qy);
          if (d < best) [best, lit, at] = [d, (qx * LIGHT[0] + qy * LIGHT[1]) / r, from + t * Math.sqrt(m)];
        }
        if (best < r)
          this.put(x, y, this.tone(mat, 0.42 + lit * 0.6 - (ribbed && at % ribbed < 1 ? 0.3 : 0), x, y));
        else if (best < r + 0.9) this.put(x, y, LINE);
      },
    );
  }
  /** a turned body seen along its axis, leaning */
  lathe({ x, y, lean: g, rings, side, face }: Turned): void {
    const first = rings[0];
    const last = rings.at(-1);
    if (!first || !last) return;
    const tilt = Math.min(0.96, Math.hypot(g[0], g[1]));
    const cos = Math.sqrt(1 - tilt * tilt);
    const [ax, ay] = tilt > 0.001 ? [g[0] / tilt, g[1] / tilt] : [1, 0];
    const [z0, z1] = [first[0], last[0]];
    /** depth, radius, and how steep it is there */
    const slices: (readonly [number, number, number])[] = [];
    for (let z = z1; z >= z0 - 0.01; z -= 0.6) {
      let [a, b] = [first, rings[1] ?? last];
      for (let i = 1; i < rings.length - 1; i++) {
        const [p, q] = [rings[i], rings[i + 1]];
        if (p && q && z > p[0]) [a, b] = [p, q];
      }
      const long = b[0] - a[0] || 1;
      slices.push([z, mix(a[1], b[1], clamp((z - a[0]) / long)), (b[1] - a[1]) / long]);
    }
    interface Seen {
      readonly n: number;
      readonly z: number;
      readonly slope: number;
      readonly u: number;
      readonly v: number;
      readonly d: number;
    }
    const big = Math.max(...rings.map((q) => q[1])) + 2;
    const depth = Math.max(-z0, z1) * tilt;
    /** what is seen there, or how far beside it that is */
    const find = (px: number, py: number): Seen | number => {
      let gap = 99;
      for (let n = 0; n < slices.length; n++) {
        const slice = slices[n];
        if (!slice) break;
        const [z, r, slope] = slice;
        const [u, v] = [px - x - g[0] * z, py - y - g[1] * z];
        const along = (u * ax + v * ay) / cos;
        const across = -u * ay + v * ax;
        const d = Math.hypot(along, across);
        if (d <= r) return { n, z, slope, u: along * ax - across * ay, v: along * ay + across * ax, d };
        gap = Math.min(gap, d - r);
      }
      return gap;
    };
    const [x0, y0] = [Math.floor(x - big - depth), Math.floor(y - big - depth)];
    const wide = Math.floor(x + big + depth + 1) - x0 + 1;
    const high = Math.floor(y + big + depth + 1) - y0 + 1;
    const seen = new Array<Seen | number | undefined>(wide * high);
    const [lx, ly] = [g[0] * (z1 - z0), g[1] * (z1 - z0)];
    const long = lx ** 2 + ly ** 2 || 1;
    const look = (px: number, py: number): Seen | number => {
      const [qx, qy] = [px - x0, py - y0];
      if (qx < 0 || qy < 0 || qx >= wide || qy >= high) return 99;
      const at = qy * wide + qx;
      const known = seen[at];
      if (known !== undefined) return known;
      const [u, v] = [px + 0.5 - x - g[0] * z0, py + 0.5 - y - g[1] * z0];
      const q = clamp((u * lx + v * ly) / long);
      return (seen[at] = Math.hypot(u - lx * q, v - ly * q) > big ? 99 : find(px + 0.5, py + 0.5));
    };
    this.each(x0, y0, x0 + wide + 3, y0 + high + 4, (px, py) => {
      if (typeof look(px - 3, py - 4) === "object") this.darken(px, py, 0.45);
    });
    this.each(x0, y0, x0 + wide, y0 + high, (px, py) => {
      const h = look(px, py);
      if (typeof h === "number") {
        if (h < 1) this.put(px, py, LINE);
        return;
      }
      if (h.n === 0) {
        this.put(px, py, face(h.u, h.v, px, py));
        return;
      }
      // (its normal, leaned with it)
      const m = h.d || 1;
      const out = 1 / Math.hypot(1, h.slope);
      const nz = -h.slope * out;
      const lit = Math.max(
        0,
        ((h.u / m) * out * cos + g[0] * nz) * LIGHT[0] +
          ((h.v / m) * out * cos + g[1] * nz) * LIGHT[1] +
          (Math.abs(nz) * cos + 0.25) * LIGHT[2],
      );
      const k = side(0.14 + lit * 0.66 + lit ** 10 * 0.25, h.z, Math.atan2(h.v, h.u));
      this.put(px, py, this.tone(STEEL, k, px, py));
    });
  }
  screw(x: number, y: number, turn: number): void {
    for (let j = -2; j <= 2; j++)
      for (let i = -2; i <= 2; i++) {
        const d = Math.hypot(i, j);
        if (d > 2.3) continue;
        const slot = Math.abs(i * Math.sin(turn) - j * Math.cos(turn)) < 0.5;
        this.put(
          Math.round(x) + i,
          Math.round(y) + j,
          d > 1.6 ? LINE : slot ? shade(DARK, 1) : shade(STEEL, i + j < 0 ? 6 : 4),
        );
      }
  }
}
