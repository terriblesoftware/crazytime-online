import { HEAD, RAD, clamp, forward, mix, type Vec } from "$lib/robotArm";
import {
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

/** The tutorial's robot for the minimal look, as flat shapes: the inside of an SVG, in its own pixels. */
interface Tones {
  readonly arm: string;
  readonly joint: string;
  readonly dot: string;
  readonly ring: string;
  readonly dial: string;
  readonly mark: string;
  readonly hand: string;
  readonly glass: string;
  readonly rail: string;
  readonly hole: string;
  readonly hose: string;
}
const TONES: Readonly<Record<"dark" | "light", Tones>> = {
  dark: {
    arm: "#5a4c97",
    joint: "#8375bd",
    dot: "#f5f2ff",
    ring: "#8375bd",
    dial: "#161130",
    mark: "#9184c9",
    hand: "#f5f2ff",
    glass: "#2c0c16",
    rail: "#4b3f80",
    hole: "#0b0818",
    hose: "#3b3167",
  },
  light: {
    arm: "#9a88dc",
    joint: "#6d57c4",
    dot: "#ffffff",
    ring: "#6d57c4",
    dial: "#ffffff",
    mark: "#a593e2",
    hand: "#1f1740",
    glass: "#3a0f1a",
    rail: "#b5a5ea",
    hole: "#8474c4",
    hose: "#c6b9ee",
  },
};
const EYE = "#ff4d48";
const EYE_BRIGHT = "#ff7a68";
const PUPIL = "#ffd9cc";

const n = (v: number) => v.toFixed(2);
const at = (p: Vec) => `${n(p[0])} ${n(p[1])}`;
const line = (d: string, colour: string, w: number, more = "") =>
  `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${n(w)}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
const disc = (p: Vec, r: number, colour: string, more = "") =>
  `<circle cx="${n(p[0])}" cy="${n(p[1])}" r="${n(r)}" fill="${colour}" ${more}/>`;
const bar = (x: number, y: number, w: number, h: number, colour: string, r = 0) =>
  `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(Math.max(0, h))}" rx="${n(r)}" fill="${colour}"/>`;

export function robotFlat(look: RobotLook, theme: "dark" | "light", wide: number): string {
  const c = TONES[theme];
  const { joints: q } = look;
  const f = forward(q);
  const side = Math.sin(q.e * RAD) < 0 ? 1 : -1;
  let o = q.rail > 0 ? bar(-2, q.rail - 10, wide + 4, 5, c.rail) : "";

  // the hatch, and its flaps: in front of what comes through, behind what hangs there
  const [hx, hy] = [look.hatchX, q.frame - 11];
  let flaps = "";
  if (q.frame > 0) {
    o += bar(hx - 44, hy - 6, 88, 15, c.rail, 4) + bar(hx - 36, hy - 6, 72, 15, c.hole);
    for (const s of [-1, 1]) {
      const a = (s < 0 ? q.hatch : 180 - q.hatch) * RAD;
      const hinge: Vec = [hx + s * 36, hy + 9];
      const end: Vec = [hinge[0] + Math.cos(a) * 34, hinge[1] + Math.sin(a) * 34];
      flaps += line(`M${at(hinge)}L${at(end)}`, c.joint, 4.5);
    }
  }
  if (q.up > -2) o += flaps;

  const [fx, fy] = f.foot;
  const hose = hang([fx - 5 * side, fy], [f.wrist[0] - 4 * side, f.wrist[1]], 98, -side, look.drag);
  o += line(`M${hose.map(at).join("L")}`, c.hose, 3);
  // the mast: four tubes, one in the other
  if (fy > 0)
    [8, 6.4, 4.8, 3.4].forEach((w, i) => {
      const [a, b] = [(fy * i) / 4, (fy * (i + 1)) / 4];
      o += bar(fx - w / 2, a - 1, w, b - a + 1, i === 3 ? c.arm : c.rail);
      if (i < 3 && fy > 50) o += bar(fx - w / 2 - 1, b - 3, w + 2, 3, c.arm, 1);
    });
  o += bar(fx - 14, 3 + q.up, 28, 12, c.joint, 4);
  o += line(`M${at(f.foot)}L${at(f.elbow)}L${at(f.wrist)}`, c.arm, 9);
  for (const p of [f.foot, f.elbow]) o += disc(p, 6, c.joint) + disc(p, 2.2, c.dot);
  o += head(look, c, f.wrist, f.head);
  return q.up <= -2 ? o + flaps : o;
}

/** a drum behind, the dial in front, both squeezed along their lean */
function head(look: RobotLook, c: Tones, wrist: Vec, [x, y]: Vec): string {
  const { joints: q, eye: e } = look;
  const lean: Vec = [q.gx, q.gy];
  const tilt = Math.hypot(...lean);
  const cos = Math.sqrt(1 - Math.min(0.9, tilt * tilt));
  const a = Math.atan2(lean[1], lean[0]) / RAD;
  const there = (p: Vec) =>
    `transform="translate(${at(p)}) rotate(${n(a)}) scale(${n(cos)} 1) rotate(${n(-a)}) scale(${n(q.z)})"`;
  const behind: Vec = [x - lean[0] * 9, y - lean[1] * 9];
  let d = disc([0, 0], HEAD, c.ring) + disc([0, 0], HEAD - 2.6, c.dial);
  for (let i = 0; i < 12; i++) {
    const m = (i * 30 + q.roll) * RAD;
    d += disc(
      [Math.sin(m) * (HEAD - 5), -Math.cos(m) * (HEAD - 5)],
      i === 0 ? 2 : i % 3 ? 0.8 : 1.4,
      c.mark,
      `opacity="${n(0.3 + 0.7 * e.lamp)}"`,
    );
  }
  const from = GLASS + 2.6;
  const band = HEAD - 2.6 - from;
  for (const [deg, start, end, w] of [
    [look.minute, from, HEAD - 4.4, 2.3],
    [look.hour, from + 1, from + band * 0.5, 5.4],
  ] as const) {
    const v = onDial(deg, lean);
    d += line(`M${at([v[0] * start, v[1] * start])}L${at([v[0] * end, v[1] * end])}`, c.hand, w);
  }
  d += disc([0, 0], GLASS + 0.9, c.ring) + disc([0, 0], GLASS, c.glass) + eye(look);
  // the light on its glass
  const [g1, g2, g3] = [GLASS * 0.72, GLASS * 0.3, GLASS * 0.78];
  d += line(`M${at([-g1, -g2])}A${n(g3)} ${n(g3)} 0 0 1 ${at([-g2, -g1])}`, "#fff", 1.6, `opacity=".22"`);
  return (
    line(`M${at(wrist)}L${at(behind)}`, c.arm, 26) +
    `<g ${there(behind)}>${disc([0, 0], HEAD - 1, c.arm)}</g><g ${there([x, y])}>${d}</g>`
  );
}

/** the same eye as in pixels, as lines */
function eye({ joints: q, eye: e, t }: RobotLook): string {
  if (e.on < 0.02) return "";
  const s = eyeLines(e);
  const [tc, ts] = [Math.cos(q.roll * RAD), Math.sin(q.roll * RAD)];
  const on = ([x, y]: Vec) =>
    at([(x * tc - y * ts + s.x + slip(e, y, t)) * GLASS, (x * ts + y * tc + s.y) * GLASS]);
  const w = mix(2.5, 2, e.soft);
  const stroke = (d: string, k: number) =>
    line(d, EYE, w * 2.7, `opacity="${n(k * 0.2)}"`) +
    line(d, e.soft > 0.5 ? EYE : EYE_BRIGHT, w, `opacity="${n(k)}"`);
  const lit = clamp(e.glow * 1.1) * flicker(e, t) * Math.min(1, e.on * 5);

  // the ring, as far as the lids leave it
  const runs: { p: Vec; b: number }[][] = [[]];
  const N = 44;
  for (let i = 0; i <= N; i++) {
    const k = (2 * i) / N - 1;
    const b = s.half * k;
    const r = s.r + ripple(e, b, t);
    const p: Vec = [
      mix(Math.sin(b) * r, k * PEAK.wide, s.peak),
      mix(-Math.cos(b) * r, (Math.abs(k) - 1) * PEAK.high + s.r - r, s.peak),
    ];
    if (p[1] < s.top + e.tilt * p[0] * s.topLit || p[1] > s.low) runs.push([]);
    else runs.at(-1)?.push({ p, b });
  }
  let o = "";
  for (const run of runs) {
    if (run.length < 2) continue;
    if (e.sweep > 0.03)
      run.forEach(({ p, b }, i) => {
        const was = run[i - 1];
        if (was) o += line(`M${on(was.p)}L${on(p)}`, EYE, w, `opacity="${n(clamp(lit * swept(e, b, t)))}"`);
      });
    else o += stroke(`M${run.map(({ p }) => on(p)).join("L")}`, lit);
  }
  for (const [y, k, tilt] of [
    [s.top, s.topLit, e.tilt * s.topLit],
    [s.low, s.lowLit, 0],
  ] as const) {
    if (k <= 0.1) continue;
    const x = Math.sqrt(Math.max(0.0001, s.r * s.r - y * y)) * s.wide;
    o += stroke(`M${on([-x, y - tilt * x])}L${on([x, y + tilt * x])}`, lit * k);
  }
  const high = Math.min(e.core, Math.max(0, -s.top), Math.max(0, s.low));
  const core = lit * (1 - e.smile) * mix(1, 0.6, e.sweep);
  if (core > 0.03 && high > 0.01) {
    const where = `cx="${n((s.x + slip(e, 0, t)) * GLASS)}" cy="${n(s.y * GLASS)}"`;
    const pupil = (k: number, colour: string, opacity: number) =>
      `<ellipse ${where} rx="${n(e.core * k * GLASS)}" ry="${n(high * k * GLASS)}" fill="${colour}" opacity="${n(opacity)}"/>`;
    o += pupil(1.9, EYE, core * 0.3) + pupil(1, PUPIL, core);
  }
  return o;
}
