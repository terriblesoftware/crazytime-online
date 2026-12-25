/*
 * D: the station clock on the round screen's arm. Three parts that know nothing of each other:
 *   PLAN   where the head, the arm and the bubble go for a step (pure)
 *   RIG    the joints, and the moves between poses
 *   DRAW   the same joints as pixels or flat
 * Lengths are in the character's own pixels ("art px"); a view shows them `u` times as big.
 */
const RAD = Math.PI / 180;
const R = 27, BONE = 46, NECK = 22, SHOULDER = 18;
const lerp = (a, b, k) => a + (b - a) * k;

// ---------------------------------------------------------------- the arm: two bones, solved exactly
/** the head's middle and lean -> where the arm holds it */
const wristOf = (h) => [h.hx - NECK * h.gx, h.hy - NECK * h.gy - 3];
/** joint angles that bring the wrist there; `bend` is the side the elbow is on */
function solve(pose) {
  const [wx, wy] = wristOf(pose), [dx, dy] = [wx - pose.x, wy - pose.sy];
  const far = clamp(Math.hypot(dx, dy), 12, BONE * 2 - 0.5);
  const e = Math.acos(clamp((far * far) / (2 * BONE * BONE) - 1, -1, 1)) * pose.bend;
  let s = Math.atan2(dy, dx) - e / 2;
  // (never the long way round: straight down is the middle of its range)
  while (s - Math.PI / 2 > Math.PI) s -= 2 * Math.PI;
  while (s - Math.PI / 2 < -Math.PI) s += 2 * Math.PI;
  return { x: pose.x, sy: pose.sy, s: s / RAD, e: e / RAD, gx: pose.gx, gy: pose.gy, z: pose.z ?? 1 };
}
function forward(q) {
  const foot = [q.x, q.sy + q.up], a = q.s * RAD, b = a + q.e * RAD;
  const elbow = [foot[0] + Math.cos(a) * BONE, foot[1] + Math.sin(a) * BONE];
  const wrist = [elbow[0] + Math.cos(b) * BONE, elbow[1] + Math.sin(b) * BONE];
  return { foot, elbow, wrist, head: [wrist[0] + NECK * q.gx, wrist[1] + NECK * q.gy + 3] };
}
/** folded up under the ceiling, looking at you */
const REST = (x, side = 1) => ({ x, sy: SHOULDER, hx: x - 3 * side, hy: SHOULDER + 56, gx: 0.12 * side, gy: 0.16, bend: -side });
/** the arm hanging straight down, the eye off */
const LIMP = (x) => ({ x, sy: SHOULDER, s: 90, e: 0, gx: 0, gy: 0.55, z: 1 });

// ---------------------------------------------------------------- PLAN
const area = (a, b, pad = 0) => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]) + pad) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]) + pad);
const around = (x, y, r) => [x - r, y - r, r * 2, r * 2];
/** the point of a thing the head turns to: the nearest one well inside it */
const aimAt = (t, x, y) => { const [mx, my] = [Math.min(t[2] / 2, 14), Math.min(t[3] / 2, 14)]; return [clamp(x, t[0] + mx, t[0] + t[2] - mx), clamp(y, t[1] + my, t[1] + t[3] - my)]; };
/** what a pose takes up on the screen, as boxes: the head, the arm, the mast */
function body(pose) {
  const f = forward({ ...solve(pose), up: 0 }), parts = [];
  for (const [a, b] of [[f.foot, f.elbow], [f.elbow, f.wrist]]) for (let i = 0; i <= 4; i++) parts.push(around(lerp(a[0], b[0], i / 4), lerp(a[1], b[1], i / 4), 6));
  return { head: around(pose.hx, pose.hy, R * 0.93), arm: parts, mast: [pose.x - 5, 0, 10, pose.sy] };
}
/**
 * The best places for one step: `near`, where it talks, `at`, where it points at each target from,
 * and the bubble, which stays where it is for the whole step.
 * keep: never covered. soft: rather not. through: the mast may pass behind the bubble (phones)
 */
function plan({ w, h, targets, keep = [], keepLater = null, soft = [], bubble, through = false }) {
  const first0 = [targets[0], ...keep], later = keepLater ? [...targets.slice(1), ...keepLater] : [...targets, ...keep], never = [...first0, ...later];
  const bodyCost = (b, never) => {
    let c = 0;
    for (const r of never) {
      c += area(b.head, r) * 30 + area(b.mast, r) * 12;
      for (const p of b.arm) c += area(p, r) * 12;
    }
    for (const r of soft) c += area(b.head, r) * 0.05 + area(b.mast, r) * 0.05;
    const [x, y] = [b.head[0], b.head[1]], size = b.head[2];
    c += (Math.max(0, 3 - x) + Math.max(0, 9 - y) + Math.max(0, x + size + 3 - w) + Math.max(0, y + size + 3 - h)) * 400;
    for (const p of b.arm) c += Math.max(0, -p[0] - 8, p[0] + p[2] - w - 8) * 30;
    return c;
  };
  /** the ways the arm can hold the head there, best first */
  const holds = (head, many, never, reach) => {
    const all = [], [wx, wy] = wristOf(head);
    for (const ox of [-80, -62, -44, -26, -8, 8, 26, 44, 62, 80]) for (const oy of [-10, 4, 22, 44, 66]) {
      const [x, sy] = [clamp(wx + ox, 4, w - 4), Math.max(SHOULDER, wy - oy)], far = Math.hypot(wx - x, wy - sy);
      if (far < 20 || far > BONE * 2 - 3) continue;
      for (const bend of [1, -1]) {
        const pose = { ...head, x, sy, bend }, b = body(pose);
        all.push({ pose, b, cost: bodyCost(b, never) + sy * 0.03 + Math.abs(far - reach) * 0.4 });
      }
    }
    return all.sort((a, b) => a.cost - b.cost).slice(0, many);
  };
  /** beside a target, turned to it */
  const beside = (t, never) => {
    const all = [];
    // (right beside it; further off if something has to stay clear there)
    for (const air of [8, 34, 62, 88, 112]) for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2, [cx, cy] = [t[0] + t[2] / 2, t[1] + t[3] / 2], dir = [Math.cos(a), Math.sin(a)];
      let k = 0; // out of the target until there is a little air between them
      let p = [cx, cy];
      const gap = () => Math.hypot(Math.max(t[0] - p[0], 0, p[0] - t[0] - t[2]), Math.max(t[1] - p[1], 0, p[1] - t[1] - t[3]));
      while (gap() < R + air && k < 600) { k += 2; p = [cx + dir[0] * k, cy + dir[1] * k]; }
      const [ax, ay] = aimAt(t, ...p), m = Math.hypot(ax - p[0], ay - p[1]) || 1, g = [(ax - p[0]) / m, (ay - p[1]) / m];
      const head = { hx: p[0], hy: p[1], gx: g[0] * 0.55, gy: g[1] * 0.55 };
      for (const o of holds(head, 4, never, 78)) all.push({ ...o, g, cost: o.cost + (g[1] < -0.5 ? 25 : 0) + (air - 8) * 1.2 });
    }
    return all.sort((a, b) => a.cost - b.cost);
  };
  const meets = (o, bub) => {
    let c = area(o.b.head, bub, 4) * 30;
    for (const p of o.b.arm) c += area(p, bub, 2) * 20;
    return c + (area(o.b.mast, bub) ? (through ? 4 : 160 + area(o.b.mast, bub) * 0.1) : 0);
  };
  const bubbles = ([x, y]) => {
    const [bw, bh] = bubble, near = R + 13, out = [];
    for (const k of [0.15, 0.35, 0.5, 0.65, 0.85]) {
      out.push([x + near, y - bh * k], [x - near - bw, y - bh * k], [x - bw * k, y + near], [x - bw * k, y - near - bh]);
    }
    return out.map(([a, b]) => [clamp(a, 5, w - bw - 5), clamp(b, 9, h - bh - 5), bw, bh]);
  };
  const others = targets.slice(1).map((t) => beside(t, later).slice(0, 40));
  let best = { cost: 1e12 };
  const tryFrom = (at, spot, extra) => {
    const nears = holds({ ...spot, gx: at.g[0] * 0.16, gy: 0.1 + at.g[1] * 0.12 }, 6, first0, 46);
    for (const bub of bubbles([spot.hx, spot.hy])) {
      // (its words stay beside its head when it has stretched out, too)
      let c = at.cost + extra + meets(at, bub) + Math.max(0, Math.hypot(Math.max(bub[0] - at.pose.hx, 0, at.pose.hx - bub[0] - bub[2]), Math.max(bub[1] - at.pose.hy, 0, at.pose.hy - bub[1] - bub[3])) - R - 13) * 1.1;
      for (const r of never) c += area(bub, r, 3) * 30;
      for (const r of soft) c += area(bub, r) * 0.03;
      if (c >= best.cost) continue;
      let near = null, least = 1e12;
      for (const n of nears) {
        const k = n.cost + meets(n, bub) + Math.abs(n.pose.x - at.pose.x) * 0.5 + Math.abs(n.pose.sy - at.pose.sy) * 0.4 + (n.pose.bend === at.pose.bend ? 0 : 40);
        if (k < least) [near, least] = [n, k];
      }
      c += least;
      if (!near || c >= best.cost) continue;
      const more = [];
      for (const list of others) {
        let k = 1e12, pick = null;
        for (const o of list) { const v = o.cost + meets(o, bub) + (o.pose.bend === at.pose.bend ? 0 : 20) + Math.hypot(o.pose.hx - at.pose.hx, o.pose.hy - at.pose.hy) * 0.1; if (v < k) [k, pick] = [v, o]; }
        c += k; more.push(pick);
      }
      if (c < best.cost) best = { cost: c, near: near.pose, at: [at, ...more].map((o) => o.pose), bubble: bub };
    }
  };
  const first = beside(targets[0], first0);
  for (const at of first.slice(0, 60)) for (const [back, by] of [[30, 0], [42, 0], [26, 22], [26, -22]]) tryFrom(at, { hx: at.pose.hx - at.g[0] * back - at.g[1] * by, hy: at.pose.hy - at.g[1] * back + at.g[0] * by }, 0);
  // no room for its words there: it says them further away, and stretches over to the thing
  if (best.cost > 900) for (const at of first.slice(0, 5)) for (let y = 40; y < h - 30; y += 24) for (let x = 34; x < w - 30; x += 30)
    tryFrom(at, { hx: x, hy: y }, 60 + Math.hypot(x - at.pose.hx, y - at.pose.hy) * 0.35);
  return best;
}

// ---------------------------------------------------------------- RIG
/** the most a joint does in a second */
const SPEED = { x: 640, sy: 640, s: 330, e: 430, gx: 3.4, gy: 3.4, z: 2, up: 330, rail: 70, frame: 75, hatch: 520 };
const EYE = { px: 7, py: 7, glow: 5, size: 3.5, lamp: 6 };
const HAND = 560;

class Rig {
  constructor({ w, h, idea = "peek", still = false }) {
    Object.assign(this, { w, h, idea, still, t: 0, todo: [], now: null, home: w / 2, hatchX: w / 2, aim: null, hands: "time", loud: 0, spin: 0, mood: "idle", calm: 3 });
    this.q = { ...solve(REST(this.home)), up: -170, rail: 0, frame: 0, hatch: 0 };
    this.eye = { px: 0, py: 0, glow: 0, size: 1, lamp: 0 };
    this.want = { px: 0, py: 0.1, glow: 0, size: 1, lamp: 0 };
    this.hour = this.minute = 0;
    this.pose = REST(this.home); this.here = false; this.puff = 9;
  }
  // -------- things to do, one after the other
  add(...jobs) { this.todo.push(...jobs.flat(9)); return this; }
  stop() { this.todo = []; this.now = null; return this; }
  /** all joints start and stop together, each at an even speed: the slowest one sets the time */
  go(to, { pace = 1, least = 0.09 } = {}) {
    return { start: (r) => {
      const goal = typeof to === "function" ? to(r) : to, from = { ...r.q };
      let time = least;
      for (const k in goal) time = Math.max(time, Math.abs(goal[k] - from[k]) / (SPEED[k] * pace));
      return (t) => { const k = Math.min(1, t / time); for (const n in goal) r.q[n] = lerp(from[n], goal[n], k); return k >= 1; };
    } };
  }
  to(pose, how) { return [this.do((r) => { r.pose = typeof pose === "function" ? pose(r) : pose; }), this.go((r) => solve(r.pose), how)]; }
  /** a little away from the pose it has, which it goes back to */
  off(change, how) { return this.go((r) => solve({ ...r.pose, ...change(r.pose) }), how); }
  back(how) { return this.go((r) => solve(r.pose), how); }
  wait(time) { return { start: () => (t) => t >= time }; }
  do(f) { return { start: (r) => { f(r); return () => true; } }; }
  look(px, py) { return this.do((r) => Object.assign(r.want, { px, py })); }

  step(dt) {
    this.t += dt; this.puff += dt;
    let left = this.still ? 1e3 : dt;
    for (let n = 0; n < 60; n++) {
      if (!this.now) { const job = this.todo.shift(); if (!job) break; this.now = { run: job.start(this), t: 0 }; }
      this.now.t += left;
      if (!this.now.run(this.now.t)) break;
      this.now = null; if (!this.still) left = 0;
    }
    if (this.here && !this.now && !this.todo.length) { this.calm -= dt; if (this.calm < 0 && !this.still) this.whim(); } else if (this.calm < 1.6) this.calm = 1.6;
    const f = forward(this.q), want = { ...this.want };
    if (this.aim) { const [ax, ay] = aimAt(this.aim, ...f.head), m = Math.hypot(ax - f.head[0], ay - f.head[1]) || 1; this.dir = [(ax - f.head[0]) / m, (ay - f.head[1]) / m]; if (this.hands === "point") Object.assign(want, { px: this.dir[0], py: this.dir[1] }); }
    if (this.loud > 0) want.glow *= 0.62 + 0.42 * speech(this.t);
    for (const k in EYE) this.eye[k] += clamp(want[k] - this.eye[k], -EYE[k] * dt, EYE[k] * dt);
    if (this.still) Object.assign(this.eye, want);
    this.turnHands(dt);
  }
  turnHands(dt) {
    const d = new Date(); let hour = ((d.getHours() % 12) + d.getMinutes() / 60) * 30, minute = d.getMinutes() * 6;
    if (this.hands === "up") [hour, minute] = [302, 58];
    if (this.hands === "down") [hour, minute] = [242, 118];
    if (this.hands === "off") hour = minute = 0;
    if (this.hands === "point" && this.dir) hour = minute = Math.atan2(this.dir[0], -this.dir[1]) / RAD;
    for (const [k, to] of [["hour", hour], ["minute", minute]]) {
      let by = ((((to - this[k] + 180) % 360) + 360) % 360) - 180;
      // once all the way round, for the fun of it
      if (this.spin > 0 && by <= 0) by += 360;
      const most = this.still ? 999 : HAND * (this.spin > 0 ? 1.35 : 1) * dt;
      this[k] += clamp(by, -most, most);
    }
    this.spin = Math.max(0, this.spin - dt);
  }

  // -------- movements: short, and always back to the pose they started from
  nod(n = 1) { return Array.from({ length: n }, () => [this.off((p) => ({ gy: Math.min(0.78, p.gy + 0.5), hy: p.hy + 6 })), this.back()]); }
  shake() { return [-1, 1, -1].map((k) => this.off((p) => ({ gx: clamp(p.gx + k * 0.6, -0.75, 0.75), hx: p.hx + k * 5 }))).concat(this.back()); }
  recoil() {
    return [this.do((r) => { r.want.size = 0.6; r.hands = "down"; r.puff = 0; }), this.off((p) => { const g = this.dir ?? [0, 1]; return { hx: p.hx - g[0] * 20, hy: Math.max(48, p.hy - g[1] * 20 - 3), gx: g[0] * 0.4, gy: g[1] * 0.3 }; }, { pace: 1.7 }), this.wait(0.6),
      this.do((r) => { r.want.size = 1; r.hands = r.aim ? "point" : "time"; }), this.back({ pace: 0.6 })];
  }
  /** its rim touches the thing's edge, twice */
  tap(n = 2) { return Array.from({ length: n }, () => [this.off((p) => { const g = this.dir ?? [0, 1]; return { hx: p.hx + g[0] * 6.5, hy: p.hy + g[1] * 6.5 }; }), this.off((p) => { const g = this.dir ?? [0, 1]; return { hx: p.hx - g[0] * 4, hy: p.hy - g[1] * 4 }; }), this.back()]); }
  /** close up to you, and back out */
  lean() { return [this.do((r) => { r.want.size = 1.12; r.want.py = 0; }), this.off((p) => ({ gx: 0, gy: 0.04, hx: p.x, hy: p.hy + 12, z: 1.42 }), { pace: 0.8 }), this.wait(0.9), this.do((r) => { r.want.size = 1; r.want.py = 0.1; }), this.back({ pace: 0.8 })]; }
  bob() {
    return [this.do((r) => { r.hands = "up"; r.want.size = 1.15; r.want.glow = 1; }), [0, 1].map(() => [this.go((r) => ({ ...solve(r.pose), sy: r.pose.sy + 7 })), this.go((r) => ({ ...solve(r.pose), sy: r.pose.sy - 1 }))]), this.back(), this.wait(0.7), this.do((r) => { r.hands = r.aim ? "point" : "time"; r.want.size = 1; r.want.glow = 0.75; })];
  }
  around() { return [this.look(-1, 0), this.off((p) => ({ gx: -0.5, gy: 0.05, hx: p.hx - 5 }), { pace: 0.5 }), this.wait(0.45), this.look(1, 0), this.off((p) => ({ gx: 0.5, gy: 0.05, hx: p.hx + 5 }), { pace: 0.5 }), this.wait(0.45), this.look(0, 0.1), this.back({ pace: 0.5 })]; }
  /** looks at its own hands, one and then the other */
  checkTime() {
    const at = (k) => this.do((r) => { const a = r[k] * RAD; Object.assign(r.want, { px: Math.sin(a) * 1.1, py: -Math.cos(a) * 1.1 }); });
    return [this.do((r) => { r.hands = "time"; }), at("hour"), this.wait(0.55), at("minute"), this.wait(0.55), this.look(0, 0.1), this.nod()];
  }
  /** the carriage moves over, the head stays where it is */
  shift() { return [this.do((r) => { const by = (r.pose.x > r.home ? -1 : 1) * 16; const x = clamp(r.pose.x + by, 14, r.w - 14); if (Math.hypot(wristOf(r.pose)[0] - x, wristOf(r.pose)[1] - r.pose.sy) < BONE * 2 - 4) r.pose = { ...r.pose, x }; }), this.back({ pace: 0.12 })]; }
  whim() {
    this.calm = 3.2 + Math.random() * 3;
    const own = this.aim ? [() => [this.glance()], () => this.tap(1), () => this.nod()] : [() => this.around(), () => this.checkTime(), () => this.shift(), () => this.nod()];
    this.last = (this.last ?? -1) + 1; this.add(own[this.last % own.length]());
  }
  /** at you, and back to the thing */
  glance() { return [this.do((r) => { r.hands = "time"; Object.assign(r.want, { px: 0, py: 0.1 }); }), this.off(() => ({ gx: 0.05, gy: 0.12 }), { pace: 0.7 }), this.wait(0.5), this.do((r) => { r.hands = "point"; }), this.back({ pace: 0.7 })]; }

  // -------- in and out. Every one goes on from whatever the joints are at
  wake() { return this.do((r) => { Object.assign(r.want, { glow: 0.75, lamp: 1, size: 1, px: 0, py: 0.1 }); r.hands = "time"; r.spin = 0.45; }); }
  /** the hatch over it: comes down out of the ceiling, opens; away again */
  open() { return [this.do((r) => { if (r.q.frame < 0.01) r.hatchX = r.q.x; }), this.go({ rail: 10, frame: 11 }), this.go({ hatch: 90 })]; }
  shut(rail = false) { return [this.go({ hatch: 0 }), this.go(rail ? { frame: 0, rail: 0 } : { frame: 0 })]; }
  /** the rest of an entrance that was cut short, from wherever it is */
  settle() { return [this.wake(), this.q.up < -1 ? this.go({ rail: 10, frame: 11, hatch: 90 }) : [], this.go((r) => ({ ...solve(r.pose), up: 0, rail: 10 })), this.go({ frame: 0, hatch: 0 })]; }
  enter() {
    const x = this.home; this.stop(); this.aim = null; this.loud = 0; this.here = true;
    if (this.still) { Object.assign(this.q, solve((this.pose = REST(x))), { up: 0, rail: 10, frame: 0, hatch: 0 }); return this.add(this.wake()); }
    const fresh = this.q.up < -150 || this.q.x < -40 || this.q.x > this.w + 40;
    if (!fresh) return this.add(this.do((r) => { r.pose = REST(clamp(r.q.x, 20, r.w - 20)); }), this.settle(), this.nod());
    if (this.idea === "peek") {
      if (fresh) { this.pose = REST(x); Object.assign(this.q, solve(this.pose), { up: -170 }); }
      return this.add(this.open(), this.go({ up: -54 }), this.do((r) => { Object.assign(r.want, { glow: 0.75, lamp: 1, px: -1.1, py: 0.3 }); }), this.wait(0.24), this.look(1.1, 0.3), this.wait(0.29), this.look(0, 0.5), this.wait(0.12),
        this.wake(), this.go({ up: 0 }), this.go({ frame: 0, hatch: 0 }), this.nod());
    }
    if (this.idea === "wake") {
      if (fresh) { this.pose = REST(x); Object.assign(this.q, LIMP(x), { up: -190 }); this.hands = "off"; }
      return this.add(this.open(), this.go({ up: 0 }, { pace: 1.3 }), this.do((r) => { r.pose = REST(r.q.x); r.want.glow = 0.5; r.want.lamp = 1; }), this.wait(0.12), this.do((r) => { r.eye.glow = 0.05; }), this.wait(0.08),
        this.wake(), this.go((r) => ({ ...solve(r.pose), frame: 0, hatch: 0 })), this.nod());
    }
    // rolls in from the nearer side
    const side = this.home > this.w / 2 ? 1 : -1, out = side < 0 ? -60 : this.w + 60;
    if (fresh) { this.pose = REST(out); Object.assign(this.q, solve({ ...this.pose, hx: out + side * 14, gx: -side * 0.5 }), { up: 0 }); }
    return this.add(this.go({ rail: 10 }), this.do((r) => { Object.assign(r.want, { glow: 0.75, lamp: 1, px: -side, py: 0 }); r.pose = REST(r.home); }),
      this.go((r) => solve({ ...r.pose, hx: r.home + side * 14, gx: -side * 0.5, gy: 0.1 }), { pace: 0.85 }), this.off((p) => ({ hx: p.hx - side * 12, gx: -side * 0.35 })), this.wake(), this.back(), this.nod());
  }
  leave() {
    this.stop(); this.aim = null; this.loud = 0; this.here = false; this.hands = "time"; Object.assign(this.want, { px: 0, py: 0.1, size: 1 });
    if (this.still) { Object.assign(this.q, { up: -170, rail: 0, frame: 0, hatch: 0 }); this.want.glow = this.want.lamp = 0; return this; }
    const down = this.q.up > -25 && this.want.glow > 0.4, bye = down ? this.nod() : [];
    const dark = this.do((r) => { r.want.glow = r.want.lamp = 0; r.hands = "off"; });
    if (this.idea === "roll") {
      const side = this.q.x > this.w / 2 ? 1 : -1;
      return this.add(this.do((r) => { if (r.q.x > -40 && r.q.x < r.w + 40) r.pose = REST(clamp(r.q.x, 20, r.w - 20)); }), this.back(), bye, this.look(side, 0), this.off((p) => ({ gx: side * 0.5, hx: p.hx - side * 10 })),
        this.go((r) => { const x = side < 0 ? -60 : r.w + 60; return solve({ ...REST(x), hx: x - side * 14, gx: side * 0.5 }); }), dark, this.go({ rail: 0, frame: 0, hatch: 0 }));
    }
    const fold = this.do((r) => { r.pose = REST(clamp(r.q.x, 20, r.w - 20)); });
    if (this.idea === "wake") return this.add(fold, down ? this.back() : [], bye, dark, this.do((r) => { if (r.q.frame < 0.01) r.hatchX = r.pose.x; }), this.go((r) => ({ ...LIMP(r.pose.x), frame: 11, rail: 10, hatch: 90 })), this.go({ up: -190 }, { pace: 1.5 }), this.shut(true));
    return this.add(fold, this.back(), this.do((r) => { if (r.q.frame < 0.01) r.hatchX = r.pose.x; }), this.go({ frame: 11, rail: 10, hatch: 90 }), down ? [this.go({ up: -54 }), this.look(0, 0.6), this.wait(0.28)] : [], dark, this.wait(0.1), this.go({ up: -170 }), this.shut(true));
  }
}

// ---------------------------------------------------------------- DRAW: pixels
/** a hose keeps its length: how far it hangs to the side follows from how far apart its ends are */
function hang(a, b, length, side) {
  const curve = (sag) => { const c = [(a[0] + b[0]) / 2 + side * sag, (a[1] + b[1]) / 2 + sag * 0.35], p = []; for (let i = 0; i <= 16; i++) { const t = i / 16; p.push([0, 1].map((k) => (1 - t) ** 2 * a[k] + 2 * t * (1 - t) * c[k] + t * t * b[k])); } return p; };
  const long = (p) => p.reduce((n, q, i) => (i ? n + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);
  let [lo, hi] = [0, 160];
  for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (long(curve(m)) < length) lo = m; else hi = m; }
  return curve(lo);
}
Art.prototype.line = function (pts, r, mat, ribbed = 0) {
  const n = pts.length - 1, len = [0];
  for (let i = 1; i <= n; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  this.each(Math.min(...xs) - r - 2, Math.min(...ys) - r - 2, Math.max(...xs) + r + 2, Math.max(...ys) + r + 2, (x, y) => {
    let best = 99, lit = 0, at = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[i + 1];
      if (Math.abs(x - a[0]) > 14 || Math.abs(y - a[1]) > 14) continue;
      const ex = b[0] - a[0], ey = b[1] - a[1], m = ex * ex + ey * ey || 1, t = clamp(((x + 0.5 - a[0]) * ex + (y + 0.5 - a[1]) * ey) / m);
      const qx = x + 0.5 - a[0] - ex * t, qy = y + 0.5 - a[1] - ey * t, d = Math.hypot(qx, qy);
      if (d < best) [best, lit, at] = [d, (qx * L[0] + qy * L[1]) / r, len[i] + t * Math.sqrt(m)];
    }
    if (best < r) this.put(x, y, this.tone(mat, 0.42 + lit * 0.6 - (ribbed && at % ribbed < 1 ? 0.3 : 0), x, y));
    else if (best < r + 0.9) this.put(x, y, LINE);
  });
};
const REDS = ramp("#2a0f14", "#5c1c20", "#93302c", "#c9594a");
function drawPixels(g, rig) {
  const { q, eye, t } = rig, f = forward(q), top = q.rail - 10;
  // the rail along the ceiling
  if (q.rail > 0) g.each(0, 0, g.w, top + 9, (x, y) => {
    const v = y - top;
    if (v < 0) return;
    const c = v > 7 ? LINE : v === 0 ? STEEL[5] : v === 7 ? STEEL[1] : v === 1 || v === 6 ? STEEL[3] : (x + v) % 12 < 6 ? HAZARD[v < 4 ? 3 : 2] : DARK[1];
    g.put(x, y, c);
  });
  // the hatch: its frame comes down out of the ceiling, dark inside
  const hy = q.frame - 11, hx = Math.round(rig.hatchX);
  if (q.frame > 0) g.each(hx - 47, 0, hx + 47, hy + 11, (x, y) => {
    const u = Math.abs(x + 0.5 - hx), v = y - hy;
    if (v < 0) return;
    if (u > 46 || v > 9) g.put(x, y, LINE); else if (u > 37) g.put(x, y, v === 0 ? STEEL[6] : u > 45 ? STEEL[x < hx ? 6 : 2] : v === 9 ? STEEL[2] : STEEL[4]); else g.put(x, y, [4, 3, 8]);
  });
  const up = q.up, flaps = () => {
    // its two flaps: in front of what comes through, behind what hangs there
    if (q.frame > 0) for (const s of [-1, 1]) {
      const a = (s < 0 ? q.hatch : 180 - q.hatch) * RAD, [x, y] = [hx + s * 37, hy + 9];
      g.plate({ x: x + Math.cos(a) * 18, y: y + Math.sin(a) * 18, a, r: 21, f: boxOf(36, 4, 1), base: 0.5, paint: (u, v, d, px, py) => (d < -1 && Math.abs(u) < 13 ? ((u + v + 90) % 8 < 4 ? g.tone(HAZARD, 0.6, px, py) : DARK[1]) : null) });
      g.plate({ x, y, r: 5, f: discOf(2.6), base: 0.6, shadow: null });
    }
  };
  if (up > -2) flaps();
  if (up > -168 || q.frame === 0) {
    const [fx, fy] = f.foot, side = Math.sin(q.e * RAD) < 0 ? 1 : -1;
    // hoses behind everything
    g.line(hang([fx - 6 * side, fy - 1], [f.wrist[0] - 5 * side, f.wrist[1]], 100, -side), 1.9, RUBBER, 3);
    g.line(hang([fx + 6 * side, fy - 1], [f.wrist[0] + 6 * side, f.wrist[1] + 2], 97, side), 1.3, REDS);
    // the mast slides through the carriage: a rack with teeth, and marks milled into it
    const x0 = Math.round(fx);
    if (fy > 0) g.each(x0 - 6, 0, x0 + 8, fy, (x, y) => {
      const u = x - x0, v = Math.round(fy - y), tooth = ((v % 5) + 5) % 5 < 3;
      if (u === -6 || (u === 5 && !tooth) || (u === 7 && tooth)) g.put(x, y, LINE);
      else if (u >= 5) { if (tooth && u < 7) g.put(x, y, v % 5 === 2 ? STEEL[6] : STEEL[4]); }
      else g.put(x, y, u === -5 ? STEEL[6] : u === 4 ? STEEL[2] : u < -1 && u > -5 && v % 10 === 0 ? LINE : u < -3 && v % 5 === 0 ? STEEL[1] : g.tone(STEEL, 0.5 - u * 0.035, x, y, 0.4));
    });
    // the carriage, its wheel in the rack
    const cy = 10 + up;
    g.plate({ x: fx, y: cy, r: 20, f: boxOf(32, 13, 1.5), base: 0.46 });
    g.plate({ x: fx + 10, y: cy + 1, a: -q.sy / 6, r: 9, mat: BRASS, base: 0.55, bevel: 1.1, f: (u, v) => { const d = Math.hypot(u, v), n = (((Math.atan2(v, u) / (Math.PI * 2)) * 9) % 1 + 1) % 1; return Math.max(d - (4.8 + (n < 0.5 ? 1.8 : 0)), 1.6 - d); } });
    g.screw(fx - 11, cy - 2, 0.5); g.screw(fx - 11, cy + 3, 1.3);
    const limb = (a, b, w) => {
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      g.plate({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, a: ang, r: len / 2 + 6, f: boxOf(len + w, w, w / 2), base: 0.44, paint: (u, v, d, x, y) => (Math.abs(v) < w / 2 - 2.6 && Math.abs(u) < len / 2 - 6 ? (v < -w / 2 + 3.6 ? DARK[0] : g.tone(DARK, 0.22, x, y)) : null) });
      const n = [-Math.sin(ang) * side, Math.cos(ang) * side], at = (k) => [lerp(a[0], b[0], k) + n[0] * w * 0.55, lerp(a[1], b[1], k) + n[1] * w * 0.55];
      g.bar(...at(0.16), ...at(0.86), 0.9, WHITE, { shadow: null }); g.bar(...at(0.16), ...at(0.52), 1.7, STEEL, { shadow: null });
    };
    limb(f.elbow, f.wrist, 9); limb(f.foot, f.elbow, 10);
    for (const [p, r, a] of [[f.foot, 6, q.s], [f.elbow, 6.5, q.s + q.e]]) {
      g.plate({ x: p[0], y: p[1], r: r + 2, f: discOf(r), base: 0.52 }); g.plate({ x: p[0], y: p[1], r, f: discOf(r - 2.8), base: 0.32, shadow: null }); g.screw(p[0] - 0.5, p[1] - 0.5, a * RAD);
    }
    drawHead(g, rig, f.head);
    if (rig.puff < 0.9) for (let i = 0; i < 6; i++) {
      const k = rig.puff / 0.9 - i * 0.07; if (k <= 0 || k > 1) continue;
      const s = i % 2 ? 1 : -1, [x, y] = [f.head[0] + s * (20 + k * 13), f.head[1] - 18 - k * 14 - i], r = 2 + k * 5;
      g.each(x - r, y - r, x + r + 1, y + r + 1, (px, py) => { const d = Math.hypot(px + 0.5 - x, py + 0.5 - y) / r; if ((1 - k) * (1 - d) > 0.05 + BAYER[(py & 3) * 4 + (px & 3)] / 45) g.put(px, py, [200, 192, 222], 0.55); });
    }
  }
  if (up <= -2) flaps();
}
/** the angle on the dial that looks like this one on the screen, when the dial leans by g */
function onDial(deg, g) {
  const tilt = Math.hypot(...g), a = deg * RAD, d = [Math.sin(a), -Math.cos(a)];
  if (tilt < 0.001) return d;
  const cos = Math.sqrt(1 - Math.min(0.92, tilt * tilt)), n = [g[0] / tilt, g[1] / tilt], along = d[0] * n[0] + d[1] * n[1], k = along / cos - along, v = [d[0] + n[0] * k, d[1] + n[1] * k], m = Math.hypot(...v);
  return [v[0] / m, v[1] / m];
}
const DIAL = 22.6, LENS = 9.6;
function drawHead(g, { q, eye: p, hour, minute, t }, [cx, cy]) {
  const Z = q.z, look = [q.gx, q.gy], hands = [[onDial(minute, look), 21, 1.15, 0], [onDial(hour, look), 17.2, 2.2, 1]], sec = Math.floor(t) % 12;
  g.lathe({
    x: cx, y: cy, g: look,
    rings: [[-29, 9], [-26, 13], [-20, 14.5], [-14, 21], [-6, R - 1.5], [-5, R], [1, R]].map(([a, b]) => [a * Z, b * Z]),
    side: (k, zz, a, z = zz / Z) => (z < -20 ? k * (Math.floor(z * 0.8) % 2 ? 0.45 : 1) : z < -14 ? k * 0.9 : z < -6 && Math.abs(((a * 6) / Math.PI) % 1) < 0.2 ? k * 0.5 : k),
    face: (u, v, x, y) => {
      u /= Z; v /= Z;
      const d = Math.hypot(u, v);
      if (d > DIAL) return g.tone(STEEL, rim(u, v, d, DIAL, R), x, y);
      if (d > DIAL - 1) return LINE;
      if (d < LENS) {
        if (d > LENS - 1.7) return g.tone(STEEL, rim(u, v, d, LENS - 1.7, LENS) * 0.95, x, y);
        const G = LENS - 1.7, qx = u - p.px * 3, qy = v - p.py * 3, e = Math.hypot(qx, qy) / (G * p.size);
        const k = p.glow * (0.78 * Math.exp(-((e / 0.56) ** 2)) + 0.5 * Math.exp(-((e / 0.2) ** 2))) + 0.2 * p.glow * (1 - d / G);
        const c = g.tone(RED, 0.05 + k, x, y, 0.35), m = d / G > 0.55 && d / G < 0.86 && Math.atan2(v, u) > -2.75 && Math.atan2(v, u) < -1.8 ? 0.45 : 0;
        return m ? c.map((n, i) => mix(n, [214, 196, 240][i], m)) : c;
      }
      let under = null;
      for (const [dir, len, w, fat] of hands.toReversed()) {
        const along = u * dir[0] + v * dir[1], across = u * -dir[1] + v * dir[0];
        if (along < 0 || along > len + 1) continue;
        // a leaf and a needle
        const wide = fat ? Math.min(w, (len - along) * 0.9 + 0.4) : Math.min(w, (len - along) * 0.6 + 0.5);
        if (along < len && Math.abs(across) < wide) return mix3([84, 78, 104], WHITE[3], clamp(0.35 + p.lamp * 0.65));
        if (Math.abs(across) < wide + 1.1) under = LINE;
      }
      if (under) return under;
      const part = ((Math.atan2(u, -v) / (Math.PI * 2)) * 12 + 12.5) % 12, n = Math.floor(part), off = Math.abs(part - n - 0.5) * d * 0.5236, long = n % 3 === 0;
      if (d > (long ? 17.4 : 19) && d < 21 && off < (long ? 1.1 : 0.85)) return g.tone(WHITE, (n === sec ? 0.06 : long ? 0.68 : 0.52) * p.lamp + 0.03, x, y, 0);
      const c = g.tone(DARK, 0.2 - (v / DIAL) * 0.05, x, y, 0.45), near = Math.round(clamp(1 - (d - LENS) / 8) ** 2 * p.glow * 2.7) / 6;
      return c.map((e, i) => e + [230, 40, 26][i] * near * 0.6);
    },
  });
  const cos = Math.sqrt(1 - Math.min(0.9, look[0] ** 2 + look[1] ** 2)), m = Math.hypot(...look) || 1, n = [look[0] / m, look[1] / m];
  for (const a of [0.8, 2.35, 3.95, 5.5]) {
    const [u, v] = [Math.cos(a) * 25 * Z, Math.sin(a) * 25 * Z], s = (u * n[0] + v * n[1]) * (cos - 1), [x, y] = [Math.round(cx + look[0] + u + n[0] * s - 0.5), Math.round(cy + look[1] + v + n[1] * s - 0.5)];
    g.put(x, y, LINE); g.put(x - 1, y - 1, STEEL[7]); g.put(x, y - 1, STEEL[2]);
  }
  g.glow(cx, cy, 36 * Z, [255, 52, 34], p.glow * 0.2, 0.55);
}
const mix3 = (a, b, k) => a.map((n, i) => mix(n, b[i], k));

// ---------------------------------------------------------------- DRAW: flat
const TONES = {
  dark: { arm: "#5a4c97", joint: "#8375bd", dot: "#f5f2ff", ring: "#8375bd", dial: "#161130", mark: "#8375bd", hand: "#f5f2ff", lens: "#2b1430", eye: "#ff6b68", glint: "#fff", rail: "#4b3f80", hole: "#0b0818", line: "#3b3167" },
  light: { arm: "#9a88dc", joint: "#6d57c4", dot: "#ffffff", ring: "#6d57c4", dial: "#ffffff", mark: "#b5a5ea", hand: "#1f1740", lens: "#fbd9dc", eye: "#d1322f", glint: "#fff", rail: "#b5a5ea", hole: "#8474c4", line: "#c6b9ee" },
};
function drawFlat(rig, theme) {
  const c = TONES[theme], { q, eye: p } = rig, f = forward(q), n = (v) => v.toFixed(2), P = (a) => `${n(a[0])} ${n(a[1])}`;
  const side = Math.sin(q.e * RAD) < 0 ? 1 : -1, top = q.rail - 10, line = (d, col, w, more = "") => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
  const hose = (a, b, len, s, w) => line("M" + hang(a, b, len, s).map(P).join("L"), c.line, w);
  let o = q.rail > 0 ? `<rect x="-2" y="${n(top)}" width="${rig.w + 4}" height="5" fill="${c.rail}"/>` : "";
  const hx = rig.hatchX, hy = q.frame - 11;
  if (q.frame > 0) o += `<rect x="${n(hx - 44)}" y="${n(hy - 6)}" width="88" height="15" rx="4" fill="${c.rail}"/><rect x="${n(hx - 36)}" y="${n(hy - 6)}" width="72" height="15" fill="${c.hole}"/>`;
  let flaps = "";
  if (q.frame > 0) for (const s of [-1, 1]) { const b = (s < 0 ? q.hatch : 180 - q.hatch) * RAD, h = [hx + s * 36, hy + 9]; flaps += line(`M${P(h)}L${n(h[0] + Math.cos(b) * 34)} ${n(h[1] + Math.sin(b) * 34)}`, c.joint, 4.5); }
  if (q.up > -2) o += flaps;
  const [fx, fy] = f.foot;
  o += hose([fx - 5 * side, fy], [f.wrist[0] - 4 * side, f.wrist[1]], 98, -side, 3) + line(`M${n(fx)} -8V${n(fy)}`, c.arm, 7);
  for (let y = fy - 12; y > 14; y -= 12) o += `<rect x="${n(fx - 3.5)}" y="${n(y)}" width="3" height="1.6" fill="${c.rail}"/>`;
  o += `<rect x="${n(fx - 14)}" y="${n(3 + q.up)}" width="28" height="12" rx="4" fill="${c.joint}"/>` + line(`M${P(f.foot)}L${P(f.elbow)}L${P(f.wrist)}`, c.arm, 9);
  for (const j of [f.foot, f.elbow]) o += `<circle cx="${n(j[0])}" cy="${n(j[1])}" r="6" fill="${c.joint}"/><circle cx="${n(j[0])}" cy="${n(j[1])}" r="2.2" fill="${c.dot}"/>`;
  // the head: a drum behind, the dial in front, squeezed along its lean
  const g = [q.gx, q.gy], [x, y] = f.head, tilt = Math.hypot(...g), cos = Math.sqrt(1 - Math.min(0.9, tilt * tilt)), a = Math.atan2(g[1], g[0]) / RAD, squeeze = (k) => `rotate(${n(a)}) scale(${n(1 - (1 - cos) * k)} 1) rotate(${n(-a)})`;
  o += line(`M${P(f.wrist)}L${n(x - g[0] * 9)} ${n(y - g[1] * 9)}`, c.arm, 26) + `<g transform="translate(${n(x - g[0] * 9)} ${n(y - g[1] * 9)}) ${squeeze(1)} scale(${n(q.z)})"><circle r="${R - 1}" fill="${c.arm}"/></g>`;
  let d = `<circle r="${R}" fill="${c.ring}"/><circle r="${R - 4}" fill="${c.dial}"/>`;
  for (let i = 0; i < 12; i++) d += `<circle cx="${n(Math.sin(i * 30 * RAD) * 19.4)}" cy="${n(-Math.cos(i * 30 * RAD) * 19.4)}" r="${i % 3 ? 0.9 : 1.6}" fill="${c.mark}" opacity="${n(0.25 + 0.75 * p.lamp)}"/>`;
  for (const [deg, len, w] of [[rig.hour, 15.5, 4.4], [rig.minute, 20, 2.5]]) { const v = onDial(deg, g); d += line(`M${n(v[0] * 9)} ${n(v[1] * 9)}L${n(v[0] * len)} ${n(v[1] * len)}`, c.hand, w); }
  d += `<circle r="9.4" fill="${c.lens}"/><circle cx="${n(p.px * 0.8)}" cy="${n(p.py * 0.8)}" r="${n(8 * Math.min(1.12, p.size))}" fill="${c.eye}" opacity="${n(p.glow * 0.42)}"/><circle cx="${n(p.px * 2.6)}" cy="${n(p.py * 2.6)}" r="${n(5.2 * p.size)}" fill="${c.eye}" opacity="${n(Math.min(1, p.glow * 1.25))}"/><circle cx="${n(p.px * 3)}" cy="${n(p.py * 3)}" r="${n(1.6 * p.size)}" fill="${c.glint}" opacity="${n(Math.min(1, p.glow * 1.3))}"/>`;
  o += `<g transform="translate(${n(x)} ${n(y)}) ${squeeze(1)} scale(${n(q.z)})">${d}</g>`;
  if (q.up <= -2) o += flaps;
  return o;
}
