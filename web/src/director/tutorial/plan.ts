import {
  BONE,
  HEAD,
  SHOULDER,
  aimAt,
  around,
  clamp,
  forward,
  middle,
  mix,
  shared,
  solve,
  wristOf,
  type Box,
  type Pose,
  type Vec,
} from "$lib/robotArm";

/**
 * Where the tutorial's robot goes for a step (D116): it says its words at one place and then points
 * from another, beside the thing. Neither it nor its words may cover what the step is about. Pure:
 * tries many places, and takes the one that covers and moves least.
 */
export interface Stage {
  /** the screen, in the robot's pixels (as everything here) */
  readonly w: number;
  readonly h: number;
  /** what it points at; none: it only talks */
  readonly target: Box | null;
  /** never covered, not by its words either */
  readonly keep: readonly Box[];
  /** better not covered */
  readonly soft: readonly Box[];
  /** the mast better does not cross these */
  readonly clear: readonly Box[];
  /** the size of its words */
  readonly words: Vec;
  /** they are there already, and stay: only where it points from is sought, near this pose */
  readonly said?: { readonly box: Box; readonly pose: Pose } | null;
  /** (with `said`) points straight at the middle of it, not just at the nearest part */
  readonly straight?: boolean;
  /** how much larger its head is while it talks: it whispers close to you */
  readonly lean?: number;
}
export interface Plan {
  /** where it talks */
  readonly near: Pose;
  /** where it points from */
  readonly at: Pose;
  readonly words: Box;
  /** how much is wrong with it: from about 900 on something is covered */
  readonly cost: number;
  /** its words, which are there already, cover something: they had better move */
  readonly blocked?: boolean;
}

interface Taken {
  readonly head: Box;
  readonly arm: readonly Box[];
  readonly mast: Box;
}
interface Held {
  readonly pose: Pose;
  readonly taken: Taken;
  readonly cost: number;
}
interface Beside extends Held {
  /** the way from its head to the thing */
  readonly to: Vec;
}

const ALONG = [0, 0.25, 0.5, 0.75, 1] as const;
/** what a pose takes up on the screen */
const headOf = (hx: number, hy: number, z = 1): Box => around(hx, hy, HEAD * 0.93 * z);
const mastOf = (x: number, sy: number): Box => [x - 5, 0, 10, sy];
function armOf(pose: Pose): Box[] {
  const f = forward(solve(pose));
  const arm: Box[] = [];
  for (const [a, b] of [
    [f.foot, f.elbow],
    [f.elbow, f.wrist],
  ] as const)
    for (const k of ALONG) arm.push(around(mix(a[0], b[0], k), mix(a[1], b[1], k), 6));
  return arm;
}
const taken = (pose: Pose): Taken => ({
  head: headOf(pose.hx, pose.hy, pose.z),
  arm: armOf(pose),
  mast: mastOf(pose.x, pose.sy),
});

/** how far a box is from the edge of a head at (x, y) */
const gapTo = (b: Box, x: number, y: number) =>
  Math.hypot(Math.max(b[0] - x, 0, x - b[0] - b[2]), Math.max(b[1] - y, 0, y - b[1] - b[3])) - HEAD;

const FEET_X = [-80, -62, -44, -26, -8, 8, 26, 44, 62, 80] as const;
const FEET_Y = [-10, 4, 22, 44, 66] as const;
/** the air between its words and the screen's edges */
const EDGE = 5;

export function plan(stage: Stage): Plan {
  const { w, h, target, keep, soft, clear, words, said = null, straight = false, lean = 1 } = stage;
  const never = target ? [target, ...keep] : keep;

  // what is wrong with where each part of it is
  const headCovers = (head: Box): number => {
    let c = 0;
    for (const r of never) c += shared(head, r) * 30;
    for (const r of soft) c += shared(head, r) * 0.05;
    for (const r of clear) c += shared(head, r) * 0.012;
    const [x, y, size] = head;
    return (
      c +
      (Math.max(0, 3 - x) +
        Math.max(0, 9 - y) +
        Math.max(0, x + size + 3 - w) +
        Math.max(0, y + size + 3 - h)) *
        400
    );
  };
  const mastCovers = (mast: Box): number => {
    let c = 0;
    for (const r of never) c += shared(mast, r) * 12;
    for (const r of soft) c += shared(mast, r) * 0.05;
    for (const r of clear) c += shared(mast, r) * 0.12;
    return c;
  };
  const armCovers = (arm: readonly Box[]): number => {
    let c = 0;
    for (const p of arm) {
      for (const r of never) c += shared(p, r) * 12;
      c += Math.max(0, -p[0] - 8, p[0] + p[2] - w - 8) * 30;
    }
    return c;
  };
  const covers = (b: Taken): number => headCovers(b.head) + mastCovers(b.mast) + armCovers(b.arm);
  /** the ways the arm can hold the head there, best first */
  const holds = (head: Omit<Pose, "x" | "sy" | "bend">, many: number, reach: number): Held[] => {
    const best: Held[] = [];
    const [wx, wy] = wristOf(head);
    const box = headOf(head.hx, head.hy, head.z);
    const cost = headCovers(box);
    for (const ox of FEET_X)
      for (const oy of FEET_Y) {
        const [x, sy] = [clamp(wx + ox, 4, w - 4), Math.max(SHOULDER, wy - oy)];
        const far = Math.hypot(wx - x, wy - sy);
        if (far < 20 || far > BONE * 2 - 3) continue;
        // (thousands of these are tried: the arm, which takes longest, only where it can still win)
        const worst = () => (best.length < many ? Infinity : (best.at(-1)?.cost ?? Infinity));
        let least = cost + sy * 0.03 + Math.abs(far - reach) * 0.4;
        if (least >= worst()) continue;
        const mast = mastOf(x, sy);
        least += mastCovers(mast);
        for (const bend of [1, -1]) {
          if (least >= worst()) break;
          const pose = { ...head, x, sy, bend };
          const arm = armOf(pose);
          const held = { pose, taken: { head: box, arm, mast }, cost: least + armCovers(arm) };
          if (held.cost >= worst()) continue;
          const at = best.findIndex((other) => other.cost > held.cost);
          best.splice(at < 0 ? best.length : at, 0, held);
          best.length = Math.min(best.length, many);
        }
      }
    return best;
  };
  /** beside the thing, turned to it */
  const beside = (t: Box): Beside[] => {
    const all: Beside[] = [];
    const round = (airs: readonly number[]) => {
      for (const air of airs)
        for (let i = 0; i < 36; i++) {
          const a = (i / 36) * Math.PI * 2;
          const [cx, cy] = [t[0] + t[2] / 2, t[1] + t[3] / 2];
          // out of the thing, until there is a little air between them
          let [x, y] = [cx, cy];
          for (let k = 0; k < 900 && gapTo(t, x, y) < air; k += 2)
            [x, y] = [cx + Math.cos(a) * k, cy + Math.sin(a) * k];
          // (that far off the screen it is no use)
          if (x < 12 || y < 12 || x > w - 12 || y > h - 12) continue;
          const [ax, ay] = aimAt(t, x, y);
          const m = Math.hypot(ax - x, ay - y) || 1;
          const to: Vec = [(ax - x) / m, (ay - y) / m];
          const head = { hx: x, hy: y, gx: to[0] * 0.74, gy: to[1] * 0.74 };
          for (const held of holds(head, 4, 74))
            all.push({ ...held, to, cost: held.cost + (to[1] < -0.5 ? 25 : 0) + (air - 8) * 1.1 });
        }
    };
    round([8, 34, 62, 88]);
    // (further off if something has to stay clear there)
    if (Math.min(...all.map((o) => o.cost)) > 170) round([112, 140, 175, 215, 260, 310]);
    if (Math.min(...all.map((o) => o.cost)) > 700) round([370, 430, 500, 570]);
    return all.sort((a, b) => a.cost - b.cost);
  };
  /** it is not in front of its own words */
  const meets = (o: Held, box: Box): number => {
    let c = shared(o.taken.head, box, 4) * 30;
    for (const p of o.taken.arm) c += shared(p, box, 2) * 20;
    const mast = shared(o.taken.mast, box);
    return c + (mast > 0 ? 160 + mast * 0.1 : 0);
  };
  const moved = (a: Pose, b: Pose) =>
    Math.abs(a.x - b.x) * 0.5 + Math.abs(a.sy - b.sy) * 0.4 + (a.bend === b.bend ? 0 : 40);

  // -------- the words stay: only over to the next thing
  if (said) {
    const { box, pose } = said;
    if (!target) return { near: pose, at: pose, words: box, cost: 0 };
    const aside = (x: number, y: number) => {
      const [px, py] = aimAt(target, x, y);
      const [cx, cy] = middle(target);
      return straight ? Math.hypot(px - cx, py - cy) * 4 : 0;
    };
    // (it can also stay where it is, and only turn to it)
    const [ax, ay] = aimAt(target, pose.hx, pose.hy);
    const m = Math.hypot(ax - pose.hx, ay - pose.hy) || 1;
    const turned = { ...pose, gx: ((ax - pose.hx) / m) * 0.74, gy: ((ay - pose.hy) / m) * 0.74 };
    const stays = { pose: turned, taken: taken(turned), cost: 0 };
    let best = {
      cost:
        covers(stays.taken) +
        meets(stays, box) +
        Math.max(0, gapTo(target, pose.hx, pose.hy) - 8) * (straight ? 4 : 0.9) +
        aside(pose.hx, pose.hy),
      at: turned as Pose,
    };
    for (const o of beside(target)) {
      if (o.cost >= best.cost) break;
      const cost =
        o.cost +
        aside(o.pose.hx, o.pose.hy) +
        meets(o, box) +
        Math.max(0, gapTo(box, o.pose.hx, o.pose.hy)) * (straight ? 0.1 : 0.8) +
        Math.hypot(o.pose.hx - pose.hx, o.pose.hy - pose.hy) * 0.2 +
        (o.pose.bend === pose.bend ? 0 : 20);
      if (cost < best.cost) best = { cost, at: o.pose };
    }
    const blocked = never.some((r) => shared(box, r) > 60);
    return { near: best.at, at: best.at, words: box, cost: best.cost, blocked };
  }

  const places = (x: number, y: number): Box[] => {
    const [bw, bh] = words;
    const near = HEAD * lean + 13;
    const out: [number, number][] = [];
    for (const k of [0.15, 0.35, 0.5, 0.65, 0.85])
      out.push(
        [x + near, y - bh * k],
        [x - near - bw, y - bh * k],
        [x - bw * k, y + near],
        [x - bw * k, y - near - bh],
      );
    return out.map(([a, b]) => [clamp(a, EDGE, w - bw - EDGE), clamp(b, 9, h - bh - EDGE), bw, bh]);
  };
  const inTheWay = (box: Box): number => {
    let c = 0;
    for (const r of never) c += shared(box, r, 3) * 30;
    for (const r of soft) c += shared(box, r) * 0.03;
    return c;
  };

  let best: Plan = { cost: Infinity, near: aside(w), at: aside(w), words: [EDGE, 9, ...words] };
  /** it talks at `spot` and points from `at` (or only talks) */
  const attempt = (at: Beside | null, spot: Vec, extra: number) => {
    let nears: Held[] | null = null;
    for (const box of places(...spot)) {
      let c = extra + inTheWay(box);
      // (its words stay beside its head when it has stretched out, too)
      if (at) c += at.cost + meets(at, box) + Math.max(0, gapTo(box, at.pose.hx, at.pose.hy)) * 1.1;
      if (c >= best.cost) continue;
      const [gx, gy] = at ? [at.to[0] * 0.16, 0.1 + at.to[1] * 0.12] : [0, 0.12];
      nears ??= holds({ hx: spot[0], hy: spot[1], gx, gy, z: lean }, 6, 46);
      let [near, least]: [Held | null, number] = [null, Infinity];
      for (const n of nears) {
        const k = n.cost + meets(n, box) + (at ? moved(n.pose, at.pose) : 0);
        if (k < least) [near, least] = [n, k];
      }
      if (near && c + least < best.cost)
        best = { cost: c + least, near: near.pose, at: (at ?? near).pose, words: box };
    }
  };

  if (!target) {
    for (let y = 64; y < h - 34; y += 26)
      for (let x = 34; x < w - 30; x += 30)
        attempt(null, [x, y], Math.hypot(x - w / 2, (y - h * 0.45) * 1.2) * 0.4);
    return best;
  }
  const first = beside(target);
  const steps: readonly Vec[] =
    lean > 1
      ? [
          [40, 0],
          [58, 0],
          [74, 0],
          [40, 40],
          [40, -40],
          [16, 56],
          [16, -56],
        ]
      : [
          [30, 0],
          [42, 0],
          [26, 22],
          [26, -22],
        ];
  // (one way to hold it at each place, so that there are many places)
  const spots = first.filter(
    (o, i) => first.findIndex((p) => p.pose.hx === o.pose.hx && p.pose.hy === o.pose.hy) === i,
  );
  for (const at of spots.slice(0, 60)) {
    const [tx, ty] = at.to;
    for (const [back, by] of steps)
      attempt(at, [at.pose.hx - tx * back - ty * by, at.pose.hy - ty * back + tx * by], 0);
  }
  // no room for its words there: it says them further away, and stretches over to the thing
  // (all places are tried with the words alone, and only the best ones with the arm: that takes long)
  if (best.cost > 900) {
    const tries: { at: Beside; spot: Vec; extra: number; cost: number }[] = [];
    for (const at of spots.slice(0, 8))
      for (let y = 40; y < h - 30; y += 24)
        for (let x = 34; x < w - 30; x += 30) {
          const extra = 60 + Math.hypot(x - at.pose.hx, y - at.pose.hy) * 0.35;
          const head = around(x, y, HEAD);
          const least = Math.min(...places(x, y).map((box) => inTheWay(box) + shared(head, box) * 30));
          const under = never.reduce((c, r) => c + shared(head, r) * 30, 0);
          tries.push({ at, spot: [x, y], extra, cost: at.cost + extra + least + under });
        }
    tries.sort((a, b) => a.cost - b.cost);
    for (const { at, spot, extra, cost } of tries.slice(0, 80)) {
      if (cost >= best.cost) break;
      attempt(at, spot, extra);
    }
  }
  return best;
}

const aside = (w: number): Pose => ({ x: w / 2, sy: SHOULDER, hx: w / 2, hy: 74, gx: 0, gy: 0.16, bend: 1 });
