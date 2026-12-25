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
  return { x: pose.x, sy: pose.sy, s: s / RAD, e: e / RAD, gx: pose.gx, gy: pose.gy, z: pose.z ?? 1, roll: pose.roll ?? 0 };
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
const LIMP = (x) => ({ x, sy: SHOULDER, s: 90, e: 0, gx: 0, gy: 0.55, z: 1, roll: 0 });

// ---------------------------------------------------------------- PLAN
const area = (a, b, pad = 0) => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]) + pad) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]) + pad);
const around = (x, y, r) => [x - r, y - r, r * 2, r * 2];
/** the point of a thing the head turns to: the nearest one well inside it */
const aimAt = (t, x, y) => { const [mx, my] = [Math.min(t[2] / 2, 14), Math.min(t[3] / 2, 14)]; return [clamp(x, t[0] + mx, t[0] + t[2] - mx), clamp(y, t[1] + my, t[1] + t[3] - my)]; };
/** what a pose takes up on the screen, as boxes: the head, the arm, the mast */
function body(pose) {
  const f = forward({ ...solve(pose), up: 0 }), parts = [];
  for (const [a, b] of [[f.foot, f.elbow], [f.elbow, f.wrist]]) for (let i = 0; i <= 4; i++) parts.push(around(lerp(a[0], b[0], i / 4), lerp(a[1], b[1], i / 4), 6));
  return { head: around(pose.hx, pose.hy, R * 0.93 * (pose.z ?? 1)), arm: parts, mast: [pose.x - 5, 0, 10, pose.sy] };
}
/**
 * The best places for one step: `near`, where it talks, `at`, where it points at each target from,
 * and the bubble, which stays where it is for the whole step.
 * lean: how much larger it is while it talks (close up to you). clear: the mast does not cross these.
 * keep: never covered. soft: rather not. through: the mast may pass behind the bubble (phones)
 */
function plan({ w, h, targets, keep = [], keepLater = null, soft = [], clear = [], bubble, lean = 1, through = false }) {
  const first0 = [targets[0], ...keep], later = keepLater ? [...targets.slice(1), ...keepLater] : [...targets, ...keep], never = [...first0, ...later];
  const bodyCost = (b, never) => {
    let c = 0;
    for (const r of never) {
      c += area(b.head, r) * 30 + area(b.mast, r) * 12;
      for (const p of b.arm) c += area(p, r) * 12;
    }
    for (const r of soft) c += area(b.head, r) * 0.05 + area(b.mast, r) * 0.05;
    for (const r of clear) c += area(b.mast, r) * 0.12 + area(b.head, r) * 0.012;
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
  const beside = (t, never, wide = false) => {
    const all = [];
    // (right beside it; further off if something has to stay clear there)
    const round = (airs) => { for (const air of airs) for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2, [cx, cy] = [t[0] + t[2] / 2, t[1] + t[3] / 2], dir = [Math.cos(a), Math.sin(a)];
      let k = 0; // out of the target until there is a little air between them
      let p = [cx, cy];
      const gap = () => Math.hypot(Math.max(t[0] - p[0], 0, p[0] - t[0] - t[2]), Math.max(t[1] - p[1], 0, p[1] - t[1] - t[3]));
      while (gap() < R + air && k < 600) { k += 2; p = [cx + dir[0] * k, cy + dir[1] * k]; }
      const [ax, ay] = aimAt(t, ...p), m = Math.hypot(ax - p[0], ay - p[1]) || 1, g = [(ax - p[0]) / m, (ay - p[1]) / m];
      const head = { hx: p[0], hy: p[1], gx: g[0] * 0.74, gy: g[1] * 0.74 };
      for (const o of holds(head, 4, never, 74)) all.push({ ...o, g, cost: o.cost + (g[1] < -0.5 ? 25 : 0) + (air - 8) * 1.1 });
    } };
    round([8, 34, 62, 88]);
    if (wide || Math.min(...all.map((o) => o.cost)) > 170) round([112, 140, 175, 215, 260, 310]);
    return all.sort((a, b) => a.cost - b.cost);
  };
  const meets = (o, bub) => {
    let c = area(o.b.head, bub, 4) * 30;
    for (const p of o.b.arm) c += area(p, bub, 2) * 20;
    return c + (area(o.b.mast, bub) ? (through ? 4 : 160 + area(o.b.mast, bub) * 0.1) : 0);
  };
  const bubbles = ([x, y]) => {
    const [bw, bh] = bubble, near = R * lean + 13, out = [];
    for (const k of [0.15, 0.35, 0.5, 0.65, 0.85]) {
      out.push([x + near, y - bh * k], [x - near - bw, y - bh * k], [x - bw * k, y + near], [x - bw * k, y - near - bh]);
    }
    return out.map(([a, b]) => [clamp(a, 5, w - bw - 5), clamp(b, 9, h - bh - 5), bw, bh]);
  };
  const others = targets.slice(1).map((t) => beside(t, later, true).filter((o, i, a) => i < 40 || (i < 400 && i % 6 === 0)));
  let best = { cost: 1e12 };
  const tryFrom = (at, spot, extra) => {
    const nears = holds({ ...spot, gx: at.g[0] * 0.16, gy: 0.1 + at.g[1] * 0.12, z: lean }, 6, first0, 46);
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
        let k = 1e12, pick = null; const far = (o) => Math.max(0, Math.hypot(Math.max(bub[0] - o.pose.hx, 0, o.pose.hx - bub[0] - bub[2]), Math.max(bub[1] - o.pose.hy, 0, o.pose.hy - bub[1] - bub[3])) - R - 13) * 0.8;
        for (const o of list) { const v = o.cost + meets(o, bub) + far(o) + (o.pose.bend === at.pose.bend ? 0 : 20) + Math.hypot(o.pose.hx - at.pose.hx, o.pose.hy - at.pose.hy) * 0.55; if (v < k) [k, pick] = [v, o]; }
        c += k; more.push(pick);
      }
      if (c < best.cost) best = { cost: c, near: near.pose, at: [at, ...more].map((o) => o.pose), bubble: bub };
    }
  };
  const first = beside(targets[0], first0);
  for (const at of first.slice(0, 60)) for (const [back, by] of (lean > 1 ? [[40, 0], [58, 0], [74, 0], [40, 40], [40, -40], [16, 56], [16, -56]] : [[30, 0], [42, 0], [26, 22], [26, -22]])) tryFrom(at, { hx: at.pose.hx - at.g[0] * back - at.g[1] * by, hy: at.pose.hy - at.g[1] * back + at.g[0] * by }, 0);
  // no room for its words there: it says them further away, and stretches over to the thing
  if (best.cost > 900) for (const at of first.slice(0, 5)) for (let y = 40; y < h - 30; y += 24) for (let x = 34; x < w - 30; x += 30)
    tryFrom(at, { hx: x, hy: y }, 60 + Math.hypot(x - at.pose.hx, y - at.pose.hy) * 0.35);
  return best;
}

// ---------------------------------------------------------------- THE EYE: what is drawn on its screen
/** peak: the arc of `smile` gets a point, ^. The others: in parts of the screen's radius. top/low: lids (1 = shut), smile: only the upper arc stays, sweep: the ring becomes a running hand */
const EYES = {
  rest: { r: 0.5, core: 0.17, glow: 0.82, soft: 0, top: 0, low: 0, tilt: 0, smile: 0, peak: 0, sweep: 0 },
  focus: { r: 0.4, core: 0.19, glow: 0.95 },
  whisper: { r: 0.32, core: 0.12, glow: 0.62, soft: 1 },
  wide: { r: 0.72, core: 0.22, glow: 1 },
  keen: { r: 0.56, core: 0.23, glow: 1, low: 0.42 },
  narrow: { r: 0.58, core: 0.2, top: 0.62, low: 0.62, glow: 0.9 },
  cross: { r: 0.55, core: 0.18, top: 0.74, tilt: 0.38, glow: 0.92 },
  flat: { r: 0.54, core: 0.18, top: 0.88, glow: 0.72 },
  happy: { r: 0.58, smile: 1, glow: 1 },
  joy: { r: 0.58, smile: 1, peak: 1, glow: 1 },
  think: { r: 0.56, core: 0.1, sweep: 1, glow: 0.85 },
  shut: { r: 0.5, top: 1, low: 1, glow: 0.9 },
};
/** how fast each part may change, a second: changes are drawn, not cut */
const EYE_RATE = { r: 1.9, core: 0.9, glow: 4, soft: 5, top: 8, low: 8, tilt: 4, smile: 7, peak: 6, sweep: 5, dx: 7.5, dy: 7.5, wave: 9, on: 2.6, glitch: 3, lamp: 5 };
/** the ^: from its feet up to its point, in parts of the screen's radius */
const PEAK = { wide: 0.5, high: 0.54 };
function eyeShape(e) {
  const open = clamp((e.on - 0.4) / 0.6), wide = clamp(e.on * 2.5), top = Math.max(e.top, e.lids, 1 - open), low = Math.max(e.low, e.lids, 1 - open);
  const r = e.r * mix(1, 1.08, e.smile), shift = 0.42 * (1 - Math.max(0, e.r - 0.5) * 1.4);
  return { cx: e.dx * shift, cy: e.dy * shift + e.smile * 0.2, wide, top: -r * 1.3 * (1 - top), low: r * 1.3 * (1 - low), lidT: clamp((top - 0.22) * 6), lidL: clamp((low - 0.22) * 6), half: mix(Math.PI, mix(1.2, Math.PI / 2, e.peak), e.smile), peak: e.peak * clamp((e.smile - 0.6) / 0.4), r };
}
const ripple = (e, a, t) => e.wave * (Math.sin(a * 4 + t * 17) * 0.06 + Math.sin(a * 7 - t * 29) * 0.055 + Math.sin(a * 11 + t * 41) * 0.035);
const TAU = Math.PI * 2;
/** how much of the ring is lit at an angle (clockwise from the top) while the hand runs */
const swept = (e, b, t) => mix(1, 0.14 + Math.exp(-((((t * 3.6 - b) % TAU) + TAU) % TAU)) * 0.85, e.sweep);
/** a slice of the picture slips to the side */
const slip = (e, y, t) => { const n = noise(Math.floor((y + 9) * 3.2), Math.floor(t * 20)); return n > 0.4 ? (n - 0.7) * e.glitch * 1.5 : 0; };
const flicker = (e, t) => (e.glitch > 0.05 && noise(9, Math.floor(t * 26)) < e.glitch * 0.45 ? 0.35 : 1);

// ---------------------------------------------------------------- RIG: joints, and moves between poses
/** the most a joint does in a second: degrees, art px, leans */
const SPEED = { x: 640, sy: 640, s: 330, e: 430, gx: 3.4, gy: 3.4, z: 1.7, roll: 190, up: 330, rail: 70, frame: 75, hatch: 520 };
const HAND = 560;
/** an even speed, with a short start and stop */
const gentle = (k, a = 0.26) => { const v = 1 / (1 - a); return k < a ? (v * k * k) / (2 * a) : k > 1 - a ? 1 - (v * (1 - k) ** 2) / (2 * a) : v * (k - a / 2); };
const NONE = { hx: 0, hy: 0, gx: 0, gy: 0, z: 0, roll: 0 };
const between = (a, b) => { const [x, y] = [b[0] - a[0], b[1] - a[1]], m = Math.hypot(x, y); return m < 0.01 ? [0, 0, 0] : [x / m, y / m, m]; };
const middle = (r) => [r[0] + r[2] / 2, r[1] + r[3] / 2];
const some = (a, b) => a + Math.random() * (b - a);
/** how it takes an interest in the pointer: chances, and times in seconds */
const MIND = { starts: 0.7, fast: 0.5, near: 0.8, chance: 0.5, every: [4, 9], delay: [0.13, 0.32], stays: [0.6, 2.1], rest: [1.6, 5], still: 0.75, jump: 34, between: [0.1, 0.22], miss: 9, blink: 0.4 };

class Rig {
  constructor({ w, h, idea = "peek", still = false, glass = 15 }) {
    Object.assign(this, { w, h, idea, still, glass, t: Math.random() * 9, todo: [], now: null, home: w / 2, hatchX: w / 2, aim: null, hands: "time", spin: 0, calm: 3, waited: 0, here: false, puff: 9 });
    this.q = { ...solve(REST(this.home)), up: -170, rail: 0, frame: 0, hatch: 0 }; this.pose = REST(this.home); this.shown = this.q;
    this.eye = { ...EYES.rest, dx: 0, dy: 0, wave: 0, on: 0, glitch: 0, lamp: 0, lids: 0 };
    this.mood = "rest"; this.on = 0; this.gaze = null; this.voice = 0; this.blinkIn = 2; this.blinkAt = 9; this.wind = [0, 1];
    this.over = { ...NONE }; this.re = null; this.pokes = 0; this.turn = 0; this.lastPoke = -99; this.onpoke = "random"; this.quiet = 0; this.drag = [0, 0]; this.guard = [];
    this.hour = this.minute = 0; this.mine = 0; this.rush = 1; // until then its eye belongs to the step
    this.mouse = null; this.mind = { on: false, ready: 0, random: this.t + some(...MIND.every), pace: 0, stood: 9, keen: -9 };
  }
  // -------- things to do, one after the other
  add(...jobs) { this.todo.push(...jobs.flat(9)); return this; }
  stop() { this.todo = []; this.now = null; this.rush = 1; return this; }
  /** all joints start and stop together; the slowest one sets the time */
  go(to, { pace = 1, least = 0.12, even = false } = {}) {
    return { start: (r) => {
      const goal = typeof to === "function" ? to(r) : to, from = { ...r.q };
      let time = 0;
      for (const k in goal) time = Math.max(time, Math.abs(goal[k] - from[k]) / (SPEED[k] * pace));
      time = Math.max(least, even ? time : time * 1.36);
      return (t) => { const k = Math.min(1, t / time), e = even ? k : gentle(k); for (const n in goal) r.q[n] = lerp(from[n], goal[n], e); return k >= 1; };
    } };
  }
  to(pose, how) { return [this.do((r) => { r.pose = typeof pose === "function" ? pose(r) : pose; }), this.go((r) => solve(r.pose), how)]; }
  /** a little away from the pose it has, which it goes back to */
  off(change, how) { return this.go((r) => solve({ ...r.pose, ...change(r.pose, r) }), how); }
  back(how) { return this.go((r) => solve(r.pose), how); }
  wait(time) { return { start: () => (t) => t >= time }; }
  do(f) { return { start: (r) => { f(r); return () => true; } }; }
  feel(mood) { return this.do((r) => { r.mood = mood; }); }
  /** the eye goes there first (null: to you), and stays a moment whatever the pointer does */
  look(p, wait = 0.13, keep = 0.7) { return [this.do((r) => { r.gaze = typeof p === "function" ? p(r) : p; r.mine = r.t + wait + keep; r.mind.on = false; }), this.wait(wait)]; }
  /** and the head follows, a little */
  turned(p, { much = 0.42, ...how } = {}) { return this.off((pose) => { const [x, y] = p ? between([pose.hx, pose.hy], p) : [0, 0.12 / much]; return { gx: x * much, gy: y * much }; }, { least: 0.24, pace: 0.5, ...how }); }

  step(dt) {
    this.t += dt; this.puff += dt;
    let left = this.still ? 1e3 : dt;
    for (let n = 0; n < 90; n++) {
      if (!this.now) { const job = this.todo.shift(); if (!job) break; this.now = { run: job.start(this), t: 0 }; }
      this.now.t += left * this.rush;
      if (!this.now.run(this.now.t)) break;
      this.now = null; if (!this.still) left = 0;
    }
    const idle = this.here && !this.now && !this.todo.length && !this.still;
    if (idle) { this.waited += dt; if (!this.re && (this.calm -= dt) < 0) this.whim(); } else this.calm = Math.max(this.calm, 2.4);
    this.wonder(dt); this.react(dt, idle); this.watch(dt); this.turnHands(dt);
  }
  /** what lies over the pose: its breath, and how it takes it when you touch it. Never part of the queue, so it never holds a step up */
  react(dt, idle) {
    let f = null;
    if (this.re) {
      const re = this.re; re.t += dt;
      while (re.i < 0 || (re.i < re.list.length && re.t >= re.list[re.i].for)) {
        if (re.i >= 0) re.t -= re.list[re.i].for;
        const n = re.list[++re.i]; if (!n) break;
        if (n.blink) this.blink(n.blink); if (n.glitch) this.eye.glitch = n.glitch;
        if (n.wind && !this.still) this.wind = [n.wind, n.dir ?? 1];
      }
      f = re.list[re.i] ?? null; if (!f) this.re = null;
    }
    this.takes = f;
    this.quiet = clamp(this.quiet + (idle && !f ? dt * 0.8 : -dt * 4));
    let to = { ...NONE, ...(f?.off && !this.still ? f.off : null) }, k = 1;
    const at = forward(this.q).head, covers = (o) => this.guard.reduce((n, r) => n + area(around(at[0] + o.hx, at[1] + o.hy, R * (this.q.z + o.z)), r), 0);
    // (never over the thing, its words, or what must be read)
    if (f?.off) { const base = covers(NONE); while (k > 0.1 && covers({ hx: to.hx * k, hy: to.hy * k, z: Math.max(0, to.z * k) }) > base + 1) k -= 0.2; k = Math.max(0, k); to = { ...to, hx: to.hx * k, hy: to.hy * k, z: to.z * k }; }
    if (!this.still) { to.hy += Math.sin(this.t * 1.45) * 0.9 * this.quiet; to.gy += Math.sin(this.t * 1.45 + 0.6) * 0.03 * this.quiet; }
    if (idle && !f && this.mind.on && this.mind.at) { const [x, y] = between(at, this.mind.at); to.gx += x * 0.08; to.gy += y * 0.06; }
    const most = { hx: 150, hy: 150, gx: 4.6, gy: 4.6, z: 2, roll: 260 };
    for (const n in to) { const d = to[n] - this.over[n]; this.over[n] += this.still ? d : clamp(d * Math.min(1, dt * 17), -most[n] * dt, most[n] * dt); }
    const o = this.over, bent = Math.sin(this.q.e * RAD);
    let s = this.q;
    if (Object.values(o).some((v) => Math.abs(v) > 0.004)) {
      // (a straight arm cannot give way: the nearer to straight, the less it moves aside. The head still turns)
      const loose = Math.min(1, Math.abs(bent) / 0.4), over = { gx: clamp(this.q.gx + o.gx, -0.85, 0.85), gy: clamp(this.q.gy + o.gy, -0.85, 0.85), z: this.q.z + o.z, roll: this.q.roll + o.roll };
      s = { ...this.q, ...over };
      if (loose > 0.02) { const w = forward(s).head; s = { ...s, ...solve({ x: this.q.x, sy: this.q.sy, hx: lerp(w[0], at[0] + o.hx, loose), hy: lerp(w[1], at[1] + o.hy, loose) - this.q.up, bend: Math.sign(bent), ...over }) }; }
    }
    this.shown = s;
    const now = forward(s).head, was = this.was ?? now, drag = Math.min(1, dt * 9);
    // the hoses come after
    for (const i of [0, 1]) this.drag[i] += (clamp(((was[i] - now[i]) / Math.max(dt, 0.001)) * 0.045, -13, 13) - this.drag[i]) * drag;
    this.was = now;
  }

  // -------- the pointer. Only its eye follows, when it bothers to; the step's own looks and what you do to it come first
  pointer(p) { if (this.mouse) this.mind.way = (this.mind.way ?? 0) + Math.hypot(p[0] - this.mouse[0], p[1] - this.mouse[1]); this.mouse = p; }
  /** a tap elsewhere, where there is no pointer */
  tapped(p) { if (this.still) return; this.mouse = p; this.catch(0.75); }
  catch(time = MIND.stays[0] + (MIND.stays[1] - MIND.stays[0]) * Math.random() ** 1.4) {
    const m = this.mind; if (m.on || !this.mouse) return;
    Object.assign(m, { on: true, from: this.t + some(...MIND.delay), next: 0, at: null }); m.to = m.from + time;
  }
  wonder(dt) {
    const m = this.mind, t = this.t; if (!this.mouse || this.still || !this.here || !this.on) { m.on = false; return; }
    const pace = (m.way ?? 0) / Math.max(dt, 0.001), was = m.pace, stood = m.stood; m.way = 0; m.pace += (pace - m.pace) * Math.min(1, dt * 10); m.stood = pace > 6 ? 0 : m.stood + dt;
    const head = forward(this.q).head, far = Math.hypot(this.mouse[0] - head[0], this.mouse[1] - head[1]), free = t > this.mine && !this.re;
    const [x, y] = this.aim ? aimAt(this.aim, ...this.mouse) : [1e4, 1e4], atThing = Math.hypot(x - this.mouse[0], y - this.mouse[1]) < 26;
    // you are nearly there: that it does not want to miss
    if (atThing && !m.close && free && t - m.keen > 5) { m.keen = t; m.on = false; this.catch(1.2); }
    m.close = atThing;
    if (!m.on && free && t > m.ready) {
      let k = 0;
      if (stood > 0.5 && m.stood === 0) k = far < 75 ? MIND.near : MIND.starts; // it starts to move
      else if (was < 420 && m.pace >= 420) k = MIND.fast;
      else if (far < 60 && !(m.far < 60)) k = MIND.near;
      else if (t > m.random) { k = MIND.chance; m.random = t + some(...MIND.every); }
      if (k > 0) { if (Math.random() < k) this.catch(); else m.ready = t + some(0.5, 1.4); }
    }
    m.far = far;
    if (!m.on) return;
    if (!free || t > m.to || (m.at && m.stood > MIND.still && t - m.from > 0.5)) { m.on = false; m.ready = t + some(...MIND.rest); if (m.at && Math.random() < MIND.blink) this.blink(); return; }
    if (t < m.from) return;
    if (!m.at) { m.at = [...this.mouse]; m.miss = [some(-1, 1) * MIND.miss, some(-1, 1) * MIND.miss]; }
    const off = [this.mouse[0] + m.miss[0] - m.at[0], this.mouse[1] + m.miss[1] - m.at[1]], long = Math.hypot(...off);
    // far behind: a jump, nearly there; close: it goes along
    if (long > MIND.jump) { if (!m.next) m.next = t + some(...MIND.between); else if (t > m.next) { m.at = [m.at[0] + off[0] * 0.9, m.at[1] + off[1] * 0.9]; m.next = 0; m.miss = [some(-1, 1) * MIND.miss, some(-1, 1) * MIND.miss]; } }
    else { m.next = 0; for (const i of [0, 1]) m.at[i] += off[i] * Math.min(1, dt * 5); }
  }

  watch(dt) {
    const e = this.eye, f = this.takes, m = this.mind, head = forward(this.shown).head, follows = m.on && m.at && !f;
    const g = f && "gaze" in f ? f.gaze : follows ? m.at : this.gaze, mood = f?.mood ?? (follows && m.close ? "keen" : this.mood), want = { ...EYES.rest, ...EYES[mood] };
    let [dx, dy] = [0, 0];
    if (g) { const [x, y, long] = between(head, g), k = Math.min(1, long / 46); [dx, dy] = [x * k - this.shown.gx * 0.55, y * k - this.shown.gy * 0.55]; const n = Math.max(1, Math.hypot(dx, dy)); dx /= n; dy /= n; }
    if (f?.swirl && !this.still) [dx, dy] = [Math.cos(this.t * 11) * 0.75, Math.sin(this.t * 11) * 0.75];
    this.voice *= Math.exp(-dt * 6.5);
    want.r += Math.sin(this.t * 1.45) * 0.02 * this.quiet;
    Object.assign(want, { dx, dy, wave: this.still ? 0 : this.voice * (this.mood === "whisper" ? 0.55 : 1), on: this.on, lamp: this.on ? 1 : 0, glitch: 0, glow: want.glow + this.voice * 0.12 });
    const slow = this.on ? 1 : 1.5;
    for (const k in want) e[k] = this.still ? want[k] : e[k] + clamp(want[k] - e[k], -(EYE_RATE[k] ?? 5) * slow * dt, (EYE_RATE[k] ?? 5) * slow * dt);
    // it blinks by itself, never on a beat, now and then twice
    if (this.on && !this.still && (this.blinkIn -= dt) < 0) this.blink(Math.random() < 0.2 ? 2 : 1);
    this.blinkAt += dt;
    const lid = (t) => (t < 0 || t > 0.19 ? 0 : t < 0.06 ? t / 0.06 : t < 0.1 ? 1 : 1 - (t - 0.1) / 0.09);
    e.lids = this.still || e.peak > 0.2 ? 0 : Math.max(lid(this.blinkAt), this.blinks > 1 ? lid(this.blinkAt - 0.27) : 0);
  }
  blink(n = 1) { this.blinkAt = 0; this.blinks = n; this.blinkIn = some(3, 7); }
  turnHands(dt) {
    if (this.wind[0] > 0) { this.wind[0] -= dt; this.hour += dt * 130 * this.wind[1]; this.minute += dt * 700 * this.wind[1]; return; }
    const d = new Date(), hands = this.takes?.hands ?? this.hands; let hour = ((d.getHours() % 12) + d.getMinutes() / 60) * 30, minute = d.getMinutes() * 6;
    if (hands === "up") [hour, minute] = [302, 58];
    if (hands === "down") [hour, minute] = [242, 118];
    if (hands === "off") hour = minute = 0;
    if (Array.isArray(hands)) [hour, minute] = hands;
    if (hands === "point" && this.aim) { const h = forward(this.shown).head, [x, y] = between(h, aimAt(this.aim, ...h)); hour = minute = Math.atan2(x, -y) / RAD; }
    for (const [k, to] of [["hour", hour], ["minute", minute]]) {
      let by = ((((to - this[k] + 180) % 360) + 360) % 360) - 180;
      // once all the way round, for the fun of it
      if (this.spin > 0 && by <= 0) by += 360;
      const most = this.still ? 999 : HAND * (this.spin > 0 ? 1.35 : 1) * dt;
      this[k] += clamp(by, -most, most);
    }
    this.spin = Math.max(0, this.spin - dt);
  }
  /** what is really there of its head: the face as it is turned, and the housing behind it */
  hit(p, more = 0) { return this.within(this.shown, p, more) || (!!this.takes?.off && this.within(this.q, p, more)); }
  within(q, [px, py], more) {
    const { gx, gy, z } = q, [x, y] = forward(q).head, tilt = Math.hypot(gx, gy), cos = Math.sqrt(1 - Math.min(0.9, tilt * tilt)), n = tilt > 0.01 ? [gx / tilt, gy / tilt] : [1, 0];
    const [dx, dy] = [px - x, py - y], along = dx * n[0] + dy * n[1], across = dy * n[0] - dx * n[1];
    if (Math.hypot(along / cos, across) < R * z + more) return true;
    const deep = clamp(-along, 0, 24 * tilt * z); return Math.hypot(along + deep, across) < 17 * z + more;
  }
  get toward() { const h = [this.pose.hx, this.pose.hy]; return this.aim ? between(h, aimAt(this.aim, ...h)) : [0, 1]; }

  // -------- pointing. The usual one is calm; `tap` is only for what really matters
  point(target, pose, { least = 0.46 } = {}) { return [this.look(middle(target), 0.17, 1.1), this.do((r) => { r.aim = target; r.hands = "point"; }), this.to(pose, { least, pace: 0.55 })]; }
  tap(n = 2) { const by = (k) => this.off((p, r) => { const g = r.toward; return { hx: p.hx + g[0] * k, hy: p.hy + g[1] * k }; }, { least: 0.1 }); return Array.from({ length: n }, () => [by(6.5), by(-4)]).concat(this.back()); }
  /** a real fright. Once in the whole tutorial */
  recoil() { return [this.do((r) => { r.mood = "wide"; r.hands = "down"; r.puff = 0; r.eye.glitch = 1; }), this.off((p, r) => { const g = r.toward; return { hx: p.hx - g[0] * 20, hy: Math.max(48, p.hy - g[1] * 20 - 3), gx: g[0] * 0.4, gy: g[1] * 0.3 }; }, { pace: 1.4 }), this.wait(0.55), this.do((r) => { r.hands = r.aim ? "point" : "time"; }), this.back({ pace: 0.4 })]; }

  // -------- small movements
  nod(n = 1) { return Array.from({ length: n }, () => [this.off((p) => ({ gy: Math.min(0.78, p.gy + 0.42), hy: p.hy + 5 }), { pace: 0.8 }), this.back({ pace: 0.8 })]); }
  shake() { return [-1, 1, -1].map((k) => this.off((p) => ({ gx: clamp(p.gx + k * 0.55, -0.75, 0.75), hx: p.hx + k * 4 }))).concat(this.back()); }
  /** close up to you, and back out */
  lean(time = 0.9) { return [this.look(null, 0, time), this.off((p) => ({ gx: 0, gy: 0.04, hx: p.x, hy: p.hy + 12, z: 1.42 }), { pace: 0.8 }), this.wait(time), this.back({ pace: 0.8 })]; }
  /** aside, back at you, and very quietly */
  secret(where = [this.w, 60]) { return [this.feel("whisper"), this.look(where, 0.5), this.look(null, 0.1), this.lean(1.5), this.feel("rest")]; }
  cheer() { return [this.do((r) => { r.mood = "happy"; r.hands = "up"; }), this.wait(1.3), this.do((r) => { r.mood = r.aim ? "focus" : "rest"; r.hands = r.aim ? "point" : "time"; })]; }
  /** its hands run backwards */
  rewind() { return [this.feel("wide"), this.do((r) => { r.wind = [1.15, -1]; }), this.wait(1.3), this.feel("rest")]; }
  around() { const f = (s) => [this.look((r) => [r.pose.hx + s * 90, r.pose.hy + 14], 0.22), this.off((q) => ({ gx: s * 0.72, gy: 0.14, hx: q.hx + s * 3 }), { pace: 0.45, least: 0.3 }), this.wait(0.7)]; return [f(-1), f(1), this.look(null, 0.2), this.back({ pace: 0.45, least: 0.3 })]; }
  /** looks at its own hands, one and then the other */
  checkTime() { const at = (k) => this.look((r) => { const a = r[k] * RAD, h = forward(r.q).head; return [h[0] + Math.sin(a) * 60, h[1] - Math.cos(a) * 60]; }, 0.52, 0.1); return [this.do((r) => { r.hands = "time"; }), at("hour"), at("minute"), this.look(null, 0.1)]; }
  /** its head to one side: it does not quite get it */
  puzzled(side = 1, time = 0.9) { return [this.off((p) => ({ roll: side * 26, hx: p.hx + side * 5, gx: clamp(p.gx + side * 0.3, -0.8, 0.8), gy: p.gy * 0.6 + 0.1 }), { pace: 0.6, least: 0.3 }), this.wait(time), this.back({ pace: 0.6, least: 0.3 })]; }
  /** up, at what it hangs from */
  above() { return [this.look((r) => [r.pose.x + 30, 0], 0.24), this.off((p) => ({ gx: 0.25, gy: -0.62, hy: p.hy + 3 }), { pace: 0.45, least: 0.4 }), this.wait(1), this.look(null, 0.2), this.back({ pace: 0.45, least: 0.4 })]; }
  /** the carriage moves over, the head stays where it is */
  shift() { return [this.do((r) => { const by = (r.pose.x > r.home ? -1 : 1) * 16, x = clamp(r.pose.x + by, 14, r.w - 14), [wx, wy] = wristOf(r.pose); if (Math.hypot(wx - x, wy - r.pose.sy) < BONE * 2 - 4) r.pose = { ...r.pose, x }; }), this.back({ pace: 0.12 })]; }
  /** at you, the head a moment later; and back at the thing the same way */
  glance(time = 0.8) { return [this.look(null, 0.24), this.off(() => ({ gx: 0.05, gy: 0.12 }), { pace: 0.32, least: 0.34 }), this.wait(time), this.again()]; }
  again() { return [this.look((r) => (r.aim ? middle(r.aim) : null), 0.2, 0.4), this.back({ pace: 0.32, least: 0.34 })]; }
  /** it can wait: a hand runs round on its screen */
  patient() { return [this.do((r) => { r.kept = r.mood; }), this.look(null, 0.24, 2.6), this.off(() => ({ gx: 0.05, gy: 0.12 }), { pace: 0.32, least: 0.34 }), this.feel("think"), this.wait(2.6), this.do((r) => { r.mood = r.kept; }), this.wait(0.25), this.again()]; }
  whim() {
    this.calm = some(3.2, 6.6);
    const own = this.waited > 9 && this.last !== "patient" ? ["patient"] : this.aim ? ["glance", "wink", "nothing"] : ["around", "checkTime", "shift", "above", "puzzled"];
    const pick = own.filter((n) => n !== this.last || own.length === 1); this.last = pick[Math.floor(Math.random() * pick.length)];
    if (this.last === "wink") this.blink(2); else if (this.last !== "nothing") this.add(this[this.last]());
  }

  // -------- when you come near it, or touch it
  notice(p) {
    if (this.re || this.still || !this.here || !this.on || this.t - (this.noticed ?? -9) < 2.5) return; this.noticed = this.t;
    const [x, y] = between(p, forward(this.shown).head);
    this.re = { i: -1, t: 0, kind: "notice", list: [{ for: 0.24, blink: 1, gaze: p, off: { ...NONE, hx: x * 3, hy: y * 3, gx: -x * 0.12, gy: -y * 0.12 } }, { for: 0.8, gaze: p }] };
  }
  poke(p, kind = this.onpoke) {
    if (!this.here || !this.on || this.dizzy > this.t) return null;
    this.pokes = this.t - this.lastPoke < 2.6 ? this.pokes + 1 : 1; this.lastPoke = this.t;
    if (kind === "random") { const other = ["glad", "squint", "spin", "stare", "cross", "dizzy"].filter((k) => k !== this.touched); kind = this.touched = other[Math.floor(Math.random() * other.length)]; }
    if (kind === "dizzy") this.dizzy = this.t + 3.6;
    const head = forward(this.shown).head, [x, y] = between(p, head), away = (k, g = 0) => ({ ...NONE, hx: x * k, hy: y * k, gx: x * g, gy: y * g }), side = head[0] < this.w / 2 ? 1 : -1;
    const list = {
      glad: [{ for: 0.36, mood: "wide", gaze: p, off: away(5, 0.1) }, { for: 1.1, mood: "joy", gaze: null }],
      squint: [{ for: 0.5, mood: "shut", off: away(11, 0.42) }, { for: 0.75, mood: "narrow", gaze: p, off: away(7, 0.1) }, { for: 0.2, blink: 1, gaze: null }],
      spin: [{ for: 0.62, mood: "wide", wind: 0.62, off: { ...NONE, hy: -3 } }, ...[-1, 1, -1, 0.6].map((k) => ({ for: 0.12, mood: "shut", off: { ...NONE, gx: k * 0.5, hx: k * 3 } })), { for: 0.45, blink: 2, gaze: null }],
      stare: [{ for: 0.3, gaze: p }, { for: 1.15, gaze: p, mood: "flat", off: { ...NONE, gy: 0.1, roll: 9 } }, { for: 0.22, mood: "shut" }, { for: 0.4, mood: "flat", gaze: null }],
      cross: [{ for: 0.3, mood: "cross", glitch: 0.9, gaze: p }, { for: 1.1, mood: "cross", gaze: p, hands: "down", off: { ...NONE, z: 0.1, hy: 2 } }],
      dizzy: [{ for: 1.1, mood: "rest", swirl: 1, wind: 1.1, off: { ...NONE, gx: 0.2, hx: 2 } }, { for: 1.5, mood: "flat", gaze: [head[0] + side * 200, head[1] - 60], hands: "down", off: { ...NONE, gx: side * 0.8, gy: -0.25, hx: side * 4 } }, { for: 0.6, mood: "narrow", gaze: p, off: { ...NONE, gx: side * 0.3 } }, { for: 0.25, mood: "shut" }],
    }[kind];
    this.re = { i: -1, t: 0, list, kind }; return kind;
  }

  // -------- in and out. Every one goes on from whatever the joints are at
  wake() { return this.do((r) => { r.on = 1; r.mood = "rest"; r.gaze = null; r.hands = "time"; r.spin = 0.45; }); }
  /** the hatch over it: comes down out of the ceiling, opens; away again */
  open() { return [this.do((r) => { if (r.q.frame < 0.01) r.hatchX = r.q.x; }), this.go({ rail: 10, frame: 11 }, { even: true }), this.go({ hatch: 90 }, { even: true })]; }
  shut(rail = false) { return [this.go({ hatch: 0 }, { even: true }), this.go(rail ? { frame: 0, rail: 0 } : { frame: 0 }, { even: true })]; }
  /** the rest of an entrance that was cut short, from wherever it is */
  settle() { return [this.wake(), this.q.up < -1 ? this.go({ rail: 10, frame: 11, hatch: 90 }) : [], this.go((r) => ({ ...solve(r.pose), up: 0, rail: 10 })), this.go({ frame: 0, hatch: 0 }, { even: true })]; }
  enter() {
    const x = this.home; this.stop(); this.aim = null; this.here = true; this.re = null; this.waited = 0; this.mine = this.t + 2.4;
    if (this.still) { Object.assign(this.q, solve((this.pose = REST(x))), { up: 0, rail: 10, frame: 0, hatch: 0 }); return this.add(this.wake()); }
    if (!(this.q.up < -150 || this.q.x < -40 || this.q.x > this.w + 40)) return this.add(this.do((r) => { r.pose = REST(clamp(r.q.x, 20, r.w - 20)); }), this.settle(), this.nod());
    this.mood = "rest";
    if (this.idea === "peek") {
      this.pose = REST(x); Object.assign(this.q, solve(this.pose), { up: -170 });
      // its head first, already on and looking at you, then the rest of it
      return this.add(this.open(), this.wake(), this.go({ up: -54 }), this.feel("happy"), this.wait(0.12), this.go({ up: 0 }), this.go({ frame: 0, hatch: 0 }, { even: true }), this.feel("rest"));
    }
    if (this.idea === "wake") {
      this.pose = REST(x); Object.assign(this.q, LIMP(x), { up: -190 }); this.hands = "off";
      return this.add(this.open(), this.go({ up: 0 }, { pace: 1.4 }), this.do((r) => { r.pose = REST(r.q.x); r.on = 1; r.mood = "flat"; }), this.wait(0.3), this.do((r) => { r.eye.glitch = 0.8; }),
        this.wake(), this.go((r) => ({ ...solve(r.pose), frame: 0, hatch: 0 })), this.nod());
    }
    // rolls in from the nearer side
    const side = this.home > this.w / 2 ? 1 : -1, out = side < 0 ? -60 : this.w + 60;
    this.pose = REST(out); Object.assign(this.q, solve({ ...this.pose, hx: out + side * 14, gx: -side * 0.5 }), { up: 0 });
    return this.add(this.go({ rail: 10 }, { even: true }), this.do((r) => { r.on = 1; r.gaze = [r.home, 70]; r.pose = REST(r.home); }),
      this.go((r) => solve({ ...r.pose, hx: r.home + side * 14, gx: -side * 0.5, gy: 0.1 }), { pace: 0.85 }), this.off((p) => ({ hx: p.hx - side * 12, gx: -side * 0.35 })), this.wake(), this.back(), this.feel("happy"), this.nod(), this.feel("rest"));
  }
  leave() {
    this.stop(); this.aim = null; this.here = false; this.hands = "time"; this.gaze = null; this.re = null; this.guard = []; this.mood = "rest"; this.rush = 1.4; // it goes quicker than it came
    if (this.still) { Object.assign(this.q, { up: -170, rail: 0, frame: 0, hatch: 0 }); this.on = 0; return this; }
    const down = this.q.up > -25 && this.on, bye = down ? [this.feel("happy"), this.nod()] : [];
    const dark = this.do((r) => { r.on = 0; r.hands = "off"; });
    if (this.idea === "roll") {
      const side = this.q.x > this.w / 2 ? 1 : -1;
      return this.add(this.do((r) => { if (r.q.x > -40 && r.q.x < r.w + 40) r.pose = REST(clamp(r.q.x, 20, r.w - 20)); }), this.back(), bye, this.do((r) => { r.mood = "rest"; r.gaze = [side < 0 ? -99 : r.w + 99, 70]; }), this.off((p) => ({ gx: side * 0.5, hx: p.hx - side * 10 })),
        this.go((r) => { const x = side < 0 ? -60 : r.w + 60; return solve({ ...REST(x), hx: x - side * 14, gx: side * 0.5 }); }), dark, this.go({ rail: 0, frame: 0, hatch: 0 }, { even: true }));
    }
    const fold = this.do((r) => { r.pose = REST(clamp(r.q.x, 20, r.w - 20)); });
    if (this.idea === "wake") return this.add(fold, down ? this.back() : [], bye, dark, this.do((r) => { if (r.q.frame < 0.01) r.hatchX = r.pose.x; }), this.go((r) => ({ ...LIMP(r.pose.x), frame: 11, rail: 10, hatch: 90 })), this.go({ up: -190 }, { pace: 1.6 }), this.shut(true));
    return this.add(fold, down ? this.feel("happy") : [], this.back(), this.do((r) => { if (r.q.frame < 0.01) r.hatchX = r.pose.x; }), this.go({ frame: 11, rail: 10, hatch: 90 }), down ? [this.go({ up: -54 }), this.feel("rest"), this.do((r) => r.blink()), this.wait(0.16)] : [], dark, this.wait(0.06), this.go({ up: -170 }), this.shut(true));
  }
}

// ---------------------------------------------------------------- DRAW: pixels
/** a hose keeps its length: how far it hangs to the side follows from how far apart its ends are */
function hang(a, b, length, side, lag = [0, 0]) {
  const curve = (sag) => { const c = [(a[0] + b[0]) / 2 + side * sag + lag[0], (a[1] + b[1]) / 2 + sag * 0.35 + lag[1]], p = []; for (let i = 0; i <= 16; i++) { const t = i / 16; p.push([0, 1].map((k) => (1 - t) ** 2 * a[k] + 2 * t * (1 - t) * c[k] + t * t * b[k])); } return p; };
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
  const { shown: q } = rig, f = forward(q), top = q.rail - 10;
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
    g.line(hang([fx - 6 * side, fy - 1], [f.wrist[0] - 5 * side, f.wrist[1]], 100, -side, rig.drag), 1.9, RUBBER, 3);
    g.line(hang([fx + 6 * side, fy - 1], [f.wrist[0] + 6 * side, f.wrist[1] + 2], 97, side, rig.drag), 1.3, REDS);
    // the mast: four tubes, one in the other, the thinnest at the end. They get darker away from the arm, so a long one stays in the background
    const x0 = Math.round(fx), long = Math.max(1, fy) / 4;
    if (fy > 0) g.each(x0 - 7, 0, x0 + 7, fy, (x, y) => {
      const n = Math.min(3, Math.floor(y / long)), up = (n + 1) * long - y, collar = n < 3 && up < 4 && long > 9, w = [5, 4, 3, 2][n] + (collar ? 1 : 0), u = x - x0 + 0.5;
      if (Math.abs(u) > w + 1) return;
      const far = clamp((fy - y - 20) / 170), at = u / w;
      if (Math.abs(u) > w || (collar && up >= 3)) g.put(x, y, LINE);
      else g.put(x, y, g.tone(STEEL, (collar ? 0.66 : 0.52) - at * 0.3 - Math.abs(at) * 0.08 - far * 0.24, x, y, 0.4));
    });
    // the carriage, with its wheel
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
const DIAL = 24.6;
const SCREEN = ramp("#0b0305", "#1d070b", "#3b0b12", "#75131a", "#bd241f", "#f4452c", "#ff8a5e", "#ffd0b0", "#fff6ec");
/** a round screen in the middle, the clock in the band around it: nothing of the clock crosses the eye */
function drawHead(g, rig, [cx, cy]) {
  const { shown: q, eye: e, hour, minute, t, glass: G } = rig, Z = q.z, look = [q.gx, q.gy], from = G + 2.4, band = DIAL - 1 - from;
  // the hour: short and broad. The minute: long and thin, up to the rim
  const hands = [[onDial(minute, look), DIAL - 1.4, 1.1, 1.1], [onDial(hour, look), from + band * 0.72, 3.4, 1.5]], sec = Math.floor(t) % 12;
  const tc = Math.cos(q.roll * RAD), ts = Math.sin(q.roll * RAD), s = eyeShape(e), flick = flicker(e, t);
  const screen = (u, v, d, x, y) => {
    let k = 0.1;
    if (e.on > 0.02) {
      const nx = u / G + slip(e, v / G, t), ny = v / G; let qx = (nx - s.cx) * (1 + Math.abs(e.dx) * 0.22), qy = (ny - s.cy) * (1 + Math.abs(e.dy) * 0.22), m = Math.hypot(qx, qy);
      [qx, qy] = [qx * tc + qy * ts, qy * tc - qx * ts]; const b = Math.atan2(qx, -qy);
      const r = s.r + ripple(e, b, t), T = s.top + e.tilt * qx * s.lidT, B = s.low;
      let ring = Math.abs(s.peak ? mix(m - r, ((Math.abs(qx) - PEAK.wide) * PEAK.high / PEAK.wide - qy) * PEAK.wide / Math.hypot(PEAK.wide, PEAK.high) + s.r - r, s.peak) : m - r), dot = Math.max(0, m - e.core) + e.smile * 2;
      if (Math.abs(b) > s.half) ring = Math.hypot(Math.abs(qx) - mix(Math.sin(s.half) * r, PEAK.wide, s.peak), qy + mix(Math.cos(s.half) * r, 0, s.peak));
      if (qy < T || qy > B) ring = dot = 9;
      let lid = 9;
      const chord = (l) => Math.sqrt(Math.max(0.0001, r * r - l * l)) * s.wide;
      if (s.lidT > 0) lid = Math.min(lid, Math.hypot(qy - T, Math.max(0, Math.abs(qx) - chord(s.top))) + (1 - s.lidT) * 0.3);
      if (s.lidL > 0) lid = Math.min(lid, Math.hypot(qy - B, Math.max(0, Math.abs(qx) - chord(s.low))) + (1 - s.lidL) * 0.3);
      const sigma = mix(1.15, 1.75, e.soft) / G, lit = (n) => Math.exp(-((n / sigma) ** 2)), glow = (n) => Math.exp(-((n / (4.6 / G)) ** 2)), sw = swept(e, b, t);
      k += e.glow * flick * Math.min(1, e.on * 5) * (Math.max(lit(ring) * sw, lit(dot) * mix(1, 0.6, e.sweep), lit(lid)) * 0.8 + Math.max(glow(ring) * sw, glow(dot), glow(lid)) * 0.23);
    }
    k *= 1 - (d / G) ** 4 * 0.35; if (y % 2) k *= 0.82;
    const m = mirror(u, v, G) * 0.5, c = g.tone(SCREEN, k, x, y, 0.3);
    return m ? c.map((n, i) => mix(n, [226, 206, 224][i], m)) : c;
  };
  g.lathe({
    x: cx, y: cy, g: look,
    rings: [[-29, 9], [-26, 13], [-20, 14.5], [-14, 21], [-6, R - 1.5], [-5, R], [1, R]].map(([a, b]) => [a * Z, b * Z]),
    side: (k, zz, a, z = zz / Z) => (z < -20 ? k * (Math.floor(z * 0.8) % 2 ? 0.45 : 1) : z < -14 ? k * 0.9 : z < -6 && Math.abs(((a * 6) / Math.PI) % 1) < 0.2 ? k * 0.5 : k),
    face: (u, v, x, y) => {
      u /= Z; v /= Z;
      const d = Math.hypot(u, v);
      if (d > DIAL) return g.tone(STEEL, rim(u, v, d, DIAL, R), x, y);
      if (d > DIAL - 0.9) return LINE;
      if (d < G) return screen(u, v, d, x, y);
      if (d < G + 1.5) return g.tone(STEEL, 0.3 - ((u * L[0] + v * L[1]) / d) * 0.28, x, y);
      let under = null;
      for (const [dir, to, w0, w1] of hands.toReversed()) {
        const along = u * dir[0] + v * dir[1], across = Math.abs(u * -dir[1] + v * dir[0]), k = (along - from) / (to - from);
        if (along < 0 || k > 1.2) continue;
        const wide = mix(w0, w1, clamp(k));
        if (k <= 1 && across < wide) return mix3([84, 78, 104], WHITE[3], clamp(0.3 + e.lamp * 0.7));
        if (across < wide + 1.1) under = LINE;
      }
      if (under) return under;
      const part = (((Math.atan2(u, -v) - q.roll * RAD) / TAU) * 12 + 36.5) % 12, n = Math.floor(part), off = Math.abs(part - n - 0.5) * d * 0.5236, long = n % 3 === 0;
      if (d > DIAL - (long ? 4.6 : 3.2) && off < (n === 0 ? 1.9 : long ? 1 : 0.8) && !(n === 0 && off < 0.6)) return g.tone(WHITE, (n === sec ? 0.08 : long ? 0.6 : 0.42) * e.lamp + 0.04, x, y, 0);
      const c = g.tone(DARK, 0.2 - (v / DIAL) * 0.05, x, y, 0.45), near = Math.round(clamp(1 - (d - G) / 6) ** 2 * e.glow * e.on * 2.7) / 6;
      return c.map((n, i) => n + [230, 40, 26][i] * near * 0.45);
    },
  });
  const cos = Math.sqrt(1 - Math.min(0.9, look[0] ** 2 + look[1] ** 2)), m = Math.hypot(...look) || 1, n = [look[0] / m, look[1] / m];
  for (const a of [0.8, 2.35, 3.95, 5.5]) {
    const [u, v] = [Math.cos(a) * 25.8 * Z, Math.sin(a) * 25.8 * Z], k = (u * n[0] + v * n[1]) * (cos - 1), [x, y] = [Math.round(cx + look[0] + u + n[0] * k - 0.5), Math.round(cy + look[1] + v + n[1] * k - 0.5)];
    g.put(x, y, LINE); g.put(x - 1, y - 1, STEEL[7]);
  }
  g.glow(cx, cy, 38 * Z, [255, 52, 34], e.glow * clamp(e.on) * flick * 0.2, 0.5);
}
const mix3 = (a, b, k) => a.map((n, i) => mix(n, b[i], k));

// ---------------------------------------------------------------- DRAW: flat
const TONES = {
  dark: { arm: "#5a4c97", joint: "#8375bd", dot: "#f5f2ff", ring: "#8375bd", dial: "#161130", mark: "#9184c9", hand: "#f5f2ff", glass: "#2c0c16", eye: "#ff4d48", hot: "#ffd9cc", rail: "#4b3f80", hole: "#0b0818", line: "#3b3167" },
  light: { arm: "#9a88dc", joint: "#6d57c4", dot: "#ffffff", ring: "#6d57c4", dial: "#ffffff", mark: "#a593e2", hand: "#1f1740", glass: "#3a0f1a", eye: "#ff4d48", hot: "#ffe2d8", rail: "#b5a5ea", hole: "#8474c4", line: "#c6b9ee" },
};
/** the same eye, as shapes */
function eyeSvg(e, t, G, c, roll) {
  if (e.on < 0.02) return "";
  const s = eyeShape(e), n = (v) => (v * G).toFixed(2), tc = Math.cos(roll), ts = Math.sin(roll), P = ([x, y]) => `${n(x * tc - y * ts + s.cx + slip(e, y, t))} ${n(x * ts + y * tc + s.cy)}`, w = mix(2.5, 2, e.soft), runs = [];
  const stroke = (d, o) => `<path d="${d}" fill="none" stroke="${c.eye}" stroke-linecap="round" stroke-linejoin="round" stroke-width="${(w * 2.7).toFixed(2)}" opacity="${(o * 0.2).toFixed(2)}"/><path d="${d}" fill="none" stroke="${e.soft > 0.5 ? c.eye : "#ff7a68"}" stroke-linecap="round" stroke-linejoin="round" stroke-width="${w.toFixed(2)}" opacity="${o.toFixed(2)}"/>`;
  const lit = clamp(e.glow * 1.1) * flicker(e, t) * Math.min(1, e.on * 5), N = 44; let run = null, o = "";
  for (let i = 0; i <= N; i++) {
    if (!i) run = null;
    const b = -s.half + (2 * s.half * i) / N, r = s.r + ripple(e, b, t), at = (2 * i) / N - 1, p = [mix(Math.sin(b) * r, at * PEAK.wide, s.peak), mix(-Math.cos(b) * r, (Math.abs(at) - 1) * PEAK.high + s.r - r, s.peak)], hid = p[1] < s.top + e.tilt * p[0] * s.lidT || p[1] > s.low;
    if (hid) run = null; else { if (!run) runs.push((run = [])); run.push([p, b]); }
  }
  for (const line of runs) {
    if (e.sweep > 0.03) for (let i = 1; i < line.length; i++) o += `<path d="M${P(line[i - 1][0])}L${P(line[i][0])}" stroke="${c.eye}" stroke-width="${w}" stroke-linecap="round" opacity="${clamp(lit * swept(e, line[i][1], t)).toFixed(2)}"/>`;
    else if (line.length > 1) o += stroke("M" + line.map((q) => P(q[0])).join("L"), lit);
  }
  const chord = (l) => Math.sqrt(Math.max(0.0001, s.r * s.r - l * l)) * s.wide;
  for (const [y, k, tilt] of [[s.top, s.lidT, e.tilt * s.lidT], [s.low, s.lidL, 0]]) if (k > 0.1) { const x = chord(y); o += stroke(`M${P([-x, y - tilt * x])}L${P([x, y + tilt * x])}`, lit * k); }
  const ry = Math.min(e.core, Math.max(0, -s.top), Math.max(0, s.low)), core = lit * (1 - e.smile) * mix(1, 0.6, e.sweep);
  if (core > 0.03 && ry > 0.01) { const [x, y] = [n(s.cx + slip(e, 0, t)), n(s.cy)]; o += `<ellipse cx="${x}" cy="${y}" rx="${n(e.core * 1.9)}" ry="${n(ry * 1.9)}" fill="${c.eye}" opacity="${(core * 0.3).toFixed(2)}"/><ellipse cx="${x}" cy="${y}" rx="${n(e.core)}" ry="${n(ry)}" fill="${c.hot}" opacity="${core.toFixed(2)}"/>`; }
  return o;
}
function drawFlat(rig, theme) {
  const c = TONES[theme], { shown: q, eye: e, glass: G, t } = rig, f = forward(q), n = (v) => v.toFixed(2), P = (a) => `${n(a[0])} ${n(a[1])}`;
  const side = Math.sin(q.e * RAD) < 0 ? 1 : -1, top = q.rail - 10, line = (d, col, w, more = "") => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
  const hose = (a, b, len, s, w) => line("M" + hang(a, b, len, s, rig.drag).map(P).join("L"), c.line, w);
  let o = q.rail > 0 ? `<rect x="-2" y="${n(top)}" width="${rig.w + 4}" height="5" fill="${c.rail}"/>` : "";
  const hx = rig.hatchX, hy = q.frame - 11;
  if (q.frame > 0) o += `<rect x="${n(hx - 44)}" y="${n(hy - 6)}" width="88" height="15" rx="4" fill="${c.rail}"/><rect x="${n(hx - 36)}" y="${n(hy - 6)}" width="72" height="15" fill="${c.hole}"/>`;
  let flaps = "";
  if (q.frame > 0) for (const s of [-1, 1]) { const b = (s < 0 ? q.hatch : 180 - q.hatch) * RAD, h = [hx + s * 36, hy + 9]; flaps += line(`M${P(h)}L${n(h[0] + Math.cos(b) * 34)} ${n(h[1] + Math.sin(b) * 34)}`, c.joint, 4.5); }
  if (q.up > -2) o += flaps;
  const [fx, fy] = f.foot;
  o += hose([fx - 5 * side, fy], [f.wrist[0] - 4 * side, f.wrist[1]], 98, -side, 3);
  // four tubes, one in the other
  for (let i = 0; i < 4; i++) { const w = [8, 6.4, 4.8, 3.4][i], [a, b] = [(fy * i) / 4, (fy * (i + 1)) / 4]; if (fy > 0) o += `<rect x="${n(fx - w / 2)}" y="${n(a - 1)}" width="${w}" height="${n(b - a + 1)}" fill="${i === 3 ? c.arm : c.rail}"/>` + (i < 3 && fy > 50 ? `<rect x="${n(fx - w / 2 - 1)}" y="${n(b - 3)}" width="${w + 2}" height="3" rx="1" fill="${c.arm}"/>` : ""); }
  o += `<rect x="${n(fx - 14)}" y="${n(3 + q.up)}" width="28" height="12" rx="4" fill="${c.joint}"/>` + line(`M${P(f.foot)}L${P(f.elbow)}L${P(f.wrist)}`, c.arm, 9);
  for (const j of [f.foot, f.elbow]) o += `<circle cx="${n(j[0])}" cy="${n(j[1])}" r="6" fill="${c.joint}"/><circle cx="${n(j[0])}" cy="${n(j[1])}" r="2.2" fill="${c.dot}"/>`;
  // the head: a drum behind, the dial in front, squeezed along its lean
  const g = [q.gx, q.gy], [x, y] = f.head, tilt = Math.hypot(...g), cos = Math.sqrt(1 - Math.min(0.9, tilt * tilt)), a = Math.atan2(g[1], g[0]) / RAD, squeeze = (k) => `rotate(${n(a)}) scale(${n(1 - (1 - cos) * k)} 1) rotate(${n(-a)})`;
  o += line(`M${P(f.wrist)}L${n(x - g[0] * 9)} ${n(y - g[1] * 9)}`, c.arm, 26) + `<g transform="translate(${n(x - g[0] * 9)} ${n(y - g[1] * 9)}) ${squeeze(1)} scale(${n(q.z)})"><circle r="${R - 1}" fill="${c.arm}"/></g>`;
  let d = `<circle r="${R}" fill="${c.ring}"/><circle r="${R - 2.6}" fill="${c.dial}"/>`;
  const from = G + 2.6, band = R - 2.6 - from;
  for (let i = 0; i < 12; i++) d += `<circle cx="${n(Math.sin((i * 30 + q.roll) * RAD) * (R - 5))}" cy="${n(-Math.cos((i * 30 + q.roll) * RAD) * (R - 5))}" r="${i === 0 ? 2 : i % 3 ? 0.8 : 1.4}" fill="${c.mark}" opacity="${n(0.3 + 0.7 * e.lamp)}"/>`;
  for (const [deg, a, b, w] of [[rig.minute, from, R - 4.4, 2.3], [rig.hour, from + 1, from + band * 0.5, 5.4]]) { const v = onDial(deg, g); d += line(`M${n(v[0] * a)} ${n(v[1] * a)}L${n(v[0] * b)} ${n(v[1] * b)}`, c.hand, w); }
  d += `<circle r="${n(G + 0.9)}" fill="${c.ring}"/><circle r="${n(G)}" fill="${c.glass}"/>${eyeSvg(e, t, G, c, q.roll * RAD)}<path d="M${n(-G * 0.72)} ${n(-G * 0.3)}A${n(G * 0.78)} ${n(G * 0.78)} 0 0 1 ${n(-G * 0.3)} ${n(-G * 0.72)}" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".22"/>`;
  o += `<g transform="translate(${n(x)} ${n(y)}) ${squeeze(1)} scale(${n(q.z)})">${d}</g>`;
  if (q.up <= -2) o += flaps;
  return o;
}
