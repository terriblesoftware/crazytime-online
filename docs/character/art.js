/* Three concepts for the tutorial's character, drawn pixel by pixel (150 x 116, shown at 2x in the game). */
const W = 150, H = 116;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const mix = (a, b, k) => a + (b - a) * k;
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const ramp = (...c) => c.map(hex);
const STEEL = ramp("#120e1c", "#211b31", "#342d49", "#4a4364", "#676084", "#8c85a8", "#b7b1cb", "#e2deef");
const DARK = ramp("#0a0711", "#120d1e", "#1b1529", "#262037", "#352d4b", "#4a4065", "#6a5f8a");
const BRASS = ramp("#1e1110", "#3c2218", "#643c22", "#935f2e", "#bf8a42", "#e0b565", "#f8e2a4");
const RUBBER = ramp("#0a0810", "#17121f", "#262030", "#393148", "#564b68");
const HAZARD = ramp("#3a2a12", "#7a5a18", "#b98a1e", "#e0b02c", "#f6d560");
const WHITE = ramp("#4a4364", "#8c85a8", "#cfcae0", "#f4f1fb");
const RED = ramp("#0d0308", "#22050c", "#480a12", "#7d0f16", "#b8171a", "#ea3420", "#ff6a35", "#ffb36a", "#fff1cc");
const ICE = ramp("#050a16", "#0a1c33", "#103a5c", "#1a6a92", "#33a5cb", "#7fdcf3", "#d2f7ff", "#ffffff");
const PHOS = ramp("#040a08", "#08180f", "#0d321e", "#176037", "#2ba65a", "#6cf08a", "#c6ffd2", "#f6fff7");
const LINE = hex("#07050c");
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const noise = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
/** the light: from the top left, towards you */
const L = [-0.46, -0.62, 0.64];

class Art {
  constructor(w = W, h = H) {
    this.w = w; this.h = h;
    this.img = new ImageData(w, h);
    this.d = this.img.data;
  }
  clear() { if (this.back) this.d.set(this.back); else this.d.fill(0); }
  /** a wall of the station behind it: plates, their seams and rivets */
  wall() {
    this.each(0, 0, this.w, this.h, (x, y) => {
      const [u, v] = [(x + 26) % 50, (y + 34) % 58];
      let k = 0.24 - y * 0.0009 - Math.hypot(x - 60, y - 20) * 0.0008 + (noise(Math.floor(x / 6), y) - 0.5) * 0.05;
      if (u === 0 || v === 0) k = 0.02; else if (u === 1 || v === 1) k += 0.13;
      this.put(x, y, this.tone(DARK, k, x, y, 0.5));
      if ((u === 4 || u === 46) && (v === 4 || v === 54)) { this.put(x, y, DARK[5]); }
      if ((u === 5 || u === 47) && (v === 5 || v === 55)) { this.put(x, y, DARK[0]); }
    });
    this.back = this.d.slice();
  }
  put(x, y, c, a = 1) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || a <= 0) return;
    const i = (y * this.w + x) * 4, d = this.d, b = d[i + 3] / 255, o = a + b * (1 - a);
    for (let k = 0; k < 3; k++) d[i + k] = (c[k] * a + d[i + k] * b * (1 - a)) / o;
    d[i + 3] = o * 255;
  }
  /** a level 0..1 as one of a material's few colours, a little dithered between them */
  tone(mat, v, x, y, dither = 0.55) {
    const n = clamp(v) * (mat.length - 1) + ((BAYER[(y & 3) * 4 + (x & 3)] - 7.5) / 16) * dither;
    return mat[clamp(Math.round(n), 0, mat.length - 1)];
  }
  each(x0, y0, x1, y1, f) {
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(this.h, y1); y++)
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(this.w, x1); x++) f(x, y);
  }
  /** what is there already gets darker */
  shade(x, y, k) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    for (let n = 0; n < 3; n++) this.d[i + n] *= 1 - k;
  }
  /** light falling on what is there, and a faint haze in the empty air */
  glow(cx, cy, r, c, k, air = 0.3) {
    this.each(cx - r, cy - r, cx + r + 1, cy + r + 1, (x, y) => {
      const q = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
      if (q >= 1) return;
      let v = (1 - q) ** 2 * k;
      v = Math.round(v * 9 + ((BAYER[(y & 3) * 4 + (x & 3)] - 7.5) / 16) * 0.8) / 9;
      if (v <= 0) return;
      const i = (y * this.w + x) * 4;
      if (this.d[i + 3] > 200)
        for (let n = 0; n < 3; n++) this.d[i + n] = Math.min(255, this.d[i + n] + c[n] * v * (0.25 + this.d[i + n] / 255));
      else this.put(x, y, c, v * air);
    });
  }
  /** a flat plate, `f` its distance function in its own pixels; lit at its edges */
  plate({ x, y, a = 0, r, f, mat = STEEL, base = 0.42, bevel = 1.6, brushed = 0.05, shadow = [2, 3], paint }) {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const at = (px, py) => { const [u, v] = [px + 0.5 - x, py + 0.5 - y]; return [u * c + v * s, -u * s + v * c]; };
    if (shadow) this.each(x - r, y - r, x + r + shadow[0], y + r + shadow[1], (px, py) => {
      const [u, v] = at(px - shadow[0], py - shadow[1]);
      if (f(u, v) < 0.6) this.shade(px, py, 0.5);
    });
    this.each(x - r, y - r, x + r + 1, y + r + 1, (px, py) => {
      const [u, v] = at(px, py), d = f(u, v);
      if (d > 1) return;
      if (d > 0) { this.put(px, py, LINE); return; }
      const own = paint && paint(u, v, d, px, py);
      if (own) { this.put(px, py, own); return; }
      let k = base + (noise(Math.floor(u / 5) + 3, Math.round(v)) - 0.5) * brushed * 2 - v * 0.004;
      if (d > -bevel) {
        const [gx, gy] = [f(u + 0.6, v) - f(u - 0.6, v), f(u, v + 0.6) - f(u, v - 0.6)];
        const m = Math.hypot(gx, gy) || 1, [nx, ny] = [(gx * c - gy * s) / m, (gx * s + gy * c) / m];
        k = base - (nx * 0.55 + ny * 0.8) * 0.32;
      }
      this.put(px, py, this.tone(mat, k, px, py));
    });
  }
  /** a round bar from one point to another; `ring(t)` changes its tone along it */
  bar(x0, y0, x1, y1, r, mat = STEEL, { shadow = [2, 3], ring, gain = 1, round = false } = {}) {
    const len = Math.hypot(x1 - x0, y1 - y0) || 1, [dx, dy] = [(x1 - x0) / len, (y1 - y0) / len];
    const hit = (px, py) => {
      const [u, v] = [px + 0.5 - x0, py + 0.5 - y0], t = u * dx + v * dy, q = -u * dy + v * dx;
      const over = round ? Math.max(-t, t - len, 0) : t < 0 || t > len ? 99 : 0;
      return [t, q, Math.hypot(q, over) - r];
    };
    const box = [Math.min(x0, x1) - r - 2, Math.min(y0, y1) - r - 2, Math.max(x0, x1) + r + 3, Math.max(y0, y1) + r + 3];
    if (shadow) this.each(box[0], box[1], box[2] + 3, box[3] + 4, (px, py) => {
      if (hit(px - shadow[0], py - shadow[1])[2] < 0.6) this.shade(px, py, 0.45);
    });
    this.each(...box, (px, py) => {
      const [t, q, d] = hit(px, py);
      if (d > 1) return;
      if (d > 0) { this.put(px, py, LINE); return; }
      const s = clamp(q / r, -1, 1), z = Math.sqrt(1 - s * s);
      const lit = -dy * s * L[0] + dx * s * L[1] + z * L[2];
      let k = 0.12 + Math.max(0, lit) * 0.62 + Math.max(0, lit) ** 14 * 0.35;
      if (ring) k *= ring(t, len);
      this.put(px, py, this.tone(mat, k * gain, px, py));
    });
  }
  /** a hose or cable through some points */
  hose(p, r, mat = RUBBER, ribbed = 0) {
    const n = 26, pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, a = (1 - t) ** 3, b = 3 * t * (1 - t) ** 2, c = 3 * t * t * (1 - t), d = t ** 3;
      pts.push([0, 1].map((k) => a * p[0][k] + b * p[1][k] + c * p[2][k] + d * p[3][k]));
    }
    const near = (px, py) => {
      let best = [99, 0, 0];
      for (let i = 0; i < n; i++) {
        const [a, b] = [pts[i], pts[i + 1]];
        if (Math.abs(px - a[0]) > r + 6 || Math.abs(py - a[1]) > r + 6) continue;
        const [ex, ey] = [b[0] - a[0], b[1] - a[1]], m = ex * ex + ey * ey || 1;
        const t = clamp(((px - a[0]) * ex + (py - a[1]) * ey) / m), [qx, qy] = [px - a[0] - ex * t, py - a[1] - ey * t];
        const d = Math.hypot(qx, qy);
        if (d < best[0]) best = [d, (qx * L[0] + qy * L[1]) / r, (i + t) * Math.sqrt(m)];
      }
      return best;
    };
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    this.each(Math.min(...xs) - r - 2, Math.min(...ys) - r - 2, Math.max(...xs) + r + 5, Math.max(...ys) + r + 6, (x, y) => {
      const s = near(x - 1.5, y - 2.5);
      if (s[0] < r + 0.5) this.shade(x, y, 0.4);
      const [d, lit, t] = near(x + 0.5, y + 0.5);
      if (d < r) {
        let k = 0.42 + lit * 0.6;
        if (ribbed && t % ribbed < 1) k -= 0.3;
        this.put(x, y, this.tone(mat, k, x, y));
      } else if (d < r + 0.9) this.put(x, y, LINE);
    });
  }
  /**
   * a turned body seen along its axis: rings [depth, radius] from the back to the front, leaning by
   * `g` (the sine of the turn, to the right and down). `side(k, depth, angle)` changes the side's
   * tone; `face(u, v)` paints the front
   */
  lathe({ x, y, g, rings, mat = STEEL, side, face, gain = 1, shadow = [3, 4] }) {
    const tilt = Math.min(0.96, Math.hypot(g[0], g[1])), cos = Math.sqrt(1 - tilt * tilt);
    const [ax, ay] = tilt > 0.001 ? [g[0] / tilt, g[1] / tilt] : [1, 0];
    const z0 = rings[0][0], z1 = rings.at(-1)[0], slices = [];
    for (let z = z1; z >= z0 - 0.01; z -= 0.6) {
      let i = 0;
      while (i < rings.length - 2 && z > rings[i + 1][0]) i++;
      const [a, b] = [rings[i], rings[i + 1]], q = clamp((z - a[0]) / (b[0] - a[0] || 1));
      slices.push([z, mix(a[1], b[1], q), (b[1] - a[1]) / (b[0] - a[0] || 1)]);
    }
    const big = Math.max(...rings.map((q) => q[1])) + 2, depth = Math.max(-z0, z1) * tilt;
    const find = (px, py) => {
      let gap = 99;
      for (let n = 0; n < slices.length; n++) {
        const [z, r, slope] = slices[n];
        const [u, v] = [px - x - g[0] * z, py - y - g[1] * z];
        const along = (u * ax + v * ay) / cos, across = -u * ay + v * ax, d = Math.hypot(along, across);
        if (d <= r) return { n, z, slope, u: along * ax - across * ay, v: along * ay + across * ax, d, r };
        gap = Math.min(gap, d - r);
      }
      return gap;
    };
    const box = [x - big - depth, y - big - depth, x + big + depth + 1, y + big + depth + 1].map(Math.floor);
    const wide = box[2] - box[0] + 1, seen = new Array(wide * (box[3] - box[1] + 1));
    const axis = [g[0] * (z1 - z0), g[1] * (z1 - z0)], long = axis[0] ** 2 + axis[1] ** 2 || 1;
    const look = (px, py) => {
      const [qx, qy] = [Math.floor(px) - box[0], Math.floor(py) - box[1]];
      if (qx < 0 || qy < 0 || qx >= wide || py >= box[3] + 1) return 99;
      return (seen[qy * wide + qx] ??= (() => {
        const [u, v] = [px - x - g[0] * z0, py - y - g[1] * z0], q = clamp((u * axis[0] + v * axis[1]) / long);
        return Math.hypot(u - axis[0] * q, v - axis[1] * q) > big ? 99 : find(px, py);
      })());
    };
    if (shadow) this.each(box[0], box[1], box[2] + shadow[0], box[3] + shadow[1], (px, py) => {
      if (typeof look(px + 0.5 - shadow[0], py + 0.5 - shadow[1]) === "object") this.shade(px, py, 0.45);
    });
    this.each(...box, (px, py) => {
      const h = look(px + 0.5, py + 0.5);
      if (typeof h === "number") { if (h < 1) this.put(px, py, LINE); return; }
      if (h.n === 0) { this.put(px, py, face(h.u, h.v, px, py)); return; }
      const m = h.d || 1, [nx, ny] = [h.u / m, h.v / m], out = 1 / Math.hypot(1, h.slope), nz = -h.slope * out;
      // (its normal, leaned with it)
      const lit = (nx * out * cos + g[0] * nz) * L[0] + (ny * out * cos + g[1] * nz) * L[1] + (Math.abs(nz) * cos + 0.25) * L[2];
      let k = 0.14 + Math.max(0, lit) * 0.66 + Math.max(0, lit) ** 10 * 0.25;
      let own = mat;
      if (side) { const s = side(k, h.z, Math.atan2(h.v, h.u)); if (Array.isArray(s)) [k, own] = s; else k = s; }
      this.put(px, py, this.tone(own, k * gain, px, py));
    });
  }
  screw(x, y, turn = 0.6) {
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const d = Math.hypot(i, j);
      if (d > 2.3) continue;
      const slot = Math.abs(i * Math.sin(turn) - j * Math.cos(turn)) < 0.5;
      this.put(Math.round(x) + i, Math.round(y) + j, d > 1.6 ? LINE : slot ? DARK[1] : i + j < 0 ? STEEL[6] : STEEL[4]);
    }
  }
}
/** distance functions */
const boxOf = (w, h, r = 0) => (u, v) => {
  const [a, b] = [Math.abs(u) - w / 2 + r, Math.abs(v) - h / 2 + r];
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r;
};
const discOf = (r) => (u, v) => Math.hypot(u, v) - r;
/** a ring of metal round something, seen from the front: lit outside at the top left, inside at the bottom right */
const rim = (u, v, d, inner, outer) => {
  const q = (d - inner) / (outer - inner), lit = (u * -0.6 + v * -0.8) / (d || 1);
  return q > 0.62 ? 0.5 + lit * 0.42 : q > 0.3 ? 0.62 + lit * 0.14 : 0.36 - lit * 0.34;
};
/** what the glass over an eye mirrors: a soft window at the top left, a thin edge at the bottom right */
const mirror = (u, v, R) => {
  const d = Math.hypot(u, v) / R, a = Math.atan2(v, u);
  if (d > 0.66 && d < 0.84 && a > -2.75 && a < -1.75) return 0.42;
  if (d > 0.8 && d < 0.9 && a > 0.5 && a < 1.1) return 0.16;
  return 0;
};

// ------------------------------------------------------------------ A: the station clock
const A = {
  hang: 75,
  eye: [75, 52],
  rest: { px: 0, py: 0.12, glow: 0.62, size: 1, hour: 300, minute: 60, lamp: 1 },
  speed: { px: 6, py: 6, glow: 5, size: 3, hour: 420, minute: 420, lamp: 6 },
  turns: ["hour", "minute"],
  pose(state, t, look, now) {
    const time = { hour: ((now.getHours() % 12) + now.getMinutes() / 60) * 30, minute: now.getMinutes() * 6 };
    const p = { ...this.rest, ...time };
    if (state === "talk") p.glow = 0.4 + 0.6 * speech(t);
    if (state === "look") {
      const a = (Math.atan2(look[0], -look[1]) * 180) / Math.PI;
      Object.assign(p, { px: look[0], py: look[1], hour: a, minute: a, glow: 0.8 });
    }
    if (state === "pleased") Object.assign(p, { glow: 0.95, size: 1.18, hour: 302, minute: 58 });
    if (state === "cross") Object.assign(p, { glow: 0.5, size: 0.62, py: 0.25, hour: 242, minute: 118, lamp: 0.25 });
    return p;
  },
  draw(g, p, t, state) {
    const [cx, cy] = this.eye;
    // the plate on the ceiling, and the two posts
    g.plate({ x: 75, y: 3, r: 36, f: boxOf(62, 8, 1), base: 0.4 });
    for (const x of [49, 101]) g.screw(x, 3, x);
    for (const x of [62, 88]) {
      g.bar(x, 7, x, 26, 2.6);
      g.plate({ x, y: 8, r: 7, f: boxOf(9, 3), base: 0.5, shadow: null });
    }
    // the case leans down to you: its upper side shows
    const R = 34, dial = 29, lens = 16.5;
    g.lathe({
      x: cx, y: cy, g: [0, 0.3],
      rings: [[-20, 26], [-15, 31.5], [-3, 32], [-2.4, R], [1, R]],
      side: (k, z) => (z > -8.2 && z < -7 ? k * 0.45 : k),
      face: (u, v, x, y) => {
        const d = Math.hypot(u, v), a = Math.atan2(u, -v);
        if (d > dial) return g.tone(STEEL, rim(u, v, d, dial, R), x, y);
        if (d > dial - 1) return LINE;
        // the lens in the middle
        if (d < lens) {
          if (d > lens - 2.6) return g.tone(STEEL, rim(u, v, d, lens - 2.6, lens) * 0.92, x, y);
          if (d > lens - 3.5) return LINE;
          const G = lens - 3.5, [qx, qy] = [u - p.px * 4.2, v - p.py * 4.2];
          const q = Math.hypot(qx, qy) / (G * p.size);
          let k = p.glow * (0.72 * Math.exp(-((q / 0.5) ** 2)) + 0.5 * Math.exp(-((q / 0.16) ** 2))) + 0.17 * p.glow * (1 - d / G);
          // rings in the deep of the glass
          if (Math.abs(d / G - 0.74) < 0.05) k += 0.07;
          const c = g.tone(RED, 0.05 + k, x, y, 0.4), m = mirror(u, v, G);
          return m ? c.map((n, i) => mix(n, [214, 196, 240][i], m)) : c;
        }
        // twelve lamps, one a second goes out: nothing else moves while it waits
        const part = ((a / (Math.PI * 2)) * 12 + 12.5) % 12, n = Math.floor(part), off = Math.abs(part - n - 0.5) * d * 0.5236;
        const long = n % 3 === 0, here = (state === "cross" ? 12 - (Math.floor(t) % 12) : Math.floor(t)) % 12;
        // (a small one is 2 x 2 pixels, put on whole ones so that all look alike)
        const b = (n * Math.PI) / 6, [mu, mv] = [Math.round(Math.sin(b) * 25.4), Math.round(-Math.cos(b) * 25.4)];
        const mark = long ? d > 23.6 && d < 28 && off < 1.25 : Math.max(Math.abs(Math.floor(x - cx) + 0.5 - mu), Math.abs(Math.floor(y - cy) + 0.5 - mv)) < 1;
        // the two hands start at the lens
        for (const [deg, len, w] of [[p.minute, 27.5, 1.2], [p.hour, 23, 2.1]]) {
          const b = (deg * Math.PI) / 180, along = u * Math.sin(b) - v * Math.cos(b), across = u * Math.cos(b) + v * Math.sin(b);
          if (along > 0 && along < len) {
            if (Math.abs(across) < Math.min(w, (len - along) * 0.6 + 0.5)) return g.tone(WHITE, across < 0.2 ? 1 : 0.62, x, y, 0);
            if (Math.abs(across) < w + 1) return LINE;
          }
        }
        if (mark) return g.tone(WHITE, (n === here ? 0.05 : long ? 0.74 : 0.6) * p.lamp + 0.03, x, y, 0);
        let k = 0.2 - (v / dial) * 0.05;
        if (Math.abs(d - 22) < 0.5) k -= 0.12;
        const c = g.tone(DARK, k, x, y, 0.5), near = clamp(1 - (d - lens) / 9) ** 2 * p.glow * 0.45;
        return c.map((n, i) => n + [230, 40, 26][i] * Math.round(near * 6) / 6 * 0.6);
      },
    });
    for (let i = 0; i < 6; i++) {
      const a = ((i + 0.5) / 6) * Math.PI * 2;
      g.put(Math.round(cx + Math.sin(a) * 31.3 - 0.5), Math.round(cy + 0.2 - Math.cos(a) * 30.6 - 0.5), LINE);
      g.put(Math.round(cx + Math.sin(a) * 31.3 - 1.5), Math.round(cy + 0.2 - Math.cos(a) * 30.6 - 1.5), STEEL[7]);
    }
    g.glow(cx, cy, 46, [255, 52, 34], p.glow * 0.2, 0.6);
  },
};

// ------------------------------------------------------------------ B: the pendulum
const B = {
  hang: 75,
  eye: [75, 77],
  rest: { swing: 0, px: 0, py: 0.1, open: 0.62, glow: 0.8 },
  speed: { swing: 26, px: 3.2, py: 3.2, open: 3.4, glow: 6 },
  turns: [],
  pose(state, t, look) {
    // there and back at an even speed, with a short stop at each end
    const beat = (period, size) => {
      const q = (t / period) % 1, tri = q < 0.5 ? q * 4 - 1 : 3 - q * 4;
      return clamp(tri * 1.18, -1, 1) * size;
    };
    const p = { ...this.rest, swing: beat(2, 3.4) };
    if (state === "talk") Object.assign(p, { swing: beat(2, 3.4), open: 0.42 + 0.4 * speech(t) });
    if (state === "look") Object.assign(p, { swing: -look[0] * 9, px: look[0], py: look[1], open: 0.72, glow: 1 });
    if (state === "pleased") Object.assign(p, { swing: beat(1, 6), open: 0.95, glow: 1 });
    if (state === "cross") Object.assign(p, { swing: 0, open: 0.2, glow: 0.85, py: 0.2 });
    return p;
  },
  at(p) {
    const a = (p.swing * Math.PI) / 180, far = 66;
    return [75 - Math.sin(a) * far, 11 + Math.cos(a) * far, a];
  },
  draw(g, p, t, state) {
    const [bx, by, a] = this.at(p), [sx, sy] = [-Math.sin(a), Math.cos(a)], [ox, oy] = [Math.cos(a), Math.sin(a)];
    const on = (far, off = 0) => [75 + sx * far + ox * off, 11 + sy * far + oy * off];
    // the bracket and the wheel the pendulum lets go on, a tooth a swing
    g.plate({ x: 75, y: 2, r: 32, f: boxOf(54, 7, 1), base: 0.4 });
    for (const x of [52, 98]) g.screw(x, 2, x * 2);
    const turn = Math.floor(t * (state === "pleased" ? 2 : 1)) * (Math.PI / 15) * (state === "cross" ? 0 : 1);
    g.plate({
      x: 93, y: 14, a: turn, r: 13, mat: BRASS, base: 0.55, bevel: 1.2,
      f: (u, v) => {
        const d = Math.hypot(u, v), n = (((Math.atan2(v, u) / (Math.PI * 2)) * 15) % 1 + 1) % 1;
        const teeth = d - (9 + (1 - n) * 2.6), hole = Math.max(4.2 - d, d - 7.2), spoke = Math.min(Math.abs(u), Math.abs(v)) - 0.9;
        return Math.max(teeth, -Math.max(hole, -spoke));
      },
    });
    g.plate({ x: 93, y: 14, r: 4, f: discOf(2), mat: BRASS, base: 0.75, shadow: null });
    // the anchor over it, rocking with the rod
    g.plate({ x: 75, y: 11, a: a * 1.4, r: 24, base: 0.55, f: (u, v) => Math.max(Math.abs(Math.hypot(u - 9, v - 9) - 13) - 1.4, v + 1, -u - 1.5) });
    // the rod: steel, brass, steel, as in good clocks
    for (const [off, mat, r, from, to] of [[-4, STEEL, 1.2, 6, 52], [4, STEEL, 1.2, 6, 52], [0, BRASS, 1.7, 0, 58]])
      g.bar(...on(from, off), ...on(to, off), r, mat);
    for (const far of [8, 30, 50]) { const [x, y] = on(far); g.plate({ x, y, a, r: 9, f: boxOf(13, 3.6, 0.5), base: 0.55 }); }
    { const [x, y] = on(0); g.plate({ x, y, r: 6, f: discOf(4), base: 0.55 }); g.screw(x, y, a + 0.7); }
    // a cable down to the eye
    g.hose([[62, 5], [54, 34], [on(34, -13)[0], on(34, -13)[1]], on(54, -9)], 1.1);
    // its point, under the weight
    const tip = on(95);
    g.plate({ x: tip[0], y: tip[1], a, r: 10, mat: BRASS, base: 0.55, f: (u, v) => Math.max(Math.abs(u) - (3.4 - v) * 0.5, -v - 6) });
    // the weight is the eye
    const R = 22, inner = 16.5, look = [p.px * 0.52, p.py * 0.52];
    g.lathe({
      x: bx, y: by, g: look,
      rings: [[-20, 9], [-16, 15.5], [-9, 20], [-2, R], [2, R]],
      side: (k, z) => (z > -3.4 && z < -2.2 ? k * 0.4 : z > -2 ? [k * 1.05, BRASS] : k),
      face: (u, v, x, y) => {
        const d = Math.hypot(u, v);
        if (d > inner) return d > inner + 2.4 ? g.tone(BRASS, rim(u, v, d, inner + 2.4, R), x, y) : g.tone(STEEL, rim(u, v, d, inner, inner + 2.4) * 0.8, x, y);
        if (d > inner - 1) return LINE;
        // the shutter: seven blades that leave a hole
        const n = 7, hole = 2.4 + p.open * 10.6, twist = p.open * 0.9;
        let [far, blade, next] = [-99, 0, -99];
        for (let i = 0; i < n; i++) {
          const b = (i / n) * Math.PI * 2 + twist, q = u * Math.cos(b) + v * Math.sin(b);
          if (q > far) [next, far, blade] = [far, q, i]; else if (q > next) next = q;
        }
        if (far > hole) {
          const b = (blade / n) * Math.PI * 2 + twist, lit = Math.cos(b) * -0.5 + Math.sin(b) * -0.7;
          if (far - next < 0.7) return DARK[0];
          if (far < hole + 1) return g.tone(ICE, 0.42 * p.glow, x, y, 0.2);
          return g.tone(DARK, 0.5 + lit * 0.26 - (d / inner) * 0.08, x, y, 0.4);
        }
        const [qx, qy] = [u - p.px * 2, v - p.py * 2], q = Math.hypot(qx, qy) / inner;
        let k = p.glow * (0.24 + 0.58 * Math.exp(-((q / 0.42) ** 2)) + 0.4 * Math.exp(-((q / 0.15) ** 2)));
        if (Math.abs(q - 0.56) < 0.035) k += 0.12;
        const m = mirror(u, v, inner) * 0.8, c = g.tone(ICE, k, x, y, 0.4);
        return m ? c.map((e) => mix(e, 245, m)) : c;
      },
    });
    g.glow(bx, by, 34, [90, 210, 255], p.glow * (0.14 + p.open * 0.26), 0.5);
  },
};

// ------------------------------------------------------------------ C: the round screen on an arm
const C = {
  hang: 70,
  eye: [66, 76],
  rest: { x: 0, y: 0, px: 0.36, py: 0.26, dx: 0, dy: 0, smile: 0, lid: 0, wave: 0, glow: 0.85, puff: 0 },
  speed: { x: 34, y: 34, px: 3, py: 3, dx: 8, dy: 8, smile: 7, lid: 7, wave: 12, glow: 6, puff: 2.5 },
  turns: [],
  pose(state, t, look) {
    const p = { ...this.rest };
    if (state === "idle") p.dx = [0, 0, 0.5, 0.5, 0, -0.4][Math.floor(t / 0.9) % 6];
    if (state === "talk") Object.assign(p, { wave: speech(t) });
    if (state === "look") Object.assign(p, { px: look[0] * 0.75, py: look[1] * 0.6, x: look[0] * 7, y: look[1] * 4, dx: look[0], dy: look[1] });
    if (state === "pleased") Object.assign(p, { smile: 1, y: -3, py: 0.05, glow: 1 });
    if (state === "cross") Object.assign(p, { lid: 1, y: 3, x: 2, px: 0.1, py: 0.12, dy: 0.2, glow: 0.9, puff: 1 });
    return p;
  },
  draw(g, p, t) {
    const [hx, hy] = [this.eye[0] + p.x, this.eye[1] + p.y], look = [p.px, p.py];
    // where the arm holds the head: behind it
    const neck = [hx - look[0] * 26 + 3, hy - look[1] * 26 - 5], foot = [66 + p.x * 0.35, 15];
    // the rail, with its stripes, and the trolley
    g.plate({
      x: 75, y: 2.5, r: 60, f: boxOf(118, 8, 1), base: 0.38,
      paint: (u, v, d, x, y) => (Math.abs(v) < 2 && Math.abs(u) < 52 && d < -1 ? ((u + v + 200) % 10 < 5 ? g.tone(HAZARD, 0.62 - v * 0.08 + (noise(x, y) - 0.5) * 0.3, x, y) : DARK[1]) : null),
    });
    for (const x of [19, 131]) g.screw(x, 2, x);
    // the elbow is where two arms of a fixed length meet
    const [l1, l2] = [39, 40], [dx, dy] = [neck[0] - foot[0], neck[1] - foot[1]], far = clamp(Math.hypot(dx, dy), 4, l1 + l2 - 1);
    const b = Math.atan2(dy, dx) - Math.acos((l1 * l1 + far * far - l2 * l2) / (2 * l1 * far));
    const elbow = [foot[0] + Math.cos(b) * l1, foot[1] + Math.sin(b) * l1];
    // two hoses hang behind
    g.hose([[foot[0] - 8, 12], [foot[0] - 34, 34], [neck[0] - 36, neck[1] - 26], [neck[0] - 6, neck[1] + 2]], 1.9, RUBBER, 3);
    g.hose([[foot[0] + 8, 12], [elbow[0] + 6, elbow[1] - 22], [elbow[0] + 22, elbow[1] + 20], [neck[0] + 10, neck[1] + 3]], 1.3, ramp("#2a0f14", "#5c1c20", "#93302c", "#c9594a"));
    // the arm: the lower part first, it is further back
    const part = (from, to, w) => {
      const a = Math.atan2(to[1] - from[1], to[0] - from[0]), len = Math.hypot(to[0] - from[0], to[1] - from[1]);
      g.plate({
        x: (from[0] + to[0]) / 2, y: (from[1] + to[1]) / 2, a, r: len / 2 + 6, f: boxOf(len + w, w, w / 2), base: 0.44,
        paint: (u, v, d, x, y) => (Math.abs(v) < w / 2 - 2.6 && Math.abs(u) < len / 2 - 6 ? (v < -w / 2 + 3.6 ? DARK[0] : g.tone(DARK, 0.22, x, y)) : null),
      });
      // the piston beside it
      const [nx, ny] = [-Math.sin(a), Math.cos(a)], q = -w / 2 - 0.5;
      const at = (k) => [mix(from[0], to[0], k) + nx * q, mix(from[1], to[1], k) + ny * q];
      g.bar(...at(0.16), ...at(0.86), 0.9, WHITE, { shadow: null });
      g.bar(...at(0.16), ...at(0.52), 1.7, STEEL, { shadow: null });
    };
    part(elbow, neck, 9);
    part(foot, elbow, 10);
    g.plate({ x: foot[0], y: 10, r: 18, f: boxOf(28, 11, 1.5), base: 0.46 });
    for (const [x, y, r] of [[...foot, 6], [...elbow, 6.5]]) {
      g.plate({ x, y, r: r + 2, f: discOf(r), base: 0.52 });
      g.plate({ x, y, r, f: discOf(r - 2.8), base: 0.32, shadow: null, mat: STEEL });
      g.screw(x - 0.5, y - 0.5, 0.4 + b);
    }
    // the tube: ribs for the heat, a rubber ring round the glass
    const R = 25, glass = 19.5;
    g.lathe({
      x: hx, y: hy, g: look,
      rings: [[-30, 9], [-27, 13], [-21, 14], [-15, 19], [-6, R - 1.5], [-5, R], [1, R]],
      side: (k, z, a) => (z < -21 ? k * (Math.floor(z * 0.8) % 2 ? 0.45 : 1) : z < -15 ? k * 0.9 : z < -6 && Math.abs(((a * 6) / Math.PI) % 1) < 0.2 ? k * 0.5 : k),
      face: (u, v, x, y) => {
        const d = Math.hypot(u, v);
        if (d > glass + 2.6) return g.tone(STEEL, rim(u, v, d, glass + 2.6, R), x, y);
        if (d > glass) return g.tone(RUBBER, 0.5 + ((u * -0.6 + v * -0.8) / d) * 0.4, x, y);
        // the beam draws the eye
        const [qx, qy] = [u - p.dx * 5.2, v - p.dy * 5.2], a = Math.atan2(qy, qx), q = Math.hypot(qx, qy);
        const wave = p.wave * (Math.sin(a * 5 + t * 21) * 1.5 + Math.sin(a * 8 - t * 34) * 1);
        const r = 9.6 + wave;
        let line = Math.abs(q - r), dot = Math.max(0, q - 2.6);
        // pleased: only the ring's upper half stays; displeased: a flat lid comes down on it
        if (p.smile > 0 && qy > mix(12, 1, p.smile)) line = 30;
        if (p.smile > 0) dot += p.smile * 8;
        if (p.lid > 0) {
          const lid = mix(-12, -1.5, p.lid);
          if (qy < lid - 0.8) { line = 30; dot = 30; }
          if (Math.abs(qy - lid) < 3 && Math.abs(qx) < Math.sqrt(Math.max(0, r * r - lid * lid)) + 1) line = Math.min(line, Math.abs(qy - lid));
        }
        const near = Math.min(line, dot);
        let k = p.glow * (Math.exp(-((near / 1.25) ** 2)) * 0.8 + Math.exp(-((near / 5) ** 2)) * 0.26) + 0.1;
        k *= 1 - (d / glass) ** 4 * 0.35;
        if (y % 2) k *= 0.8;
        const m = mirror(u, v, glass) * 0.55, c = g.tone(PHOS, k, x, y, 0.35);
        return m ? c.map((e, i) => mix(e, [206, 224, 226][i], m)) : c;
      },
    });
    for (const a of [0.8, 2.35, 3.95, 5.5]) {
      const cos = Math.sqrt(1 - Math.min(0.9, look[0] ** 2 + look[1] ** 2));
      const [u, v] = [Math.cos(a) * 23.6, Math.sin(a) * 23.6], m = Math.hypot(...look) || 1, [ax, ay] = [look[0] / m, look[1] / m], s = (u * ax + v * ay) * (cos - 1);
      const [x, y] = [Math.round(hx + look[0] + u + ax * s - 0.5), Math.round(hy + look[1] + v + ay * s - 0.5)];
      g.put(x, y, LINE); g.put(x - 1, y - 1, STEEL[7]); g.put(x, y - 1, STEEL[2]);
    }
    g.glow(hx + look[0], hy + look[1], 40, [92, 240, 138], p.glow * 0.26, 0.45);
    // steam from the neck when it is displeased
    if (p.puff > 0.02) for (let i = 0; i < 5; i++) {
      const q = (t * 0.9 + i / 5) % 1, [x, y] = [hx - 20 - q * 15 + Math.sin(i * 9) * 2, hy - 20 - q * 15];
      const r = 2 + q * 5.5;
      g.each(x - r, y - r, x + r + 1, y + r + 1, (px, py) => {
        const d = Math.hypot(px + 0.5 - x, py + 0.5 - y) / r, k = (1 - q) * (1 - d) * p.puff;
        if (k > 0.04 + BAYER[(py & 3) * 4 + (px & 3)] / 50) g.put(px, py, [200, 192, 222], 0.55);
      });
    }
  },
};

/** how loud it speaks: words and the gaps between them, from 0 to 1 */
function speech(t) {
  const n = Math.floor(t * 8.5), q = t * 8.5 - n;
  const at = (i) => (i % 7 === 6 || i % 17 > 14 ? 0 : 0.35 + noise(i, 3) * 0.65);
  return mix(at(n), at(n + 1), q);
}

/** a character that goes from pose to pose, every part at its own even speed */
class Actor {
  constructor(who, state = "idle", look = [0, 0.5]) {
    Object.assign(this, { who, state, look, p: null, t: 0 });
  }
  step(dt) {
    this.t += dt;
    const want = this.who.pose(this.state, this.t, this.look, new Date());
    if (!this.p) { this.p = want; return; }
    for (const [key, to] of Object.entries(want)) {
      let by = to - this.p[key];
      if (this.who.turns.includes(key)) by = ((((by + 180) % 360) + 360) % 360) - 180;
      const most = this.who.speed[key] * dt;
      this.p[key] += clamp(by, -most, most);
    }
  }
  draw(art) { art.clear(); this.who.draw(art, this.p, this.t, this.state); }
}
if (typeof window !== "undefined") Object.assign(window, { Art, Actor, A, B, C, W, H, speech });
