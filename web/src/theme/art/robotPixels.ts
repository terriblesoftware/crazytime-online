import { HEAD, RAD, clamp, forward, mix, type Vec } from "$lib/robotArm";
import {
  BRASS,
  DARK,
  HAZARD,
  LIGHT,
  LINE,
  REDS,
  RUBBER,
  STEEL,
  WHITE,
  bayer,
  boxOf,
  discOf,
  mirrored,
  ramp,
  rim,
  shade,
  type Pixels,
  type Rgb,
} from "$theme/art/pixels";
import {
  DIAL,
  GLASS,
  PEAK,
  eyeLines,
  flicker,
  hang,
  onDial,
  ripple,
  slip,
  swept,
  type RobotLook,
} from "$theme/art/robot";

/** The tutorial's robot for the classic look: steel, brass and a red screen, pixel by pixel. */
const SCREEN = ramp(
  "#0b0305",
  "#1d070b",
  "#3b0b12",
  "#75131a",
  "#bd241f",
  "#f4452c",
  "#ff8a5e",
  "#ffd0b0",
  "#fff6ec",
);
const HOLE: Rgb = [4, 3, 8];
const MIRRORED: Rgb = [226, 206, 224];
const UNLIT_HAND: Rgb = [84, 78, 104];
const EYE_LIGHT: Rgb = [255, 52, 34];
const blend = (a: Rgb, b: Rgb, k: number): Rgb => [
  mix(a[0], b[0], k),
  mix(a[1], b[1], k),
  mix(a[2], b[2], k),
];

/** a saucer's light from above: on the robot, and in the air around it */
const BEAM: Rgb = [150, 205, 255];
function drawBeam(g: Pixels, { joints, beam, t }: RobotLook): void {
  if (beam <= 0) return;
  const x0 = Math.round(joints.x);
  g.each(x0 - 64, 0, x0 + 64, g.h, (x, y) => {
    const down = y / g.h;
    const across = Math.abs(x + 0.5 - x0) / (30 + down * 34);
    if (across >= 1) return;
    // (soft rays, brighter at the top and in the middle, in few steps)
    const rays = 0.86 + 0.14 * Math.sin((x - x0) / (1 + down) / 2.6 + t * 3);
    const v = (1 - down) ** 0.9 * (1 - across ** 3) * rays * beam * 0.5;
    g.put(x, y, BEAM, Math.round(v * 12 + ((bayer(x, y) - 7.5) / 16) * 0.9) / 12);
  });
}

export function drawRobotPixels(g: Pixels, look: RobotLook): void {
  const { joints: q } = look;
  const f = forward(q);
  const top = q.rail - 10;
  // the rail along the ceiling
  if (q.rail > 0)
    g.each(0, 0, g.w, top + 9, (x, y) => {
      const v = y - top;
      if (v < 0) return;
      const metal = v === 0 ? 5 : v === 7 ? 1 : v === 1 || v === 6 ? 3 : null;
      const stripe = (x + v) % 12 < 6 ? shade(HAZARD, v < 4 ? 3 : 2) : shade(DARK, 1);
      g.put(x, y, v > 7 ? LINE : metal === null ? stripe : shade(STEEL, metal));
    });
  // the hatch: its frame comes down out of the ceiling, dark inside
  const hy = q.frame - 11;
  const hx = Math.round(look.hatchX);
  if (q.frame > 0)
    g.each(hx - 47, 0, hx + 47, hy + 11, (x, y) => {
      const u = Math.abs(x + 0.5 - hx);
      const v = y - hy;
      if (v < 0) return;
      if (u > 46 || v > 9) g.put(x, y, LINE);
      else if (u > 37) g.put(x, y, shade(STEEL, v === 0 ? 6 : u > 45 ? (x < hx ? 6 : 2) : v === 9 ? 2 : 4));
      else g.put(x, y, HOLE);
    });
  const flaps = () => {
    if (q.frame > 0)
      for (const s of [-1, 1]) {
        const a = (s < 0 ? q.hatch : 180 - q.hatch) * RAD;
        const [x, y] = [hx + s * 37, hy + 9];
        g.plate({
          x: x + Math.cos(a) * 18,
          y: y + Math.sin(a) * 18,
          a,
          r: 21,
          shape: boxOf(36, 4, 1),
          base: 0.5,
          paint: (u, v, d, px, py) =>
            d < -1 && Math.abs(u) < 13
              ? (u + v + 90) % 8 < 4
                ? g.tone(HAZARD, 0.6, px, py)
                : shade(DARK, 1)
              : null,
        });
        g.plate({ x, y, r: 5, shape: discOf(2.6), base: 0.6, shadow: null });
      }
  };
  // its two flaps: in front of what comes through, behind what hangs there
  const { up } = q;
  if (up > -2) flaps();
  if (up > -168 || q.frame === 0) {
    const [fx, fy] = f.foot;
    const side = Math.sin(q.e * RAD) < 0 ? 1 : -1;
    const [wx, wy] = f.wrist;
    // hoses behind everything
    g.hose(hang([fx - 6 * side, fy - 1], [wx - 5 * side, wy], 100, -side, look.drag), 1.9, RUBBER, 3);
    g.hose(hang([fx + 6 * side, fy - 1], [wx + 6 * side, wy + 2], 97, side, look.drag), 1.3, REDS);
    mast(g, Math.round(fx), fy);
    // the carriage, with its wheel
    const cy = 10 + up;
    g.plate({ x: fx, y: cy, r: 20, shape: boxOf(32, 13, 1.5), base: 0.46 });
    g.plate({
      x: fx + 10,
      y: cy + 1,
      a: -q.sy / 6,
      r: 9,
      mat: BRASS,
      base: 0.55,
      bevel: 1.1,
      shape: (u, v) => {
        const d = Math.hypot(u, v);
        const n = ((((Math.atan2(v, u) / (Math.PI * 2)) * 9) % 1) + 1) % 1;
        return Math.max(d - (4.8 + (n < 0.5 ? 1.8 : 0)), 1.6 - d);
      },
    });
    g.screw(fx - 11, cy - 2, 0.5);
    g.screw(fx - 11, cy + 3, 1.3);
    limb(g, f.elbow, f.wrist, 9, side);
    limb(g, f.foot, f.elbow, 10, side);
    for (const [[x, y], r, a] of [
      [f.foot, 6, q.s],
      [f.elbow, 6.5, q.s + q.e],
    ] as const) {
      g.plate({ x, y, r: r + 2, shape: discOf(r), base: 0.52 });
      g.plate({ x, y, r, shape: discOf(r - 2.8), base: 0.32, shadow: null });
      g.screw(x - 0.5, y - 0.5, a * RAD);
    }
    head(g, look, f.head);
  }
  if (up <= -2) flaps();
  drawBeam(g, look);
}

/** four tubes, one in the other, the thinnest at the end. They get darker away from the arm, so a long one stays in the background */
function mast(g: Pixels, x0: number, down: number): void {
  if (down <= 0) return;
  const long = Math.max(1, down) / 4;
  g.each(x0 - 7, 0, x0 + 7, down, (x, y) => {
    const n = Math.min(3, Math.floor(y / long));
    const up = (n + 1) * long - y;
    const collar = n < 3 && up < 4 && long > 9;
    const w = 5 - n + (collar ? 1 : 0);
    const u = x - x0 + 0.5;
    if (Math.abs(u) > w + 1) return;
    const far = clamp((down - y - 20) / 170);
    const at = u / w;
    if (Math.abs(u) > w || (collar && up >= 3)) g.put(x, y, LINE);
    else
      g.put(
        x,
        y,
        g.tone(STEEL, (collar ? 0.66 : 0.52) - at * 0.3 - Math.abs(at) * 0.08 - far * 0.24, x, y, 0.4),
      );
  });
}

function limb(g: Pixels, a: Vec, b: Vec, w: number, side: number): void {
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  g.plate({
    x: (a[0] + b[0]) / 2,
    y: (a[1] + b[1]) / 2,
    a: angle,
    r: len / 2 + 6,
    shape: boxOf(len + w, w, w / 2),
    base: 0.44,
    // a slot along its middle
    paint: (u, v, _, x, y) =>
      Math.abs(v) < w / 2 - 2.6 && Math.abs(u) < len / 2 - 6
        ? v < -w / 2 + 3.6
          ? shade(DARK, 0)
          : g.tone(DARK, 0.22, x, y)
        : null,
  });
  // the piston along it
  const [nx, ny] = [-Math.sin(angle) * side * w * 0.55, Math.cos(angle) * side * w * 0.55];
  const at = (k: number): Vec => [mix(a[0], b[0], k) + nx, mix(a[1], b[1], k) + ny];
  g.bar(at(0.16), at(0.86), 0.9, WHITE);
  g.bar(at(0.16), at(0.52), 1.7, STEEL);
}

const HOUSING: readonly Vec[] = [
  [-29, 9],
  [-26, 13],
  [-20, 14.5],
  [-14, 21],
  [-6, HEAD - 1.5],
  [-5, HEAD],
  [1, HEAD],
];

/** a round screen in the middle, the clock in the band around it: nothing of the clock crosses the eye */
function head(g: Pixels, look: RobotLook, [cx, cy]: Vec): void {
  const { joints: q, eye: e, t } = look;
  const size = q.z;
  const lean: Vec = [q.gx, q.gy];
  const from = GLASS + 2.4;
  const band = DIAL - 1 - from;
  // the minute: long and thin, up to the rim. The hour: short and broad
  const hands = [
    { to: onDial(look.hour, lean), end: from + band * 0.72, w0: 3.4, w1: 1.5 },
    { to: onDial(look.minute, lean), end: DIAL - 1.4, w0: 1.1, w1: 1.1 },
  ];
  const second = Math.floor(t) % 12;
  const flick = flicker(e, t);
  const screen = eyeScreen(g, look, flick);
  const roll = q.roll * RAD;

  g.lathe({
    x: cx,
    y: cy,
    lean,
    rings: HOUSING.map(([a, b]): Vec => [a * size, b * size]),
    side: (k, depth, a) => {
      const z = depth / size;
      if (z < -20) return Math.floor(z * 0.8) % 2 ? k * 0.45 : k;
      if (z < -14) return k * 0.9;
      return z < -6 && Math.abs(((a * 6) / Math.PI) % 1) < 0.2 ? k * 0.5 : k;
    },
    face: (fu, fv, x, y) => {
      const [u, v] = [fu / size, fv / size];
      const d = Math.hypot(u, v);
      if (d > DIAL) return g.tone(STEEL, rim(u, v, d, DIAL, HEAD), x, y);
      if (d > DIAL - 0.9) return LINE;
      if (d < GLASS) return screen(u, v, d, x, y);
      if (d < GLASS + 1.5) return g.tone(STEEL, 0.3 - ((u * LIGHT[0] + v * LIGHT[1]) / d) * 0.28, x, y);
      let edge = false;
      for (const { to, end, w0, w1 } of hands) {
        const along = u * to[0] + v * to[1];
        const across = Math.abs(v * to[0] - u * to[1]);
        const k = (along - from) / (end - from);
        if (along < 0 || k > 1.2) continue;
        const wide = mix(w0, w1, clamp(k));
        if (k <= 1 && across < wide) return blend(UNLIT_HAND, shade(WHITE, 3), clamp(0.3 + e.lamp * 0.7));
        if (across < wide + 1.1) edge = true;
      }
      if (edge) return LINE;
      const part = (((Math.atan2(u, -v) - roll) / (Math.PI * 2)) * 12 + 36.5) % 12;
      const n = Math.floor(part);
      const off = Math.abs(part - n - 0.5) * d * 0.5236;
      const long = n % 3 === 0;
      // (twelve is a double line)
      if (d > DIAL - (long ? 4.6 : 3.2) && off < (n === 0 ? 1.9 : long ? 1 : 0.8) && !(n === 0 && off < 0.6))
        return g.tone(WHITE, (n === second ? 0.08 : long ? 0.6 : 0.42) * e.lamp + 0.04, x, y, 0);
      const near = Math.round(clamp(1 - (d - GLASS) / 6) ** 2 * e.glow * e.on * 2.7) / 6;
      const c = g.tone(DARK, 0.2 - (v / DIAL) * 0.05, x, y, 0.45);
      return [c[0] + 230 * near * 0.45, c[1] + 40 * near * 0.45, c[2] + 26 * near * 0.45];
    },
  });
  // four screws in the rim
  const cos = Math.sqrt(1 - Math.min(0.9, lean[0] ** 2 + lean[1] ** 2));
  const m = Math.hypot(...lean) || 1;
  const [nx, ny] = [lean[0] / m, lean[1] / m];
  for (const a of [0.8, 2.35, 3.95, 5.5]) {
    const [u, v] = [Math.cos(a) * 25.8 * size, Math.sin(a) * 25.8 * size];
    const k = (u * nx + v * ny) * (cos - 1);
    const x = Math.round(cx + lean[0] + u + nx * k - 0.5);
    const y = Math.round(cy + lean[1] + v + ny * k - 0.5);
    g.put(x, y, LINE);
    g.put(x - 1, y - 1, shade(STEEL, 7));
  }
  g.glow(cx, cy, 38 * size, EYE_LIGHT, e.glow * clamp(e.on) * flick * 0.2, 0.5);
}

/** the picture on its screen: a glowing ring and a pupil, with lids, an arc, a ^ */
function eyeScreen(g: Pixels, { joints: q, eye: e, t }: RobotLook, flick: number) {
  const s = eyeLines(e);
  const [tc, ts] = [Math.cos(q.roll * RAD), Math.sin(q.roll * RAD)];
  const sigma = mix(1.15, 1.75, e.soft) / GLASS;
  const lit = (n: number) => Math.exp(-((n / sigma) ** 2));
  const glow = (n: number) => Math.exp(-((n / (4.6 / GLASS)) ** 2));
  const slant = Math.hypot(PEAK.wide, PEAK.high);
  const lid = (qx: number, qy: number, at: number, line: number, shown: number) => {
    if (shown <= 0) return 9;
    const half = Math.sqrt(Math.max(0.0001, s.r * s.r - at * at)) * s.wide;
    return Math.hypot(qy - line, Math.max(0, Math.abs(qx) - half)) + (1 - shown) * 0.3;
  };
  const light = (u: number, v: number): number => {
    const nx = (u / GLASS + slip(e, v / GLASS, t) - s.x) * (1 + Math.abs(e.dx) * 0.22);
    const ny = (v / GLASS - s.y) * (1 + Math.abs(e.dy) * 0.22);
    const m = Math.hypot(nx, ny);
    const [qx, qy] = [nx * tc + ny * ts, ny * tc - nx * ts];
    const b = Math.atan2(qx, -qy);
    const r = s.r + ripple(e, b, t);
    const top = s.top + e.tilt * qx * s.topLit;
    let ring = m - r;
    if (s.peak > 0) {
      const roof = (((Math.abs(qx) - PEAK.wide) * PEAK.high) / PEAK.wide - qy) * (PEAK.wide / slant);
      ring = mix(ring, roof + s.r - r, s.peak);
    }
    ring = Math.abs(ring);
    if (Math.abs(b) > s.half)
      ring = Math.hypot(
        Math.abs(qx) - mix(Math.sin(s.half) * r, PEAK.wide, s.peak),
        qy + mix(Math.cos(s.half) * r, 0, s.peak),
      );
    let dot = Math.max(0, m - e.core) + e.smile * 2;
    if (qy < top || qy > s.low) ring = dot = 9;
    const lids = Math.min(lid(qx, qy, s.top, top, s.topLit), lid(qx, qy, s.low, s.low, s.lowLit));
    const hand = swept(e, b, t);
    const line = Math.max(lit(ring) * hand, lit(dot) * mix(1, 0.6, e.sweep), lit(lids));
    const haze = Math.max(glow(ring) * hand, glow(dot), glow(lids));
    return e.glow * flick * Math.min(1, e.on * 5) * (line * 0.8 + haze * 0.23);
  };
  return (u: number, v: number, d: number, x: number, y: number): Rgb => {
    let k = 0.1 + (e.on > 0.02 ? light(u, v) : 0);
    k *= 1 - (d / GLASS) ** 4 * 0.35;
    // the screen's lines
    if (y % 2) k *= 0.82;
    const c = g.tone(SCREEN, k, x, y, 0.3);
    const m = mirrored(u, v, GLASS) * 0.5;
    return m > 0 ? blend(c, MIRRORED, m) : c;
  };
}
