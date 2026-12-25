/**
 * The tutorial robot's body as numbers (D116): an arm of two equal bones that hangs from a rail on the
 * ceiling and holds a round head. Lengths are in the robot's own pixels; a view shows them some
 * times as big. Pure: planned in $director/tutorial/plan, moved in ui/tutorial/rig, drawn in
 * theme/art/robotPixels and robotFlat.
 */
export type Vec = readonly [x: number, y: number];
export type Box = readonly [x: number, y: number, w: number, h: number];

/** the head's radius */
export const HEAD = 27;
export const BONE = 46;
const NECK = 22;
/** how far the arm's foot hangs under the ceiling when it is pulled up */
export const SHOULDER = 18;
export const RAD = Math.PI / 180;

/** where the head is and how the arm holds it there */
export interface Pose {
  /** the carriage on the rail, and how far down the mast comes */
  readonly x: number;
  readonly sy: number;
  /** the head's middle, and its lean to the right and down (the sine of the angle) */
  readonly hx: number;
  readonly hy: number;
  readonly gx: number;
  readonly gy: number;
  /** the side the elbow is on */
  readonly bend: number;
  /** its size (nearer to you), and its turn to the side in degrees */
  readonly z?: number;
  readonly roll?: number;
}

/** the arm's joints: what a pose comes to */
export interface Joints {
  x: number;
  sy: number;
  /** shoulder and elbow, in degrees */
  s: number;
  e: number;
  gx: number;
  gy: number;
  z: number;
  roll: number;
  /** pulled up into the ceiling by this much (negative) */
  up: number;
  /** out of the ceiling: the rail, the hatch's frame; and how far its flaps are open, in degrees */
  rail: number;
  frame: number;
  hatch: number;
}
export type ArmJoints = Omit<Joints, "up" | "rail" | "frame" | "hatch">;

export const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

/** where the head's lean and middle put the wrist */
export const wristOf = (h: Pick<Pose, "hx" | "hy" | "gx" | "gy">): Vec => [
  h.hx - NECK * h.gx,
  h.hy - NECK * h.gy - 3,
];

/** the joint angles that bring the head there: two bones, solved exactly */
export function solve(pose: Pose): ArmJoints {
  const [wx, wy] = wristOf(pose);
  const [dx, dy] = [wx - pose.x, wy - pose.sy];
  const far = clamp(Math.hypot(dx, dy), 12, BONE * 2 - 0.5);
  const e = Math.acos(clamp((far * far) / (2 * BONE * BONE) - 1, -1, 1)) * pose.bend;
  let s = Math.atan2(dy, dx) - e / 2;
  // (never the long way round: straight down is the middle of its range)
  while (s - Math.PI / 2 > Math.PI) s -= 2 * Math.PI;
  while (s - Math.PI / 2 < -Math.PI) s += 2 * Math.PI;
  return {
    x: pose.x,
    sy: pose.sy,
    s: s / RAD,
    e: e / RAD,
    gx: pose.gx,
    gy: pose.gy,
    z: pose.z ?? 1,
    roll: pose.roll ?? 0,
  };
}

export interface Body {
  readonly foot: Vec;
  readonly elbow: Vec;
  readonly wrist: Vec;
  readonly head: Vec;
}
export function forward(q: ArmJoints & { up?: number }): Body {
  const foot: Vec = [q.x, q.sy + (q.up ?? 0)];
  const a = q.s * RAD;
  const b = a + q.e * RAD;
  const elbow: Vec = [foot[0] + Math.cos(a) * BONE, foot[1] + Math.sin(a) * BONE];
  const wrist: Vec = [elbow[0] + Math.cos(b) * BONE, elbow[1] + Math.sin(b) * BONE];
  return { foot, elbow, wrist, head: [wrist[0] + NECK * q.gx, wrist[1] + NECK * q.gy + 3] };
}

/** folded up under the ceiling, looking at you */
export const restPose = (x: number, side = 1): Pose => ({
  x,
  sy: SHOULDER,
  hx: x - 3 * side,
  hy: SHOULDER + 56,
  gx: 0.12 * side,
  gy: 0.16,
  bend: -side,
});

export const middle = (r: Box): Vec => [r[0] + r[2] / 2, r[1] + r[3] / 2];
/** the point of a thing the head turns to: the nearest one well inside it */
export function aimAt(t: Box, x: number, y: number): Vec {
  const [mx, my] = [Math.min(t[2] / 2, 14), Math.min(t[3] / 2, 14)];
  return [clamp(x, t[0] + mx, t[0] + t[2] - mx), clamp(y, t[1] + my, t[1] + t[3] - my)];
}
/** the area two boxes share; `pad` counts a near miss */
export const shared = (a: Box, b: Box, pad = 0): number =>
  Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]) + pad) *
  Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]) + pad);
export const around = (x: number, y: number, r: number): Box => [x - r, y - r, r * 2, r * 2];
