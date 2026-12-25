import { HEAD, RAD, clamp, mix, type Joints, type Vec } from "$lib/robotArm";
import { noise } from "$theme/art/pixels";

/**
 * The tutorial's robot (D116): what it looks like at one moment, and its eye, which is a small round
 * screen with the clock in the band around it. Drawn twice: robotPixels (classic), robotFlat (minimal).
 */
export interface RobotLook {
  readonly joints: Readonly<Joints>;
  readonly eye: Readonly<Eye>;
  /** where its clock's hands point, in degrees */
  readonly hour: number;
  readonly minute: number;
  /** seconds, for whatever moves by itself */
  readonly t: number;
  /** where the hatch in the ceiling is */
  readonly hatchX: number;
  /** the hoses come after the head */
  readonly drag: Vec;
  /** a saucer's light on it, 0..1 (only in the classic look: the minimal one has no saucer) */
  readonly beam: number;
}

/** the eye's screen, in the head's pixels, and the clock's rim around it */
export const GLASS = 15;
export const DIAL = HEAD - 2.4;

interface EyeShape {
  /** the ring's and the pupil's radius, in parts of the screen's */
  r: number;
  core: number;
  glow: number;
  /** drawn softer */
  soft: number;
  /** the lids, 1 = shut, and how they slant (cross) */
  top: number;
  low: number;
  tilt: number;
  /** only the ring's upper arc is left */
  smile: number;
  /** and that gets a point: ^ */
  peak: number;
  /** the ring becomes a running hand */
  sweep: number;
}
export interface Eye extends EyeShape {
  /** where it looks */
  dx: number;
  dy: number;
  /** the ring moves with its words */
  wave: number;
  /** its picture is on; jumps */
  on: number;
  glitch: number;
  /** the clock's lights */
  lamp: number;
  /** blinking */
  lids: number;
}
export type Mood = keyof typeof MOODS;
const REST: EyeShape = {
  r: 0.5,
  core: 0.17,
  glow: 0.82,
  soft: 0,
  top: 0,
  low: 0,
  tilt: 0,
  smile: 0,
  peak: 0,
  sweep: 0,
};
export const MOODS = {
  rest: REST,
  focus: { ...REST, r: 0.4, core: 0.19, glow: 0.95 },
  whisper: { ...REST, r: 0.32, core: 0.12, glow: 0.62, soft: 1 },
  wide: { ...REST, r: 0.72, core: 0.22, glow: 1 },
  keen: { ...REST, r: 0.56, core: 0.23, glow: 1, low: 0.42 },
  narrow: { ...REST, r: 0.58, core: 0.2, top: 0.62, low: 0.62, glow: 0.9 },
  cross: { ...REST, r: 0.55, core: 0.18, top: 0.74, tilt: 0.38, glow: 0.92 },
  flat: { ...REST, r: 0.54, core: 0.18, top: 0.88, glow: 0.72 },
  /** something went really well: one ^. Kept for a few moments; `keen` is its everyday contentment */
  joy: { ...REST, r: 0.58, smile: 1, peak: 1, glow: 1 },
  think: { ...REST, r: 0.56, core: 0.1, sweep: 1, glow: 0.85 },
  shut: { ...REST, top: 1, low: 1, glow: 0.9 },
} as const satisfies Record<string, EyeShape>;

/** the ^: from its feet up to its point, in parts of the screen's radius */
export const PEAK = { wide: 0.5, high: 0.54 } as const;

/** the eye as it is drawn, in parts of the screen's radius */
export function eyeLines(e: Eye) {
  const open = clamp((e.on - 0.4) / 0.6);
  const top = Math.max(e.top, e.lids, 1 - open);
  const low = Math.max(e.low, e.lids, 1 - open);
  const r = e.r * mix(1, 1.08, e.smile);
  const shift = 0.42 * (1 - Math.max(0, e.r - 0.5) * 1.4);
  return {
    x: e.dx * shift,
    y: e.dy * shift + e.smile * 0.2,
    r,
    /** how wide its picture is (it opens from the middle) */
    wide: clamp(e.on * 2.5),
    top: -r * 1.3 * (1 - top),
    low: r * 1.3 * (1 - low),
    /** how much of the lids' edges shows */
    topLit: clamp((top - 0.22) * 6),
    lowLit: clamp((low - 0.22) * 6),
    /** the ring goes this far round from the top, to both sides */
    half: mix(Math.PI, mix(1.2, Math.PI / 2, e.peak), e.smile),
    peak: e.peak * clamp((e.smile - 0.6) / 0.4),
  };
}
export const ripple = (e: Eye, a: number, t: number): number =>
  e.wave *
  (Math.sin(a * 4 + t * 17) * 0.06 + Math.sin(a * 7 - t * 29) * 0.055 + Math.sin(a * 11 + t * 41) * 0.035);
const TURN = Math.PI * 2;
/** how much of the ring is lit at an angle (clockwise from the top) while the hand runs */
export const swept = (e: Eye, b: number, t: number): number =>
  mix(1, 0.14 + Math.exp(-((((t * 3.6 - b) % TURN) + TURN) % TURN)) * 0.85, e.sweep);
/** a slice of the picture slips to the side */
export const slip = (e: Eye, y: number, t: number): number => {
  if (e.glitch <= 0) return 0;
  const n = noise(Math.floor((y + 9) * 3.2), Math.floor(t * 20));
  return n > 0.4 ? (n - 0.7) * e.glitch * 1.5 : 0;
};
export const flicker = (e: Eye, t: number): number =>
  e.glitch > 0.05 && noise(9, Math.floor(t * 26)) < e.glitch * 0.45 ? 0.35 : 1;

/** the way on the dial that looks like this one on the screen, when the dial leans by `g` */
export function onDial(degrees: number, g: Vec): Vec {
  const tilt = Math.hypot(...g);
  const a = degrees * RAD;
  const d: Vec = [Math.sin(a), -Math.cos(a)];
  if (tilt < 0.001) return d;
  const cos = Math.sqrt(1 - Math.min(0.92, tilt * tilt));
  const n: Vec = [g[0] / tilt, g[1] / tilt];
  const along = d[0] * n[0] + d[1] * n[1];
  const k = along / cos - along;
  const v: Vec = [d[0] + n[0] * k, d[1] + n[1] * k];
  const m = Math.hypot(...v);
  return [v[0] / m, v[1] / m];
}

/** a hose keeps its length: how far it hangs to the side follows from how far apart its ends are */
export function hang(a: Vec, b: Vec, length: number, side: number, lag: Vec): Vec[] {
  const curve = (sag: number): Vec[] => {
    const cx = (a[0] + b[0]) / 2 + side * sag + lag[0];
    const cy = (a[1] + b[1]) / 2 + sag * 0.35 + lag[1];
    return Array.from({ length: 17 }, (_, i): Vec => {
      const t = i / 16;
      const [p, q, r] = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
      return [p * a[0] + q * cx + r * b[0], p * a[1] + q * cy + r * b[1]];
    });
  };
  const long = (points: readonly Vec[]) =>
    points.reduce((n, q, i) => {
      const p = points[i - 1];
      return p ? n + Math.hypot(q[0] - p[0], q[1] - p[1]) : 0;
    }, 0);
  let [lo, hi] = [0, 160];
  for (let i = 0; i < 12; i++) {
    const m = (lo + hi) / 2;
    if (long(curve(m)) < length) lo = m;
    else hi = m;
  }
  return curve(lo);
}
