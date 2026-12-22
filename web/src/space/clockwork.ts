import {
  Color,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  RingGeometry,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import { Post } from "$space/post";
import { Piece, SAUCER_RADIUS, setShipTime, turn, type Paint, type Rgb } from "$space/ships/kit";

/**
 * The machinery behind the wall (ui/WorksWindow.svelte), seen from straight in front. Wheels
 * face you, lie at 45 degrees or stand on edge: bevel gears lead the motion round every corner, and
 * everything that touches turns at the right speed for its teeth. x is right, z down, y towards you.
 */
const BRASS: Rgb = [0.66, 0.46, 0.2];
const STEEL: Rgb = [0.42, 0.42, 0.55];
const IRON: Rgb = [0.25, 0.23, 0.34];
const COPPER: Rgb = [0.58, 0.29, 0.18];

/** a tooth's size: gears made with the same one fit together */
const MODULE = 0.075;
const radius = (teeth: number) => (teeth * MODULE) / 2;
/** things further back get darker */
const far = ([r, g, b]: Rgb, y: number): Rgb => {
  const k = Math.min(1.05, Math.max(0.5, 1 + y * 0.17));
  return [r * k, g * k, b * k];
};

/** where a wheel is and how it lies: `axis` is its shaft, `x` and `z` span its face */
interface Frame {
  readonly at: Vector3;
  readonly x: Vector3;
  readonly axis: Vector3;
  readonly z: Vector3;
}
const facing = (x: number, y: number, z: number): Frame => ({
  at: new Vector3(x, y, z),
  x: new Vector3(1, 0, 0),
  axis: new Vector3(0, 1, 0),
  z: new Vector3(0, 0, 1),
});
interface Wheel extends Frame {
  readonly group: Group;
  readonly teeth: number;
  /** its angle at time 0, and turns per second */
  readonly from: number;
  readonly speed: number;
}
interface Look {
  readonly tint: Rgb;
  readonly thick?: number;
  readonly spokes?: number;
  /** a bevel gear: how far its teeth lean in over its face (radians) */
  readonly lean?: number;
}

function gear(teeth: number, tint: Rgb, { thick = 0.13, spokes = 5, lean = 0 }: Look): Group {
  const r = radius(teeth);
  const p = new Piece();
  // hardly any shine: a flat face would flash like a mirror as a whole
  const metal: Paint = { tint, metal: 0.18 };
  const rim = Math.max(0.09, r * 0.2);
  const [s, c] = [Math.sin(lean), Math.cos(lean)];
  const wide = lean ? 0.2 : thick;
  /** `along` the tooth from the widest circle, `out` square to it */
  const on = (along: number, out: number) => [r - s * along + c * out, c * along + s * out] as const;
  if (lean) {
    const root = -MODULE * 0.5;
    p.lathe(
      [
        [r - rim, -0.03],
        on(0, root),
        on(wide, root),
        [r - s * wide - rim * 0.6, c * wide - 0.05],
        [r - rim, -0.03],
      ],
      metal,
      {},
      teeth * 2,
    );
  } else {
    p.band(r - rim, r - MODULE * 0.55, thick, metal, {}, teeth * 2);
    p.band(r - rim, r - rim + 0.03, thick * 1.35, metal, {}, 48);
  }
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * turn;
    // a tooth: wide at its root, narrower at its tip
    for (const [out, broad, high] of [
      [-0.32, 0.95, 0.5],
      [0.18, 0.65, 0.6],
    ] as const) {
      const [reach, y] = lean ? on(wide / 2, out * MODULE) : [r + out * MODULE, 0];
      p.box([MODULE * high, wide, MODULE * broad], metal, {
        at: [Math.cos(a) * reach, y, Math.sin(a) * reach],
        turn: [0, -a, lean],
      });
    }
  }
  for (let i = 0; i < spokes; i++) {
    const a = ((i + 0.5) / spokes) * turn;
    const long = r - rim;
    p.box([long, thick * 0.55, 0.05 + r * 0.06], metal, {
      at: [(Math.cos(a) * long) / 2, 0, (Math.sin(a) * long) / 2],
      turn: [0, -a, 0],
    });
  }
  p.band(0.035, 0.07 + r * 0.1, thick * 1.7, metal, {}, 20);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * turn;
    const b = 0.045 + r * 0.075;
    p.tube(
      0.014,
      0.014,
      thick * 2,
      { tint: [0.75, 0.72, 0.85], metal: 0.4 },
      { at: [Math.cos(a) * b, 0, Math.sin(a) * b] },
      6,
    );
  }
  return p.build();
}

class Clockwork {
  readonly #canvas = document.createElement("canvas");
  readonly #renderer = new WebGLRenderer({ canvas: this.#canvas, antialias: false });
  readonly #post = new Post(this.#renderer);
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(46, 1, 1, 400);
  readonly #wheels: Wheel[] = [];
  readonly #moving: ((t: number) => void)[] = [];

  constructor(size: number) {
    this.#renderer.setPixelRatio(1);
    this.#renderer.setSize(size, size, false);
    this.#post.setSize(size, size);
    this.#build();
    this.#air();
    this.#scene.background = new Color(0x040307);
    this.#camera.position.set(0, 3.65 * SAUCER_RADIUS, 0);
    this.#camera.up.set(0, 0, -1);
    this.#camera.lookAt(0, 0, 0);
    this.#camera.updateMatrixWorld();
  }

  /** stand something in a frame, moved `along` its shaft */
  #put(group: Group, frame: Frame, along = 0): void {
    const at = frame.at.clone().addScaledVector(frame.axis, along).multiplyScalar(SAUCER_RADIUS);
    const holder = new Group();
    new Matrix4()
      .makeBasis(frame.x, frame.axis, frame.z)
      .setPosition(at)
      .decompose(holder.position, holder.quaternion, holder.scale);
    holder.add(group);
    this.#scene.add(holder);
  }

  #wheel(frame: Frame, teeth: number, from: number, speed: number, look: Look): Wheel {
    const group = gear(teeth, far(look.tint, frame.at.y), look);
    this.#put(group, frame);
    if (frame.axis.y > 0.99) this.#shadow(frame.at, radius(teeth));
    const wheel = { ...frame, group, teeth, from, speed };
    this.#wheels.push(wheel);
    return wheel;
  }
  /** another wheel on the same shaft */
  #fixed(to: Wheel, along: number, teeth: number, look: Look): Wheel {
    const at = to.at.clone().addScaledVector(to.axis, along);
    return this.#wheel({ ...to, at }, teeth, to.from, to.speed, look);
  }
  /**
   * A wheel driven by another, touching it at `angle` of its face. Folded up by `fold` round that
   * point: 0 lies flat beside it, a quarter turn stands on its edge.
   */
  #driven(by: Wheel, angle: number, teeth: number, look: Look, fold = 0): Wheel {
    const out = by.x.clone().multiplyScalar(Math.cos(angle)).addScaledVector(by.z, Math.sin(angle));
    const x = out.clone().multiplyScalar(Math.cos(fold)).addScaledVector(by.axis, Math.sin(fold));
    const axis = by.axis.clone().multiplyScalar(Math.cos(fold)).addScaledVector(out, -Math.sin(fold));
    const z = by.x.clone().multiplyScalar(-Math.sin(angle)).addScaledVector(by.z, Math.cos(angle));
    const at = by.at.clone().addScaledVector(out, radius(by.teeth)).addScaledVector(x, radius(teeth));
    const from = Math.PI - (Math.PI - (angle - by.from) * by.teeth) / teeth;
    return this.#wheel({ at, x, axis, z }, teeth, from, (-by.speed * by.teeth) / teeth, {
      ...look,
      lean: lean(teeth, by.teeth, fold),
    });
  }
  /** a shaft with bearings, between two places along a wheel's axis */
  #shaft(w: Wheel, top: number, bottom: number, r = 0.05): void {
    const p = new Piece();
    const y = w.at.y + (w.axis.y * (top + bottom)) / 2;
    p.tube(r, r, top - bottom, { tint: far(STEEL, y), metal: 0.35 }, { at: [0, (top + bottom) / 2, 0] }, 12);
    for (let a = top - 0.3; a > bottom; a -= 0.5)
      p.band(r, r + 0.045, 0.07, { tint: far(BRASS, y), metal: 0.5 }, { at: [0, a, 0] }, 14);
    this.#put(p.build(), w);
  }

  #build(): void {
    const quarter = Math.PI / 2;
    // the front: a flat pair, and a bevel wheel on each of their shafts
    const main = this.#wheel(facing(-0.62, -0.4, 0.42), 22, 0, 0.045, {
      tint: BRASS,
      thick: 0.15,
      spokes: 6,
    });
    const second = this.#driven(main, -0.85, 12, { tint: STEEL, thick: 0.17, spokes: 4 });
    const upper = this.#fixed(second, 0.24, 14, { tint: COPPER, spokes: 4, lean: lean(14, 10, quarter) });
    const lower = this.#fixed(main, 0.26, 14, { tint: STEEL, spokes: 5, lean: lean(14, 14, quarter / 2) });
    this.#shaft(main, 0.4, -2.8, 0.07);
    this.#shaft(second, 0.4, -2.8);

    // on edge, right of the upper one: its shaft runs off to the right with two more wheels on it
    const right = this.#driven(upper, 0.42, 10, { tint: BRASS, spokes: 4 }, quarter);
    this.#shaft(right, 0.12, -1.7, 0.045);
    const edge = this.#fixed(right, -0.42, 18, { tint: STEEL, thick: 0.11 });
    this.#driven(edge, Math.PI, 12, { tint: COPPER, thick: 0.13 });
    this.#fixed(right, -0.6, 8, { tint: BRASS, thick: 0.1, spokes: 3 });

    // on edge above it: a governor whirling on a standing shaft
    const above = this.#driven(upper, -2.0, 10, { tint: STEEL, spokes: 4 }, quarter);
    this.#shaft(above, 0.1, -1.2, 0.035);
    const governor = new Piece();
    for (const side of [-1, 1]) {
      governor.ball(0.085, { tint: BRASS, metal: 0.8 }, { at: [side * 0.2, 0, 0] }, 14);
      for (const up of [-1, 1])
        governor.box(
          [0.22, 0.02, 0.025],
          { tint: STEEL },
          { at: [side * 0.1, up * 0.09, 0], turn: [0, 0, side * up * -0.75] },
        );
    }
    const whirl = governor.build();
    this.#put(whirl, above, -0.42);
    this.#moving.push((t) => (whirl.rotation.y = -above.speed * 2 * t * turn));

    // at 45 degrees, left and below of the big one, each leading the motion off into the dark
    const left = this.#driven(lower, -2.55, 14, { tint: COPPER, spokes: 5 }, quarter / 2);
    this.#shaft(left, 0.14, -2.2);
    const below = this.#driven(lower, 0.62, 14, { tint: BRASS, spokes: 4 }, quarter / 2);
    this.#shaft(below, 0.14, -2.4);
    const under = this.#fixed(below, -0.55, 20, { tint: IRON, spokes: 6 });
    this.#driven(under, 0.2, 12, { tint: STEEL });

    // further back: big slow wheels on the same shafts, and what they drive
    const back = this.#fixed(second, -0.75, 26, { tint: IRON });
    const b2 = this.#driven(back, 0.35, 24, { tint: STEEL, spokes: 6 });
    this.#shaft(b2, 0.2, -2);
    const deep = this.#fixed(main, -1.25, 40, { tint: IRON, thick: 0.16, spokes: 8 });
    const d2 = this.#driven(deep, 0.25, 18, { tint: BRASS, thick: 0.15 });
    const d3 = this.#driven(d2, -0.6, 34, { tint: IRON, thick: 0.15, spokes: 6 });
    for (const w of [d2, d3]) this.#shaft(w, 0.2, -1.2, 0.06);

    // a crank on the steel wheel at the back, and its piston
    const still = new Piece();
    const throwR = 0.2;
    const long = 0.8;
    const y = b2.at.y + 0.2;
    const crank = new Piece()
      .band(0.02, 0.27, 0.05, { tint: far(IRON, y) }, {}, 24)
      .tube(0.035, 0.035, 0.12, { tint: [0.6, 0.58, 0.7] }, { at: [throwR, 0.05, 0] }, 10)
      .build();
    this.#put(crank, b2, 0.2);
    const rod = new Piece()
      .box([0.07, 0.035, long], { tint: far(STEEL, y) }, { at: [0, 0, long / 2] })
      .band(0.02, 0.065, 0.05, { tint: far(STEEL, y) }, {}, 14)
      .band(0.02, 0.06, 0.05, { tint: far(STEEL, y) }, { at: [0, 0, long] }, 14)
      .build();
    const piston = new Piece()
      .barrel(0.035, 0.035, 0.55, { tint: [0.6, 0.58, 0.7], metal: 0.5 }, [0, 0, 0.3], 10)
      .box([0.15, 0.1, 0.1], { tint: far(IRON, y) })
      .build();
    this.#scene.add(rod, piston);
    const { x: cx, z: cz } = b2.at;
    still.barrel(
      0.13,
      0.13,
      0.6,
      { tint: far(COPPER, y), detail: "vents", along: 9 },
      [cx, y + 0.1, cz + 1.5],
      20,
    );
    this.#moving.push((t) => {
      const a = b2.from + b2.speed * t * turn;
      crank.rotation.y = -a;
      const [px, pz] = [Math.cos(a) * throwR, Math.sin(a) * throwR];
      const reach = Math.sqrt(long * long - px * px);
      rod.position.set(cx + px, y + 0.1, cz + pz).multiplyScalar(SAUCER_RADIUS);
      rod.rotation.y = Math.atan2(-px, reach);
      piston.position.set(cx, y + 0.1, cz + pz + reach).multiplyScalar(SAUCER_RADIUS);
    });

    // the frame it is all bolted into, pipes along it, and two work lamps left on
    for (const [depth, z] of [
      [-1.4, -1.6],
      [-1.4, 1.75],
      [-2.4, -0.7],
      [-2.4, 1.1],
    ] as const)
      still.box([6, 0.12, 0.16], { tint: far(IRON, depth), metal: 0 }, { at: [0, depth, z] });
    for (const x of [-1.9, 1.95])
      still.box([0.16, 0.12, 6], { tint: far(IRON, -1.6), metal: 0 }, { at: [x, -1.6, 0] });
    still.barrel(0.07, 0.07, 5, { tint: far(COPPER, -1), metal: 0.4 }, [-1.5, -1.5, 0], 12);
    still.barrel(0.045, 0.045, 5, { tint: far(STEEL, -1), metal: 0.4 }, [-1.33, -1.45, 0], 12);
    still.box(
      [9, 0.1, 9],
      { tint: [0.2, 0.18, 0.28], detail: "panels", across: 9, along: 12, metal: 0 },
      { at: [0, -3.1, 0] },
    );
    for (const [x, depth, z, s] of [
      [1.25, -1.2, -1.45, 1.2],
      [-1.2, -1.9, 1.35, 1.4],
    ] as const) {
      still.ball(0.05, { tint: [1, 0.6, 0.25], glow: 0.9 }, { at: [x, depth, z] }, 10);
      still.disc(s, { tint: [0.4, 0.19, 0.06], detail: "lamp" }, { at: [x, depth + 0.06, z] });
    }
    this.#scene.add(still.build());
  }

  /** dusty air between the layers, so what is deeper is dimmer */
  #air(): void {
    const k = SAUCER_RADIUS;
    for (const [y, thick] of [
      [-0.62, 0.14],
      [-1.35, 0.2],
      [-2.0, 0.24],
      [-2.7, 0.25],
    ] as const) {
      const air = new Mesh(
        new PlaneGeometry(14 * k, 14 * k),
        new MeshBasicMaterial({ color: 0x0b0713, transparent: true, opacity: thick, depthWrite: false }),
      );
      air.rotation.x = -Math.PI / 2;
      air.position.y = y * k;
      air.renderOrder = 4;
      this.#scene.add(air);
    }
  }

  /** the shadow a wheel throws on what is behind it */
  #shadow({ x, y, z }: Vector3, r: number): void {
    const k = SAUCER_RADIUS;
    const shade = new Mesh(
      new RingGeometry(r * 0.76 * k, r * k, 40),
      new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false }),
    );
    shade.rotation.x = -Math.PI / 2;
    shade.position.set((x + 0.1) * k, (y - 0.22) * k, (z + 0.14) * k);
    shade.renderOrder = 3;
    this.#scene.add(shade);
  }

  /** the picture at time `t` (seconds), ready to be drawn elsewhere */
  draw(t: number): HTMLCanvasElement {
    setShipTime(t);
    for (const w of this.#wheels) w.group.rotation.y = -(w.from + w.speed * t * turn);
    for (const move of this.#moving) move(t);
    this.#post.render(this.#scene, this.#camera);
    return this.#canvas;
  }
}

/** how far a bevel gear's teeth lean in, for the one it meets at `fold`: their cones share a tip */
function lean(teeth: number, other: number, fold: number): number {
  return Math.atan2(Math.sin(fold), other / teeth + Math.cos(fold));
}

export const CLOCKWORK_SIZE = 160;
let clockwork: Clockwork | null | undefined;
/** the picture at time `t` (seconds), or null without WebGL */
export function drawClockwork(t: number): HTMLCanvasElement | null {
  if (clockwork === undefined) {
    try {
      clockwork = new Clockwork(CLOCKWORK_SIZE);
    } catch {
      clockwork = null;
    }
  }
  return clockwork?.draw(t) ?? null;
}
