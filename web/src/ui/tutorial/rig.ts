import {
  BONE,
  HEAD,
  RAD,
  aimAt,
  around,
  clamp,
  forward,
  middle,
  mix,
  restPose,
  shared,
  solve,
  wristOf,
  type Box,
  type Joints,
  type Pose,
  type Vec,
} from "$lib/robotArm";
import { MOODS, type Eye, type Mood, type RobotLook } from "$theme/art/robot";

/**
 * How the tutorial's robot moves (D116): a queue of short moves, one after the other, in which all
 * joints start and stop together. Over that, and never in its way: its breath, blinking, what its eye
 * does with the pointer, and how it takes it when you touch it. Knows nothing of the tutorial (acts.ts).
 */
const MOST: Readonly<Record<keyof Joints, number>> = {
  // the most a joint does in a second: pixels, degrees, leans
  x: 640,
  sy: 640,
  s: 330,
  e: 430,
  gx: 3.4,
  gy: 3.4,
  z: 1.7,
  roll: 190,
  up: 330,
  rail: 70,
  frame: 75,
  hatch: 520,
};
/** its clock's hands, in degrees a second */
const HAND = 560;
/** how fast the eye changes, a second: changes are drawn, not cut */
const EYE_RATE: Readonly<Record<keyof Eye, number>> = {
  r: 1.9,
  core: 0.9,
  glow: 4,
  soft: 5,
  top: 8,
  low: 8,
  tilt: 4,
  smile: 7,
  peak: 6,
  sweep: 5,
  dx: 7.5,
  dy: 7.5,
  wave: 9,
  on: 2.6,
  glitch: 3,
  lamp: 5,
  lids: 999,
};
/** how it takes an interest in the pointer: chances, and times in seconds */
const MIND = {
  starts: 0.7,
  fast: 0.5,
  near: 0.8,
  chance: 0.5,
  every: [4, 9],
  delay: [0.13, 0.32],
  stays: [0.6, 2.1],
  rest: [1.6, 5],
  still: 0.75,
  /** further than this its eye jumps after it, closer it goes along */
  jump: 34,
  between: [0.1, 0.22],
  miss: 9,
  blink: 0.4,
} as const;
/** out of sight, up in the ceiling */
const HIDDEN = -170;

/** an even speed, with a short start and stop */
const gentle = (k: number): number => {
  const a = 0.26;
  const v = 1 / (1 - a);
  if (k < a) return (v * k * k) / (2 * a);
  return k > 1 - a ? 1 - (v * (1 - k) ** 2) / (2 * a) : v * (k - a / 2);
};
const some = ([a, b]: readonly [number, number]) => a + Math.random() * (b - a);
const pick = <T>(of: readonly T[]): T | undefined => of[Math.floor(Math.random() * of.length)];
/** the way from one point to another, and how far it is */
const between = (a: Vec, b: Vec): { to: Vec; far: number } => {
  const [x, y] = [b[0] - a[0], b[1] - a[1]];
  const far = Math.hypot(x, y);
  return { to: far < 0.01 ? [0, 0] : [x / far, y / far], far };
};

/** something it does: `start` gives what runs on every frame until it says it is done */
export interface Job {
  readonly start: (rig: Rig) => (time: number) => boolean;
}
export type Jobs = Job | readonly Jobs[];
interface How {
  /** parts of its full speed */
  readonly pace?: number;
  /** seconds, at least */
  readonly least?: number;
  /** without a soft start and stop */
  readonly even?: boolean;
  /** faster and faster */
  readonly pulled?: boolean;
}
/** where the clock's hands are: the real time, at the thing, a cheer, hanging down, or a time */
export type Hands = "time" | "point" | "up" | "down" | "off" | readonly [hour: number, minute: number];

/** on top of its pose, for a moment */
interface Over {
  hx: number;
  hy: number;
  gx: number;
  gy: number;
  z: number;
  roll: number;
}
const NONE: Readonly<Over> = { hx: 0, hy: 0, gx: 0, gy: 0, z: 0, roll: 0 };
const OVER_RATE: Readonly<Over> = { hx: 150, hy: 150, gx: 4.6, gy: 4.6, z: 2, roll: 260 };
const OVER_KEYS = ["hx", "hy", "gx", "gy", "z", "roll"] as const;

/** a moment of a reaction */
interface Take {
  readonly for: number;
  readonly mood?: Mood;
  /** null: at you */
  readonly gaze?: Vec | null;
  readonly off?: Partial<Over>;
  readonly hands?: Hands;
  readonly blink?: number;
  readonly glitch?: number;
  /** the hands run round this long */
  readonly wind?: number;
  /** its eye goes round and round */
  readonly swirl?: boolean;
}
const TOUCHED = ["glad", "squint", "spin", "stare", "cross", "puzzled", "dizzy"] as const;
type Touched = (typeof TOUCHED)[number];

export class Rig {
  t = Math.random() * 9;
  /** it is there, or on its way in */
  here = false;
  mood: Mood = "rest";
  hands: Hands = "time";
  /** where it looks; null: at you */
  gaze: Vec | null = null;
  /** what it points at */
  aim: Box | null = null;
  /** never covered by a reaction */
  guard: readonly Box[] = [];
  /** 0..1, how loud its word is */
  voice = 0;
  pose: Pose;
  /** runs backwards or forwards for so many seconds */
  wind: { left: number; way: number } = { left: 0, way: 1 };
  readonly q: Joints;
  readonly eye: Eye;

  #shown: Readonly<Joints>;
  #todo: Job[] = [];
  #now: { run: (time: number) => boolean; t: number } | null = null;
  #rush = 1;
  #on = 0;
  #hour = 0;
  #minute = 0;
  /** once all the way round, for the fun of it */
  #spin = 0;
  #hatchX: number;
  /** a saucer's light on it: now, and what it goes to */
  #beam = 0;
  #lit = 0;
  /** its eye runs along the lines of a text */
  #skims = false;
  #drag: [number, number] = [0, 0];
  #was: Vec | null = null;
  #blinkIn = 2;
  #blinkAt = 9;
  #blinks = 1;
  /** until then its eye belongs to what it is doing */
  #mine = 0;
  /** seconds until it does something out of boredom, and how long it has waited */
  #calm = 3;
  #waited = 0;
  #whim = "";
  #quiet = 0;
  #over: Over = { ...NONE };
  #re: { readonly list: readonly Take[]; i: number; t: number } | null = null;
  #takes: Take | null = null;
  #noticed = -9;
  #touched: Touched | null = null;
  #mouse: Vec | null = null;
  #mind = {
    on: false,
    from: 0,
    to: 0,
    next: 0,
    at: null as Vec | null,
    miss: [0, 0] as Vec,
    /** when it may look again, by itself too */
    ready: 0,
    random: 5,
    way: 0,
    pace: 0,
    stood: 9,
    far: 999,
    close: false,
    keen: -9,
  };

  constructor(
    public w: number,
    public h: number,
    /** animations off: everything is there at once */
    public still: boolean,
  ) {
    this.pose = restPose(w / 2);
    this.#hatchX = w / 2;
    this.q = { ...solve(this.pose), up: HIDDEN, rail: 0, frame: 0, hatch: 0 };
    this.#shown = this.q;
    this.eye = { ...MOODS.rest, dx: 0, dy: 0, wave: 0, on: 0, glitch: 0, lamp: 0, lids: 0 };
  }

  get look(): RobotLook {
    return {
      joints: this.#shown,
      eye: this.eye,
      hour: this.#hour,
      minute: this.#minute,
      t: this.t,
      hatchX: this.#hatchX,
      drag: this.#drag,
      beam: this.#beam,
    };
  }
  get head(): Vec {
    return forward(this.#shown).head;
  }
  get busy(): boolean {
    return this.#now !== null || this.#todo.length > 0;
  }
  /** nothing of it is on the screen */
  get gone(): boolean {
    return !this.here && !this.busy;
  }

  /** the screen has another size: it hangs where it did, as far as that is still on it */
  resize(w: number, h: number): void {
    const by = clamp((this.q.x * w) / this.w, 20, w - 20) - this.q.x;
    this.q.x += by;
    this.#hatchX += by;
    this.pose = { ...this.pose, x: this.pose.x + by, hx: this.pose.hx + by };
    [this.w, this.h] = [w, h];
  }

  // ---------------------------------------------------------------- what it can do
  add(...jobs: Jobs[]): this {
    const put = (job: Jobs) => {
      if ("start" in job) this.#todo.push(job);
      else job.forEach(put);
    };
    jobs.forEach(put);
    return this;
  }
  /** before what it was about to do */
  first(jobs: Jobs): void {
    const later = this.#todo;
    this.#todo = [];
    this.add(jobs);
    this.#todo.push(...later);
  }
  /** drops what it was about to do; its joints stay as they are */
  stop(): this {
    this.#todo = [];
    this.#now = null;
    this.#rush = 1;
    this.#skims = false;
    return this;
  }
  do(f: (rig: Rig) => void): Job {
    return {
      start: (rig) => {
        f(rig);
        return () => true;
      },
    };
  }
  wait(time: number): Job {
    return { start: () => (t) => t >= time };
  }
  /** all joints start and stop together; the slowest one sets the time */
  go(
    to: Partial<Joints> | ((rig: Rig) => Partial<Joints>),
    { pace = 1, least = 0.12, even = false, pulled = false }: How = {},
  ): Job {
    return {
      start: (rig) => {
        const goal = typeof to === "function" ? to(rig) : to;
        const moves = (Object.keys(goal) as (keyof Joints)[]).map((joint) => {
          const from = rig.q[joint];
          return { joint, from, to: goal[joint] ?? from };
        });
        const slowest = Math.max(0, ...moves.map((m) => Math.abs(m.to - m.from) / (MOST[m.joint] * pace)));
        const time = Math.max(least, even ? slowest : slowest * 1.36);
        return (t) => {
          const k = Math.min(1, t / time);
          for (const m of moves) rig.q[m.joint] = mix(m.from, m.to, pulled ? k ** 2.4 : even ? k : gentle(k));
          return k >= 1;
        };
      },
    };
  }
  /** into another pose, which it keeps */
  to(pose: Pose | ((rig: Rig) => Pose), how?: How): Jobs {
    return [
      this.do((rig) => {
        rig.pose = typeof pose === "function" ? pose(rig) : pose;
      }),
      this.back(how),
    ];
  }
  /** a little away from the pose it has, which it goes back to */
  off(change: (pose: Pose, rig: Rig) => Partial<Pose>, how?: How): Job {
    return this.go((rig) => solve({ ...rig.pose, ...change(rig.pose, rig) }), how);
  }
  back(how?: How): Job {
    return this.go((rig) => solve(rig.pose), how);
  }
  feel(mood: Mood): Job {
    return this.do((rig) => {
      rig.mood = mood;
    });
  }
  show(hands: Hands): Job {
    return this.do((rig) => {
      rig.hands = hands;
    });
  }
  /** the eye goes there first (null: to you), and stays a moment whatever the pointer does */
  gazeAt(at: Vec | null | ((rig: Rig) => Vec | null), wait = 0.13, keep = 0.7): Jobs {
    return [
      this.do((rig) => {
        rig.gaze = typeof at === "function" ? at(rig) : at;
        rig.#mine = rig.t + wait + keep;
        rig.#mind.on = false;
      }),
      this.wait(wait),
    ];
  }
  /** and the head follows, a little */
  turned(at: Vec | (() => Vec | null), much: number, how: How = {}): Job {
    return this.off(
      ({ hx, hy }) => {
        const { to } = between([hx, hy], (typeof at === "function" ? at() : at) ?? [hx, hy]);
        return { gx: to[0] * much, gy: to[1] * much };
      },
      { least: 0.24, pace: 0.5, ...how },
    );
  }
  /** points at it from there: calmly. `tap` is only for what really matters */
  point(target: Box, from: Pose, least = 0.46): Jobs {
    return [
      this.gazeAt(middle(target), 0.17, 1.1),
      this.do((rig) => {
        rig.aim = target;
        rig.hands = "point";
      }),
      this.to(from, { least, pace: 0.55 }),
    ];
  }
  #way(): Vec {
    const h: Vec = [this.pose.hx, this.pose.hy];
    return this.aim ? between(h, aimAt(this.aim, ...h)).to : [0, 1];
  }
  tap(n = 2): Jobs {
    const by = (k: number) =>
      this.off(
        ({ hx, hy }, rig) => {
          const [x, y] = rig.#way();
          return { hx: hx + x * k, hy: hy + y * k };
        },
        { least: 0.1 },
      );
    return [...Array.from({ length: n }, () => [by(6.5), by(-4)]), this.back()];
  }
  nod(): Jobs {
    return [
      this.off(({ gy, hy }) => ({ gy: Math.min(0.78, gy + 0.42), hy: hy + 5 }), { pace: 0.8 }),
      this.back({ pace: 0.8 }),
    ];
  }
  /** no, no */
  shake(): Jobs {
    return [
      ...[-1, 1, -1].map((k) =>
        this.off(({ gx, hx }) => ({ gx: clamp(gx + k * 0.55, -0.75, 0.75), hx: hx + k * 4 })),
      ),
      this.back(),
    ];
  }
  /** skims through a text there, line by line, and likes it less and less */
  skim(at: () => Vec | null): Jobs {
    if (this.still) return [];
    const lines: readonly Mood[] = ["focus", "focus", "narrow", "narrow", "narrow", "wide", "wide"];
    // (the eye alone goes over the lines: seen from here the whole text is in one direction)
    const eye = (x: number, y: number, wait: number) =>
      this.gazeAt((rig) => {
        const { gx, gy } = rig.#shown;
        return [rig.head[0] + (gx * 0.55 + x) * 46, rig.head[1] + (gy * 0.55 + y) * 46];
      }, wait);
    const closer = (by: number) =>
      this.off(({ z }) => ({ ...this.#leaned(at(), by), z: (z ?? 1) + by * 0.01 }), {
        pace: 0.9,
        least: 0.16,
      });
    return [
      this.do((rig) => {
        rig.#skims = true;
      }),
      this.turned(at, 0.5, { pace: 0.9, least: 0.16 }),
      lines.map((mood, i) => {
        const y = -0.5 + (i / (lines.length - 1)) * 1.1;
        return [
          this.feel(mood),
          eye(-1, y, 0.06),
          // closer where it gets odd, and then away from it
          i === 2 ? closer(7) : i === 5 ? [this.show("down"), closer(-9)] : [],
          eye(1, y, 0.13),
        ];
      }),
      this.do((rig) => {
        rig.#skims = false;
      }),
    ];
  }
  /** still turned to it, but that much closer */
  #leaned(at: Vec | null, by: number): Partial<Pose> {
    const { hx, hy } = this.pose;
    const { to } = between([hx, hy], at ?? [hx, hy]);
    return { hx: hx + to[0] * by, hy: hy + to[1] * by, gx: to[0] * 0.6, gy: to[1] * 0.6 };
  }
  /** its head to one side: it does not quite get it */
  puzzled(side = 1, time = 0.9): Jobs {
    return [
      this.off(
        ({ hx, gx, gy }) => ({
          roll: side * 26,
          hx: hx + side * 5,
          gx: clamp(gx + side * 0.3, -0.8, 0.8),
          gy: gy * 0.6 + 0.1,
        }),
        { pace: 0.6, least: 0.3 },
      ),
      this.wait(time),
      this.back({ pace: 0.6, least: 0.3 }),
    ];
  }
  #atYou(): Job {
    return this.off(() => ({ gx: 0.05, gy: 0.12 }), { pace: 0.32, least: 0.34 });
  }
  /** at you, the head a moment later; and back at the thing the same way */
  glance(time = 0.8): Jobs {
    return [this.gazeAt(null, 0.24), this.#atYou(), this.wait(time), this.again()];
  }
  again(): Jobs {
    return [
      this.gazeAt((rig) => (rig.aim ? middle(rig.aim) : null), 0.2, 0.4),
      this.back({ pace: 0.32, least: 0.34 }),
    ];
  }

  // ---------------------------------------------------------------- out of boredom
  /** it can wait: a hand runs round on its screen */
  #patient(): Jobs {
    const { mood } = this;
    return [
      this.gazeAt(null, 0.24, 2.6),
      this.#atYou(),
      this.feel("think"),
      this.wait(2.6),
      this.feel(mood),
      this.wait(0.25),
      this.again(),
    ];
  }
  #lookRound(): Jobs {
    const to = (s: number) => [
      this.gazeAt(({ pose }) => [pose.hx + s * 90, pose.hy + 14], 0.22),
      this.off(({ hx }) => ({ gx: s * 0.72, gy: 0.14, hx: hx + s * 3 }), { pace: 0.45, least: 0.3 }),
      this.wait(0.7),
    ];
    return [to(-1), to(1), this.gazeAt(null, 0.2), this.back({ pace: 0.45, least: 0.3 })];
  }
  /** looks at its own hands, one and then the other */
  #checkTime(): Jobs {
    const at = (hand: () => number) =>
      this.gazeAt(
        (rig) => {
          const [x, y] = rig.head;
          return [x + Math.sin(hand() * RAD) * 60, y - Math.cos(hand() * RAD) * 60];
        },
        0.52,
        0.1,
      );
    return [this.show("time"), at(() => this.#hour), at(() => this.#minute), this.gazeAt(null, 0.1)];
  }
  /** up, at what it hangs from */
  #above(): Jobs {
    return [
      this.gazeAt(({ pose }) => [pose.x + 30, 0], 0.24),
      this.off(({ hy }) => ({ gx: 0.25, gy: -0.62, hy: hy + 3 }), { pace: 0.45, least: 0.4 }),
      this.wait(1),
      this.gazeAt(null, 0.2),
      this.back({ pace: 0.45, least: 0.4 }),
    ];
  }
  /** the carriage moves over, the head stays where it is */
  #shift(): Jobs {
    return [
      this.do((rig) => {
        const x = clamp(rig.pose.x + (rig.pose.x > rig.w / 2 ? -16 : 16), 14, rig.w - 14);
        const [wx, wy] = wristOf(rig.pose);
        if (Math.hypot(wx - x, wy - rig.pose.sy) < BONE * 2 - 4) rig.pose = { ...rig.pose, x };
      }),
      this.back({ pace: 0.12 }),
    ];
  }
  #bored(): void {
    this.#calm = some([3.2, 6.6]);
    const pointing: Record<string, () => Jobs> = {
      glance: () => this.glance(),
      wink: () => this.do((rig) => rig.blink(2)),
      nothing: () => [],
    };
    const free: Record<string, () => Jobs> = {
      round: () => this.#lookRound(),
      time: () => this.#checkTime(),
      shift: () => this.#shift(),
      above: () => this.#above(),
      puzzled: () => this.puzzled(),
    };
    const all =
      this.#waited > 9 && this.#whim !== "patient"
        ? { patient: () => this.#patient() }
        : this.aim
          ? pointing
          : free;
    const [name, act] = pick(Object.entries(all).filter(([other]) => other !== this.#whim)) ?? [];
    this.#whim = name ?? "";
    if (act) this.add(act());
  }

  // ---------------------------------------------------------------- in and out
  /** its picture is on */
  #wake(): Job {
    return this.do((rig) => {
      rig.#on = 1;
      rig.mood = "rest";
      rig.gaze = null;
      rig.hands = "time";
      rig.#spin = 0.45;
    });
  }
  /** out of a hatch in the ceiling, at `x`: it sees you, and comes down. From wherever it is, if it was leaving */
  enter(x: number): this {
    this.stop();
    this.aim = this.#re = null;
    this.guard = [];
    this.here = true;
    this.#waited = 0;
    this.#mine = this.t + 1.6;
    const away = this.q.up < HIDDEN + 20;
    const at = away ? x : clamp(this.q.x, 20, this.w - 20);
    this.pose = restPose(at);
    if (this.still) {
      Object.assign(this.q, solve(this.pose), { up: 0, rail: 10, frame: 0, hatch: 0 });
      return this.add(this.#wake());
    }
    if (!away)
      return this.add(
        this.#wake(),
        this.go((rig) => ({ ...solve(rig.pose), up: 0, rail: 10 })),
        this.go({ frame: 0, hatch: 0 }, { even: true }),
      );
    Object.assign(this.q, solve(this.pose));
    this.#hatchX = at;
    return this.add(
      this.go({ rail: 10, frame: 11 }, { even: true }),
      this.go({ hatch: 90 }, { even: true }),
      // its head first, already on and looking at you, then the rest of it
      this.#wake(),
      this.go({ up: -54 }),
      this.feel("keen"),
      this.wait(0.12),
      this.go({ up: 0 }),
      this.do((rig) => {
        rig.#mine = rig.t;
      }),
      this.go({ frame: 0, hatch: 0 }, { even: true }),
      this.feel("rest"),
    );
  }
  /** back up the way it came, a little quicker */
  leave(): this {
    if (!this.here) return this;
    this.stop();
    this.here = false;
    this.aim = this.#re = this.gaze = null;
    this.guard = [];
    this.hands = "time";
    this.mood = "rest";
    if (this.still) {
      Object.assign(this.q, { up: HIDDEN, rail: 0, frame: 0, hatch: 0 });
      this.#on = 0;
      return this;
    }
    const down = this.q.up > -25;
    this.pose = restPose(clamp(this.q.x, 48, this.w - 48));
    if (this.q.frame < 0.01) this.#hatchX = this.pose.x;
    this.#rush = 1.4;
    const bye = [this.go({ up: -54 }), this.feel("rest"), this.do((rig) => rig.blink()), this.wait(0.16)];
    return this.add(
      this.feel("keen"),
      this.back(),
      this.go({ frame: 11, rail: 10, hatch: 90 }),
      down ? bye : [],
      this.do((rig) => {
        rig.#on = 0;
        rig.hands = "off";
      }),
      this.go({ up: HIDDEN }),
      this.go({ hatch: 0 }, { even: true }),
      this.go({ frame: 0, rail: 0 }, { even: true }),
    );
  }

  /** a saucer's light takes hold of it, and up it goes, faster and faster */
  board(): this {
    if (!this.here) return this;
    if (this.still) return this.leave();
    this.stop();
    this.here = false;
    this.aim = this.#re = null;
    this.guard = [];
    this.gaze = [this.q.x, -300];
    this.mood = "wide";
    this.#lit = 1;
    const { x, sy } = this.pose;
    const side = Math.sign(this.pose.bend) || 1;
    return this.add(
      this.off(({ hy, gx }) => ({ hy: hy + 3, gx: gx * 0.4, gy: -0.45 }), { least: 0.3 }),
      this.wait(0.12),
      this.do((rig) => {
        rig.wind = { left: 9, way: 1 };
      }),
      // it loses its weight, and then its hold
      this.go({ ...solve({ x, sy, hx: x + 2 * side, hy: sy + 40, gx: 0, gy: -0.62, bend: side }), rail: 0 }),
      this.go({ up: -(sy + 110), roll: 26 * side }, { pulled: true, least: 0.55, pace: 2.2 }),
      this.do((rig) => {
        rig.#lit = rig.#on = 0;
        rig.wind = { left: 0, way: 1 };
      }),
      this.wait(0.2),
    );
  }

  // ---------------------------------------------------------------- when you come near it, or touch it
  #react(list: readonly Take[]): void {
    this.#re = { list, i: -1, t: 0 };
  }
  /** the pointer has just come over it: it draws back a little */
  notice(p: Vec): void {
    if (this.#re || this.still || !this.here || !this.#on || this.t - this.#noticed < 2.5) return;
    this.#noticed = this.t;
    const [x, y] = between(p, this.head).to;
    this.#react([
      { for: 0.24, blink: 1, gaze: p, off: { hx: x * 3, hy: y * 3, gx: -x * 0.12, gy: -y * 0.12 } },
      { for: 0.8, gaze: p },
    ]);
  }
  /** clicked: something, but not the same as the last time */
  poke(p: Vec): void {
    if (!this.here || !this.#on) return;
    const kind = pick(TOUCHED.filter((other) => other !== this.#touched));
    if (!kind) return;
    this.#touched = kind;
    this.#react(this.#takesIt(kind, p));
  }
  /** you did something else than it asked for: no */
  refuse(): void {
    if (this.#re || !this.here || !this.#on) return;
    this.#react([
      ...[-1, 1, -1].map((k) => ({
        for: 0.13,
        mood: "flat" as const,
        gaze: null,
        off: { gx: k * 0.5, hx: k * 4 },
      })),
      { for: 0.3, mood: "flat", gaze: null },
    ]);
  }
  #takesIt(kind: Touched, p: Vec): readonly Take[] {
    const [hx, hy] = this.head;
    const [x, y] = between(p, [hx, hy]).to;
    const away = (k: number, g: number) => ({ hx: x * k, hy: y * k, gx: x * g, gy: y * g });
    const side = hx < this.w / 2 ? 1 : -1;
    switch (kind) {
      case "glad":
        return [
          { for: 0.36, mood: "wide", gaze: p, off: away(5, 0.1) },
          { for: 1.1, mood: "joy", gaze: null },
        ];
      case "squint":
        return [
          { for: 0.5, mood: "shut", off: away(11, 0.42) },
          { for: 0.75, mood: "narrow", gaze: p, off: away(7, 0.1) },
          { for: 0.2, blink: 1, gaze: null },
        ];
      case "spin":
        return [
          { for: 0.62, mood: "wide", wind: 0.62, off: { hy: -3 } },
          ...[-1, 1, -1, 0.6].map((k) => ({
            for: 0.12,
            mood: "shut" as const,
            off: { gx: k * 0.5, hx: k * 3 },
          })),
          { for: 0.45, blink: 2, gaze: null },
        ];
      case "stare":
        return [
          { for: 0.3, gaze: p },
          { for: 1.15, gaze: p, mood: "flat", off: { gy: 0.1, roll: 9 } },
          { for: 0.22, mood: "shut" },
          { for: 0.4, mood: "flat", gaze: null },
        ];
      case "cross":
        return [
          { for: 0.3, mood: "cross", glitch: 0.9, gaze: p },
          { for: 1.1, mood: "cross", gaze: p, hands: "down", off: { z: 0.1, hy: 2 } },
        ];
      case "puzzled":
        return [
          { for: 0.3, mood: "wide", gaze: p, off: away(4, 0.1) },
          { for: 1.1, mood: "rest", gaze: null, off: { roll: side * 24, gx: side * 0.24, hx: side * 4 } },
          { for: 0.2, blink: 1, gaze: null },
        ];
      case "dizzy":
        return [
          { for: 1.1, mood: "rest", swirl: true, wind: 1.1, off: { gx: 0.2, hx: 2 } },
          {
            for: 1.2,
            mood: "flat",
            gaze: [hx + side * 200, hy - 60],
            hands: "down",
            off: { gx: side * 0.8, gy: -0.25, hx: side * 4 },
          },
          { for: 0.5, mood: "narrow", gaze: p, off: { gx: side * 0.3 } },
          { for: 0.25, mood: "shut" },
        ];
    }
  }

  // ---------------------------------------------------------------- the pointer
  /** only its eye follows, when it bothers to; the step's own looks and what you do to it come first */
  pointer(p: Vec | null): void {
    if (p && this.#mouse) this.#mind.way += between(this.#mouse, p).far;
    this.#mouse = p;
  }
  /** a tap elsewhere, where there is no pointer */
  tapped(p: Vec): void {
    if (this.still) return;
    this.#mouse = p;
    this.#follow(0.75);
  }
  #follow(time: number): void {
    const m = this.#mind;
    if (m.on) return;
    const from = this.t + some(MIND.delay);
    Object.assign(m, { on: true, from, to: from + time, next: 0, at: null });
  }
  #wonder(dt: number): void {
    const m = this.#mind;
    const { t } = this;
    const mouse = this.#mouse;
    if (!mouse || this.still || !this.here || !this.#on) {
      m.on = false;
      return;
    }
    const pace = m.way / Math.max(dt, 0.001);
    const [was, stood] = [m.pace, m.stood];
    m.way = 0;
    m.pace += (pace - m.pace) * Math.min(1, dt * 10);
    m.stood = pace > 6 ? 0 : m.stood + dt;
    const { far } = between(this.head, mouse);
    const free = t > this.#mine && !this.#re;
    // you are nearly there: that it does not want to miss
    const close = this.aim !== null && between(aimAt(this.aim, ...mouse), mouse).far < 26;
    if (close && !m.close && free && t - m.keen > 5) {
      m.keen = t;
      m.on = false;
      this.#follow(1.2);
    }
    m.close = close;
    if (!m.on && free && t > m.ready) {
      let chance = 0;
      if (stood > 0.5 && m.stood === 0) chance = far < 75 ? MIND.near : MIND.starts;
      else if (was < 420 && m.pace >= 420) chance = MIND.fast;
      else if (far < 60 && m.far >= 60) chance = MIND.near;
      else if (t > m.random) {
        chance = MIND.chance;
        m.random = t + some(MIND.every);
      }
      if (chance > 0) {
        if (Math.random() < chance) this.#follow(mix(MIND.stays[0], MIND.stays[1], Math.random() ** 1.4));
        else m.ready = t + some([0.5, 1.4]);
      }
    }
    m.far = far;
    if (!m.on) return;
    if (!free || t > m.to || (m.at && m.stood > MIND.still && t - m.from > 0.5)) {
      m.on = false;
      m.ready = t + some(MIND.rest);
      if (m.at && Math.random() < MIND.blink) this.blink();
      return;
    }
    if (t < m.from) return;
    const missing = (): Vec => [some([-1, 1]) * MIND.miss, some([-1, 1]) * MIND.miss];
    if (!m.at) {
      m.at = mouse;
      m.miss = missing();
    }
    const off: Vec = [mouse[0] + m.miss[0] - m.at[0], mouse[1] + m.miss[1] - m.at[1]];
    let k = 0;
    // far behind: a jump, nearly there; close: it goes along
    if (Math.hypot(...off) <= MIND.jump) {
      m.next = 0;
      k = Math.min(1, dt * 5);
    } else if (m.next === 0) m.next = t + some(MIND.between);
    else if (t > m.next) {
      m.next = 0;
      m.miss = missing();
      k = 0.9;
    }
    m.at = [m.at[0] + off[0] * k, m.at[1] + off[1] * k];
  }

  // ---------------------------------------------------------------- every frame
  step(dt: number): void {
    this.t += dt;
    this.#beam += clamp(this.#lit - this.#beam, -dt * 5, dt * 4);
    let left = this.still ? 1e3 : dt;
    for (let n = 0; n < 90; n++) {
      if (!this.#now) {
        const job = this.#todo.shift();
        if (!job) break;
        this.#now = { run: job.start(this), t: 0 };
      }
      const now = this.#now;
      now.t += left * this.#rush;
      if (!now.run(now.t)) break;
      this.#now = null;
      if (!this.still) left = 0;
    }
    const idle = this.here && !this.busy && !this.still;
    if (idle) {
      this.#waited += dt;
      if (!this.#re && (this.#calm -= dt) < 0) this.#bored();
    } else this.#calm = Math.max(this.#calm, 2.4);
    this.#wonder(dt);
    this.#lay(dt, idle);
    this.#see(dt);
    this.#turnHands(dt);
  }
  /** it waits for you again: a new step */
  fresh(): void {
    this.#waited = 0;
  }
  /** over the pose lie its breath, and how it takes it when you touch it */
  #lay(dt: number, idle: boolean): void {
    const re = this.#re;
    let f: Take | null = null;
    if (re) {
      re.t += dt;
      for (let now = re.list[re.i]; re.i < 0 || (now && re.t >= now.for); now = re.list[re.i]) {
        if (now) re.t -= now.for;
        const next = re.list[++re.i];
        if (!next) break;
        if (next.blink) this.blink(next.blink);
        if (next.glitch && !this.still) this.eye.glitch = next.glitch;
        if (next.wind && !this.still) this.wind = { left: next.wind, way: 1 };
      }
      f = re.list[re.i] ?? null;
      if (!f) this.#re = null;
    }
    this.#takes = f;
    this.#quiet = clamp(this.#quiet + (idle && !f ? dt * 0.8 : -dt * 4));
    const at = forward(this.q).head;
    const to: Over = { ...NONE, ...(this.still ? null : f?.off) };
    if (f?.off) {
      // (never over the thing, its words, or what must be read)
      const covers = (k: number) =>
        this.guard.reduce(
          (sum, box) =>
            sum +
            shared(
              around(at[0] + to.hx * k, at[1] + to.hy * k, HEAD * (this.q.z + Math.max(0, to.z * k))),
              box,
            ),
          0,
        );
      const most = covers(0) + 1;
      let k = 1;
      while (k > 0.1 && covers(k) > most) k -= 0.2;
      k = Math.max(0, k);
      to.hx *= k;
      to.hy *= k;
      to.z *= k;
    }
    if (!this.still) {
      to.hy += Math.sin(this.t * 1.45) * 0.9 * this.#quiet;
      to.gy += Math.sin(this.t * 1.45 + 0.6) * 0.03 * this.#quiet;
    }
    if (idle && !f && this.#mind.on && this.#mind.at) {
      const [x, y] = between(at, this.#mind.at).to;
      to.gx += x * 0.08;
      to.gy += y * 0.06;
    }
    const o = this.#over;
    for (const n of OVER_KEYS) {
      const d = to[n] - o[n];
      const most = OVER_RATE[n] * dt;
      o[n] += this.still ? d : clamp(d * Math.min(1, dt * 17), -most, most);
    }
    let shown: Joints = this.q;
    if (OVER_KEYS.some((n) => Math.abs(o[n]) > 0.004)) {
      // (a straight arm cannot give way: the nearer to straight, the less it moves aside. The head still turns)
      const bent = Math.sin(this.q.e * RAD);
      const loose = Math.min(1, Math.abs(bent) / 0.4);
      const over = {
        gx: clamp(this.q.gx + o.gx, -0.85, 0.85),
        gy: clamp(this.q.gy + o.gy, -0.85, 0.85),
        z: this.q.z + o.z,
        roll: this.q.roll + o.roll,
      };
      shown = { ...this.q, ...over };
      if (loose > 0.02) {
        const [wx, wy] = forward(shown).head;
        const pose = {
          x: this.q.x,
          sy: this.q.sy,
          hx: mix(wx, at[0] + o.hx, loose),
          hy: mix(wy, at[1] + o.hy, loose) - this.q.up,
          bend: Math.sign(bent),
          ...over,
        };
        shown = { ...shown, ...solve(pose) };
      }
    }
    this.#shown = shown;
    // the hoses come after
    const now = forward(shown).head;
    const was = this.#was ?? now;
    const drag = Math.min(1, dt * 9);
    for (const i of [0, 1] as const)
      this.#drag[i] +=
        (clamp(((was[i] - now[i]) / Math.max(dt, 0.001)) * 0.045, -13, 13) - this.#drag[i]) * drag;
    this.#was = now;
  }
  #see(dt: number): void {
    const e = this.eye;
    const f = this.#takes;
    const m = this.#mind;
    const follows = m.on && m.at !== null && !f;
    const gaze = f?.gaze !== undefined ? f.gaze : follows ? m.at : this.gaze;
    const mood = f?.mood ?? (follows && m.close ? "keen" : this.mood);
    let [dx, dy] = [0, 0];
    if (f?.swirl && !this.still) [dx, dy] = [Math.cos(this.t * 11) * 0.75, Math.sin(this.t * 11) * 0.75];
    else if (gaze) {
      const { to, far } = between(this.head, gaze);
      const k = Math.min(1, far / 46);
      [dx, dy] = [to[0] * k - this.#shown.gx * 0.55, to[1] * k - this.#shown.gy * 0.55];
      const n = Math.max(1, Math.hypot(dx, dy));
      [dx, dy] = [dx / n, dy / n];
    }
    this.voice *= Math.exp(-dt * 6.5);
    const shape = MOODS[mood];
    // it blinks by itself, never on a beat, now and then twice
    if (this.#on && !this.still && (this.#blinkIn -= dt) < 0) this.blink(Math.random() < 0.2 ? 2 : 1);
    this.#blinkAt += dt;
    const lid = (t: number) =>
      t < 0 || t > 0.19 ? 0 : t < 0.06 ? t / 0.06 : t < 0.1 ? 1 : 1 - (t - 0.1) / 0.09;
    const lids =
      this.still || e.peak > 0.2
        ? 0
        : Math.max(lid(this.#blinkAt), this.#blinks > 1 ? lid(this.#blinkAt - 0.27) : 0);
    const want: Eye = {
      ...shape,
      r: shape.r + Math.sin(this.t * 1.45) * 0.02 * this.#quiet,
      glow: shape.glow + this.voice * 0.12,
      dx,
      dy,
      wave: this.still ? 0 : this.voice * (this.mood === "whisper" ? 0.55 : 1),
      on: this.#on,
      lamp: this.#on,
      glitch: 0,
      lids,
    };
    for (const k of Object.keys(want) as (keyof Eye)[]) {
      const quick = this.#skims && (k === "dx" || k === "dy") ? 2.2 : this.#on ? 1 : 1.5;
      const most = this.still ? Infinity : EYE_RATE[k] * dt * quick;
      e[k] += clamp(want[k] - e[k], -most, most);
    }
  }
  blink(n = 1): void {
    this.#blinkAt = 0;
    this.#blinks = n;
    this.#blinkIn = some([3, 7]);
  }
  #turnHands(dt: number): void {
    if (this.wind.left > 0) {
      this.wind.left -= dt;
      this.#hour += dt * 130 * this.wind.way;
      this.#minute += dt * 700 * this.wind.way;
      return;
    }
    const [hour, minute] = this.#handsAt(this.#takes?.hands ?? this.hands);
    const most = this.still ? 999 : HAND * (this.#spin > 0 ? 1.35 : 1) * dt;
    const turn = (from: number, to: number) => {
      const by = ((((to - from + 180) % 360) + 360) % 360) - 180;
      return from + clamp(this.#spin > 0 && by <= 0 ? by + 360 : by, -most, most);
    };
    this.#hour = turn(this.#hour, hour);
    this.#minute = turn(this.#minute, minute);
    this.#spin = Math.max(0, this.#spin - dt);
  }
  #handsAt(hands: Hands): readonly [hour: number, minute: number] {
    const now = new Date();
    const time = [((now.getHours() % 12) + now.getMinutes() / 60) * 30, now.getMinutes() * 6] as const;
    switch (hands) {
      case "time":
        return time;
      case "up":
        return [302, 58];
      case "down":
        return [242, 118];
      case "off":
        return [0, 0];
      case "point": {
        if (!this.aim) return time;
        const h = this.head;
        const [x, y] = between(h, aimAt(this.aim, ...h)).to;
        const a = Math.atan2(x, -y) / RAD;
        return [a, a];
      }
      default:
        return hands;
    }
  }
  /** it is there, at this point: the face as it is turned, and the housing behind it */
  hit(p: Vec, more = 0): boolean {
    // (also where it was before it drew back, so it does not slip away from under the pointer)
    return (
      this.#covers(this.#shown, p, more) || (this.#takes?.off !== undefined && this.#covers(this.q, p, more))
    );
  }
  #covers(q: Readonly<Joints>, [px, py]: Vec, more: number): boolean {
    const [x, y] = forward(q).head;
    const tilt = Math.hypot(q.gx, q.gy);
    const cos = Math.sqrt(1 - Math.min(0.9, tilt * tilt));
    const n: Vec = tilt > 0.01 ? [q.gx / tilt, q.gy / tilt] : [1, 0];
    const [dx, dy] = [px - x, py - y];
    const along = dx * n[0] + dy * n[1];
    const across = dy * n[0] - dx * n[1];
    if (Math.hypot(along / cos, across) < HEAD * q.z + more) return true;
    const deep = clamp(-along, 0, 24 * tilt * q.z);
    return Math.hypot(along + deep, across) < 17 * q.z + more;
  }
}
