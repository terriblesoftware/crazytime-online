import {
  AdditiveBlending,
  Object3D,
  BufferAttribute,
  BufferGeometry,
  Group,
  Matrix3,
  PerspectiveCamera,
  Points,
  Quaternion,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { makeBlackHole, type BlackHole } from "$space/blackHole";
import { makeLogoClock, type LogoClock } from "$space/clocks";
import { EMITTER_Y, makeAbductor } from "$space/abductor";
import { makeLostTime } from "$space/lostTime";
import { makePlanet } from "$space/planet";
import { Post } from "$space/post";
import { makeSky, paintSky } from "$space/sky";
import { FLEET } from "$space/ships/fleet";
import { FADE_TO, setShipTime } from "$space/ships/kit";
import { makeStars } from "$space/stars";
import { SHORTEST_FRAME_MS } from "$lib/frames";
import { patientStep } from "$lib/patience";

/**
 * The space the whole game happens in: one 3D scene behind every screen. The ship cruises through
 * it (stars pass with parallax, the gravity well and the melted clocks are landmarks seen in true
 * perspective), it can go relativistic (`setBeta`: the sky crowds ahead and shifts blue), and the
 * arrival cutscene flies the camera up into a flying saucer. Rendered small and scaled up with hard
 * pixels and a glow (space/post.ts).
 */

/** the arrival timeline, ms */
export const ABDUCTION = {
  /** a saucer swishes in from the side, through the upper corner, up out of sight */
  swoop: 850,
  /** it stays there while it still has someone else to pick up (the tutorial's robot) */
  holdAt: 1200,
  /** a moment later its beam catches you, and you start to rise while still looking ahead */
  beamOn: 1350,
  pullFrom: 1450,
  /** then you slowly look up at it */
  lookFrom: 1950,
  lookUp: 1500,
  /** pulled all the way in */
  pullTo: 4100,
} as const;

/** beyond this a saucer has faded away into the haze */
const FLYER_FAR = FADE_TO;

/** size of one art pixel in CSS pixels */
const PIXEL = 2;
const smooth = (t: number) => t * t * (3 - 2 * t);
function uniform(material: { uniforms: Record<string, { value: unknown } | undefined> }, name: string) {
  const u = material.uniforms[name];
  if (!u) throw new Error(`no uniform ${name}`);
  return u;
}
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

type Mode =
  | { kind: "cruise" }
  | {
      kind: "abduct";
      /** how far along it is: it counts what is drawn, so a stall holds it up and skips nothing */
      ms: number;
      step: (gap: number) => number;
      /** called once, when you are all the way in */
      aboard: (() => void) | null;
      /** someone else goes first: your turn comes when this is false */
      waits: () => boolean;
      from: Vector3;
      look: Quaternion;
      ufo: Vector3;
      /** where the swoop starts (off to the side) and bends through (the upper corner) */
      swoopFrom: Vector3;
      swoopVia: Vector3;
      /** which way it comes from: -1 left, 1 right */
      side: number;
    };

interface Flyer {
  readonly group: Group;
  /** move its own parts (most ships turn, beat or run by themselves) */
  readonly update: (t: number) => void;
  /**
   * how it goes: drifters turn by themselves, the rest
   * fly nose first; "lost" things only tumble
   */
  readonly flight: "drift" | "ahead" | "lost";
  /** the biggest ones: slower, and only now and then, far off */
  readonly rare: boolean;
  /** where it set off (out of sight), and its speed and heading (units per second) */
  readonly from: Vector3;
  readonly velocity: Vector3;
  start: number;
  /** seconds until it reaches the far end of its line (out of sight again) */
  duration: number;
  active: boolean;
}

export class Space {
  readonly canvas: HTMLCanvasElement;
  readonly #renderer: WebGLRenderer;
  readonly #post: Post;
  /** the scene's parts by name, for benchmark() */
  readonly #parts = new Map<string, Object3D[]>();
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(62, 16 / 9, 0.5, 4000);
  readonly #sky: ShaderMaterial;
  readonly #stars: ShaderMaterial;
  readonly #hole: BlackHole;
  /** the melted clock round the start screen's logo (shown by that screen only) */
  readonly #clock: LogoClock;
  readonly #saucer = makeAbductor();
  readonly #flyers: Flyer[] = [];
  readonly #planet = makePlanet();
  /** scratch: the point a ship flies towards */
  readonly #ahead = new Vector3();
  /** fine dust lit by the beam round where you are taken: it streams down past you as you rise */
  readonly #dust: Points;
  readonly #dustMaterial: ShaderMaterial;
  /** engine time (s) when the next distant saucer may set off */
  #nextFlyer = 4;
  /** and when the next far-off one may (background traffic, far more often) */
  #nextFar = 1;
  /** and when the next bit of lost time may tumble by (seldom) */
  #nextLost = 25 + Math.random() * 60;
  readonly #timed: ShaderMaterial[];
  #mode: Mode = { kind: "cruise" };
  #beta = 0;
  #travel = new Vector3();
  #time = 0;
  #last = 0;
  #frame = 0;
  #running = false;
  readonly #shown = new ResizeObserver(() => {
    this.#resize();
  });
  readonly #hosts: { el: HTMLElement; logoClock: boolean; front: boolean }[] = [];

  constructor() {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "space-canvas";
    this.#renderer = new WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      powerPreference: "high-performance",
    });
    this.#renderer.setPixelRatio(1);

    let painted = paintSky(this.#renderer, 1536);
    const sky = makeSky(painted.texture);
    // the browser can take the graphics context away and give it back (the computer slept, the
    // driver restarted): what was painted once is gone then, the rest three.js makes again itself
    this.canvas.addEventListener("webglcontextrestored", () => {
      painted.dispose();
      painted = paintSky(this.#renderer, 1536);
      const map = sky.material.uniforms["uMap"];
      if (map) map.value = painted.texture;
      if (!this.#running) this.#step(0);
    });
    this.#sky = sky.material;
    this.#scene.add(sky.mesh);
    this.#parts.set("sky", [sky.mesh]);
    const stars = makeStars();
    this.#stars = stars.material;
    this.#scene.add(stars.points);
    this.#parts.set("stars", [stars.points]);
    this.#hole = makeBlackHole(
      new Vector3(-170, -70, -360),
      new Vector3(0.25, 1, 0.55),
      new Vector3(0.24, 1, 0.12).normalize(),
    );
    this.#scene.add(this.#hole.group, this.#planet.group);
    this.#parts.set("planet", [this.#planet.group]);
    this.#clock = makeLogoClock();
    this.#clock.mesh.visible = false;
    this.#scene.add(this.#clock.mesh);
    this.#scene.add(this.#saucer.group);

    {
      const n = 900;
      const at = new Float32Array(n * 3);
      for (let i = 0; i < n * 3; i += 3) {
        at[i] = (Math.random() - 0.5) * 70;
        at[i + 1] = Math.random() * 80 - 15;
        at[i + 2] = (Math.random() - 0.5) * 70;
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(at, 3));
      this.#dustMaterial = new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { uBeam: { value: 0 } },
        vertexShader: /* glsl */ `
          varying float vNear;
          void main() {
            vec4 view = modelViewMatrix * vec4(position, 1.0);
            vNear = 1.0 - smoothstep(8.0, 45.0, length(view.xyz));
            gl_Position = projectionMatrix * view;
            gl_PointSize = length(view.xyz) < 14.0 ? 2.0 : 1.0;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uBeam;
          varying float vNear;
          void main() { gl_FragColor = vec4(vec3(0.6, 0.85, 1.0) * vNear * uBeam, 1.0); }
        `,
      });
      this.#dust = new Points(geometry, this.#dustMaterial);
      this.#dust.frustumCulled = false;
      this.#dust.visible = false;
      this.#scene.add(this.#dust);
    }
    // the traffic
    const add = (group: Group, flight: Flyer["flight"], scale: number, options: Partial<Flyer> = {}) => {
      group.scale.setScalar(scale);
      this.#scene.add(group);
      this.#flyers.push({
        group,
        flight,
        update: () => undefined,
        rare: false,
        from: new Vector3(),
        velocity: new Vector3(),
        start: 0,
        duration: 0,
        active: false,
        ...options,
      });
    };
    for (const { make, flight, rare } of Object.values(FLEET)) {
      const ship = make();
      add(ship.group, flight, rare ?? 0.85 + Math.random() * 0.25, {
        rare: rare !== undefined,
        update: ship.update,
      });
    }
    for (const thing of makeLostTime()) add(thing, "lost", 0.55 + Math.random() * 0.2);

    this.#timed = [this.#stars, ...this.#hole.materials, this.#clock.material, ...this.#saucer.materials];

    this.#post = new Post(this.#renderer);

    this.#resize();
    addEventListener("resize", this.#resize);
    this.#precompile();
    // what is not in the air is taken out of the scene: three.js walks through hidden things too, every frame
    for (const f of this.#flyers) this.#scene.remove(f.group);
    this.#scene.remove(this.#saucer.group);
  }

  /**
   * Compile every material now, including those only shown later (the abduction's saucer, beam,
   * motes and dust; the logo clock), so they do not stall the frame they first appear in.
   */
  #precompile(): void {
    const hidden: Object3D[] = [];
    this.#scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
    });
    this.#renderer.compile(this.#scene, this.#camera);
    for (const o of hidden) o.visible = false;
  }

  /**
   * show the space inside `host` (the latest host wins; detaching hands it back). `front`: it lies
   * over the others, and keeps the space from any that come after it
   */
  attach(host: HTMLElement, options: { logoClock?: boolean; front?: boolean } = {}): void {
    const { logoClock = false, front = false } = options;
    const over = front ? -1 : this.#hosts.findIndex((h) => h.front);
    this.#hosts.splice(over < 0 ? this.#hosts.length : over, 0, { el: host, logoClock, front });
    if (over >= 0) return;
    host.appendChild(this.canvas);
    this.#shown.observe(host);
    this.#showClock();
    this.#resize();
    // moving a WebGL canvas can leave it blank until it is drawn again: draw now, before the
    // browser composites (otherwise some browsers flash an empty frame)
    this.#step(0);
  }

  /** the melted clock belongs to the start screen: shown while its backdrop is the one in front */
  #showClock(): void {
    this.#clock.mesh.visible = this.#hosts.at(-1)?.logoClock ?? false;
  }

  detach(host: HTMLElement): void {
    const i = this.#hosts.findLastIndex((h) => h.el === host);
    if (i >= 0) this.#hosts.splice(i, 1);
    this.#shown.unobserve(host);
    const top = this.#hosts.at(-1);
    this.#showClock();
    if (top) {
      top.el.appendChild(this.canvas);
      this.#shown.observe(top.el);
      this.#resize();
      this.#step(0);
    } else {
      // nobody is looking: stop drawing
      this.canvas.remove();
      this.setLive(false);
    }
  }

  /** run the animation (false: hold one still frame) */
  setLive(live: boolean): void {
    if (live === this.#running) return;
    this.#running = live;
    cancelAnimationFrame(this.#frame);
    if (live) {
      this.#last = performance.now();
      const tick = (now: number) => {
        this.#frame = requestAnimationFrame(tick);
        if (this.#mode.kind === "cruise" && this.#beta === 0 && now - this.#last < SHORTEST_FRAME_MS) return;
        const gap = now - this.#last;
        this.#last = now;
        this.#step(Math.min(0.1, gap / 1000), gap);
      };
      this.#frame = requestAnimationFrame(tick);
    } else {
      this.#step(0);
    }
  }

  /** for tests: the saucers in flight, where they are on screen and how far off */
  traffic(): { x: number; y: number; distance: number }[] {
    return this.#flyers
      .filter((f) => f.active)
      .map((f) => {
        const p = f.group.position;
        const ndc = p.clone().project(this.#camera);
        return { x: ndc.x, y: ndc.y, distance: Math.round(p.distanceTo(this.#camera.position)) };
      });
  }

  /** how close to the speed of light the ship is going, 0..~0.99 */
  setBeta(beta: number): void {
    this.#beta = Math.max(0, Math.min(0.995, beta));
    if (!this.#running) this.#step(0);
  }

  /** start the arrival: look up at the saucer above, then be pulled up into it, and be `aboard` */
  abduct(aboard: (() => void) | null = null, waits = () => false): void {
    const from = this.#camera.position.clone();
    const look = this.#camera.quaternion.clone();
    const forward = new Vector3(0, 0, -1).applyQuaternion(look);
    forward.y = 0;
    forward.normalize();
    const ufo = from
      .clone()
      .add(new Vector3(0, 52, 0))
      .addScaledVector(forward, 9);
    // it comes in from one side, low in the distance ahead, bends through the upper corner of the
    // view and climbs out of sight to hang right above you
    const side = Math.random() < 0.5 ? -1 : 1;
    const right = new Vector3(-forward.z, 0, forward.x);
    const swoopFrom = from
      .clone()
      .addScaledVector(forward, 55)
      .addScaledVector(right, side * 95)
      .add(new Vector3(0, 6, 0));
    const swoopVia = from
      .clone()
      .addScaledVector(forward, 40)
      .addScaledVector(right, side * 10)
      .add(new Vector3(0, 4, 0));
    this.#mode = {
      kind: "abduct",
      ms: 0,
      step: patientStep(40, 1200),
      aboard,
      waits,
      from,
      look,
      ufo,
      swoopFrom,
      swoopVia,
      side,
    };
    this.#saucer.group.position.copy(ufo);
    this.#scene.add(this.#saucer.group);
    this.#dust.position.copy(from);
    this.#dust.visible = true;
    this.#saucer.setBeam(0);
  }

  /** where the saucer that has come for you is, in parts of the screen (above it: less than 0) */
  get saucer(): { readonly x: number; readonly y: number; readonly overhead: boolean } | null {
    if (this.#mode.kind !== "abduct") return null;
    const { x, y } = this.#saucer.group.position.clone().project(this.#camera);
    return { x: (x + 1) / 2, y: (1 - y) / 2, overhead: this.#mode.ms >= ABDUCTION.swoop };
  }

  /** back to cruising (behind the bay door) */
  cruise(): void {
    this.#mode = { kind: "cruise" };
    this.#scene.remove(this.#saucer.group);
    this.#dust.visible = false;
    this.#post.uniforms.uWhite.value = 0;
    this.#post.uniforms.uBeam.value = 0;
    if (!this.#running) this.#step(0);
  }

  /** draw the arrival at `t` ms (for tests and stills) */
  abductionAt(t: number): void {
    if (this.#mode.kind !== "abduct") this.abduct();
    if (this.#mode.kind === "abduct") this.#mode.ms = t;
    this.#step(0);
  }

  dispose(): void {
    this.setLive(false);
    removeEventListener("resize", this.#resize);
    this.#shown.disconnect();
    this.#post.dispose();
    this.#renderer.dispose();
  }

  /** is this point on screen (with a margin for the saucer's size), in front of the camera? */
  #inView(p: Vector3): boolean {
    const camera = this.#camera;
    if (p.clone().applyMatrix4(camera.matrixWorldInverse).z > -1) return false;
    const ndc = p.clone().project(camera);
    return Math.abs(ndc.x) < 1.2 && Math.abs(ndc.y) < 1.2;
  }

  /** out of sight: off the screen, or so far away it is smaller than a pixel */
  #hidden(p: Vector3, eye: Vector3): boolean {
    return !this.#inView(p) || p.distanceTo(eye) > FLYER_FAR;
  }

  /**
   * Distant saucers: now and then one flies a straight line through some point in the view, in any
   * direction: across, off into the far distance, out of it towards a side, down from high up...
   * The line starts and ends out of sight (off screen or too far to see), so none pops in or out.
   */
  #fly(t: number, eye: Vector3, look: Quaternion): void {
    for (const f of this.#flyers) {
      if (!f.active) continue;
      const age = t - f.start;
      const g = f.group;
      g.position.copy(f.from).addScaledVector(f.velocity, age);
      f.update(t);
      if (f.flight === "ahead") {
        g.lookAt(this.#ahead.copy(g.position).add(f.velocity));
      } else if (f.flight === "lost") {
        g.rotation.set(f.start + t * 0.31, t * 0.23, t * 0.17);
      } else {
        // it bobs and sways as it drifts
        g.position.y += Math.sin(t * 1.3 + f.start) * 2;
        g.rotation.set(0, 0, Math.sin(t * 0.9 + f.start) * 0.12);
      }
      if (age >= f.duration) {
        f.active = false;
        this.#scene.remove(g);
      }
    }
    // now and then a nearer one (rare: most traffic keeps its distance)
    if (t >= this.#nextFlyer) {
      this.#nextFlyer = t + (Math.random() < 0.1 ? 6 + Math.random() * 8 : 36 + Math.random() * 44);
      this.#launch(t, eye, look, "near");
    }
    // and the everyday traffic far off: tiny saucers drifting across the upper sky, now and then
    // one heading off into the horizon or out of it
    if (t >= this.#nextFar) {
      this.#nextFar = t + 3 + Math.random() * 7;
      this.#launch(t, eye, look, Math.random() < 0.8 ? "background" : "horizon");
    }
    // and very seldom something lost in time tumbles by, quite near
    if (t >= this.#nextLost) {
      this.#nextLost = t + 70 + Math.random() * 110;
      this.#launch(t, eye, look, "lost");
    }
  }

  /** send an idle saucer along a line through a point in the view; both ends out of sight */
  #launch(t: number, eye: Vector3, look: Quaternion, kind: "near" | "background" | "horizon" | "lost"): void {
    // any idle craft, so every model gets its turn; now and then, far off, one of the giants
    const rare = kind !== "near" && kind !== "lost" && Math.random() < 1 / 12;
    const idles = this.#flyers.filter(
      (f) => !f.active && f.rare === rare && (f.flight === "lost") === (kind === "lost"),
    );
    const idle = idles[Math.floor(Math.random() * idles.length)];
    if (!idle) return;
    const ahead = new Vector3(0, 0, -1).applyQuaternion(look);
    const lift =
      kind === "near" || kind === "lost"
        ? -0.2 + Math.random() * 0.6
        : kind === "background"
          ? 0.04 + Math.random() * 0.5
          : -0.1 + Math.random() * 0.6;
    const through = ahead
      .clone()
      .applyAxisAngle(new Vector3(0, 1, 0), (Math.random() - 0.5) * 1.3)
      .add(new Vector3(0, lift, 0))
      .normalize();
    const distance =
      kind === "near"
        ? 220 + Math.random() ** 1.5 * 480
        : kind === "lost"
          ? 130 + Math.random() * 90
          : kind === "background"
            ? 650 + Math.random() * 550
            : 700 + Math.random() * 600;
    const via = eye.clone().addScaledVector(through, distance);
    if (!this.#inView(via)) return;
    // across the view (either way) for the background; off into the distance or out of it on
    // the horizon; any way at all for the near ones
    const side = new Vector3(-through.z, 0, through.x).normalize();
    const heading =
      kind === "background"
        ? side
            .clone()
            .multiplyScalar(Math.random() < 0.5 ? -1 : 1)
            .add(new Vector3(0, (Math.random() - 0.5) * 0.25, 0))
            .addScaledVector(through, (Math.random() - 0.5) * 0.5)
        : kind === "horizon"
          ? through
              .clone()
              .multiplyScalar(Math.random() < 0.6 ? 1 : -1)
              .addScaledVector(side, (Math.random() - 0.5) * 1.2)
              .add(new Vector3(0, (Math.random() - 0.5) * 0.4, 0))
          : new Vector3(Math.random() - 0.5, (Math.random() - 0.5) * 0.7, Math.random() - 0.5);
    if (heading.lengthSq() < 1e-3) return;
    heading.normalize();
    // walk out both ways until out of sight
    const step = kind === "near" || kind === "lost" ? 20 : 40;
    const from = via.clone();
    for (let i = 0; i < 300 && !this.#hidden(from, eye); i++) from.addScaledVector(heading, -step);
    const to = via.clone();
    for (let i = 0; i < 300 && !this.#hidden(to, eye); i++) to.addScaledVector(heading, step);
    if (!this.#hidden(from, eye) || !this.#hidden(to, eye)) return;
    const speed =
      kind === "near"
        ? 35 + Math.random() * 45
        : kind === "lost"
          ? 7 + Math.random() * 6
          : kind === "background"
            ? 40 + Math.random() * 50
            : 50 + Math.random() * 60;
    idle.from.copy(from);
    // the big one drifts by slowly
    idle.velocity.copy(heading).multiplyScalar(idle.rare ? speed * 0.55 : speed);
    idle.start = t;
    idle.duration = from.distanceTo(to) / idle.velocity.length();
    idle.active = true;
    idle.group.position.copy(from);
    this.#scene.add(idle.group);
  }

  /** render scale override for benchmark() (null: PIXEL) */
  #pixel: number | null = null;

  /**
   * Dev tool: GPU time per frame (ms, median of `frames`) of the whole space, then with each part
   * of the scene or the glow switched off in turn (the difference is that part's cost), at
   * other render scales, plus the one-off cost of painting the sky. Needs
   * EXT_disjoint_timer_query_webgl2 (a real GPU).
   */
  async benchmark(frames = 40): Promise<Record<string, number | string>> {
    const gl = this.#renderer.getContext() as WebGL2RenderingContext;
    const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as { TIME_ELAPSED_EXT: number } | null;
    if (!ext) return { error: "no GPU timer queries" };
    const wasLive = this.#running;
    this.setLive(false);
    this.#parts.set("grid+nodes+disk", this.#hole.group.children.slice());
    this.#parts.set("clock", [this.#clock.mesh]);
    this.#parts.set(
      "saucers",
      this.#flyers.map((f) => f.group),
    );
    const after = () => new Promise((r) => requestAnimationFrame(() => r(null)));
    const measure = async (): Promise<number> => {
      const queries: WebGLQuery[] = [];
      for (let i = 0; i < frames; i++) {
        const q = gl.createQuery();
        gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
        this.#step(1 / 60);
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        queries.push(q);
        if (i % 8 === 7) await after();
      }
      gl.finish();
      for (let k = 0; k < 20; k++) await after();
      const times = queries
        .map((q) => {
          const ns = gl.getQueryParameter(q, gl.QUERY_RESULT) as number;
          gl.deleteQuery(q);
          return ns / 1e6;
        })
        .sort((a, b) => a - b);
      return Math.round((times[Math.floor(times.length / 2)] ?? 0) * 1000) / 1000;
    };
    const out: Record<string, number | string> = {};
    const size = this.#renderer.getSize(new Vector2());
    out["render size"] = `${String(size.x)}x${String(size.y)}`;
    // make sure some saucers are in the air and the clock is shown, so they count
    for (let i = 0; i < 8; i++)
      this.#launch(this.#time, this.#camera.position, this.#camera.quaternion, "background");
    const clockWas = this.#clock.mesh.visible;
    this.#clock.mesh.visible = true;
    const full = await measure();
    out["full frame"] = full;
    for (const [name, objects] of this.#parts) {
      const was = objects.map((o) => o.visible);
      for (const o of objects) o.visible = false;
      out[`- ${name}`] = Math.round((full - (await measure())) * 1000) / 1000;
      objects.forEach((o, i) => (o.visible = was[i] ?? true));
    }
    this.#post.glow = false;
    out["- glow"] = Math.round((full - (await measure())) * 1000) / 1000;
    this.#post.glow = true;
    for (const scale of [3, 1.5, 1]) {
      this.#pixel = scale;
      this.#resize();
      out[`full frame at 1/${String(scale)} scale`] = await measure();
    }
    this.#pixel = null;
    this.#resize();
    this.#clock.mesh.visible = clockWas;
    // the sky's one-off painting
    {
      const q = gl.createQuery();
      const cpu = performance.now();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      const target = paintSky(this.#renderer, 1536);
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      gl.finish();
      out["sky paint (cpu wall ms)"] = Math.round(performance.now() - cpu);
      for (let k = 0; k < 20; k++) await after();
      out["sky paint (gpu ms)"] = Math.round((gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e6);
      target.dispose();
    }
    this.setLive(wasLive);
    return out;
  }

  /** drawn as big as it is shown: the whole window on the start screen, the room between the panels at a table */
  readonly #resize = (): void => {
    const pixel = this.#pixel ?? PIXEL;
    const box = this.#hosts.at(-1)?.el.getBoundingClientRect();
    // (a place without a size yet: the window will do until it has one)
    const [width, height] = box?.width && box.height ? [box.width, box.height] : [innerWidth, innerHeight];
    const w = Math.max(1, Math.ceil(width / pixel));
    const h = Math.max(1, Math.ceil(height / pixel));
    // setting a canvas's size clears it (even to the same size): only when it really changes
    if (this.canvas.width === w && this.canvas.height === h) return;
    this.#renderer.setSize(w, h, false);
    this.#post.setSize(w, h);
    this.#camera.aspect = w / h;
    this.#camera.updateProjectionMatrix();
    // (a new size wipes the canvas: drawn again before the browser shows it)
    this.#step(0);
  };

  /** `dt`: seconds the ship flies on; `gap`: ms since the last frame, however long that took */
  #step(dt: number, gap = 0): void {
    this.#time += dt;
    const t = this.#time;
    const camera = this.#camera;

    // the ship cruises: a slow wide drift, so the landmarks shift with real parallax
    const cruisePos = new Vector3(
      Math.sin(t * 0.021) * 30,
      Math.sin(t * 0.017) * 9,
      Math.cos(t * 0.021) * 22 - 10,
    );
    const cruiseLook = new Quaternion().setFromAxisAngle(
      new Vector3(0, 1, 0),
      0.12 + Math.sin(t * 0.013) * 0.1,
    );
    cruiseLook.multiply(
      new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.05 + Math.sin(t * 0.011) * 0.04),
    );
    // the stars stream past at the ship's speed (and much faster near light speed)
    const speed = 4 + this.#beta * 900;
    this.#travel.addScaledVector(new Vector3(0, 0, -1).applyQuaternion(cruiseLook), speed * dt);

    let white = 0;
    let beamGlow = 0;
    if (this.#mode.kind === "abduct") {
      const m = this.#mode;
      const next = m.ms + m.step(gap);
      m.ms = m.ms <= ABDUCTION.holdAt && next > ABDUCTION.holdAt && m.waits() ? ABDUCTION.holdAt : next;
      const ms = m.ms;
      if (ms >= ABDUCTION.pullTo && m.aboard) {
        // (after this frame: it may well change what is shown)
        const { aboard } = m;
        m.aboard = null;
        queueMicrotask(aboard);
      }
      const emitter = m.ufo.clone().add(new Vector3(0, EMITTER_Y, 0));
      // tilt the head back to the saucer: the same heading, only the pitch changes (no turning
      // or rolling on the way), so it reads as looking up
      const ahead = new Vector3(0, 0, -1).applyQuaternion(m.look);
      const heading = Math.atan2(-ahead.x, -ahead.z);
      const target = m.ufo
        .clone()
        .add(new Vector3(0, EMITTER_Y * 0.5, 0))
        .sub(m.from);
      const pitch = Math.atan2(target.y, Math.hypot(target.x, target.z));
      const up = new Quaternion()
        .setFromAxisAngle(new Vector3(0, 1, 0), heading)
        .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch));
      // you only look up a beat after you start to rise
      const lookK = clamp01((ms - ABDUCTION.lookFrom) / ABDUCTION.lookUp);
      // smootherstep: eases in and out gently, no start of surprise
      const turn = lookK * lookK * lookK * (lookK * (lookK * 6 - 15) + 10);
      camera.quaternion.copy(m.look).slerp(up, turn);
      const pull = clamp01((ms - ABDUCTION.pullFrom) / (ABDUCTION.pullTo - ABDUCTION.pullFrom));
      // the rise is felt at once (the world slides down while you still look ahead), then speeds up
      const early = smooth(clamp01(pull / 0.45));
      camera.position.copy(m.from).lerp(emitter, (0.3 * early + 0.7 * pull ** 2.8) * 0.97);
      // a little sway, as if hanging in the beam
      camera.position.x += Math.sin(ms / 260) * 0.5 * (1 - pull);
      this.#saucer.update(t);
      this.#saucer.setBeam(smooth(clamp01((ms - ABDUCTION.beamOn) / 300)));
      // the swoop: a quick curve (fast through the middle), banking into the turn
      const k = clamp01(ms / ABDUCTION.swoop);
      const e = smooth(k);
      const q = 1 - e;
      const at = m.swoopFrom
        .clone()
        .multiplyScalar(q * q)
        .addScaledVector(m.swoopVia, 2 * q * e)
        .addScaledVector(m.ufo, e * e);
      at.y += Math.sin(ms / 500) * 0.6 * k;
      this.#saucer.group.position.copy(at);
      this.#saucer.group.rotation.set(0, ms / 3000, -m.side * 0.55 * (1 - k));
      white = clamp01((ms - (ABDUCTION.pullTo - 380)) / 380);
      // the beam's light pouring down from above, while you are still looking ahead
      beamGlow = smooth(clamp01((ms - ABDUCTION.beamOn) / 250)) * (1 - turn * 0.85);
      uniform(this.#dustMaterial, "uBeam").value = smooth(clamp01((ms - ABDUCTION.beamOn) / 250));
    } else {
      camera.position.copy(cruisePos);
      camera.quaternion.copy(cruiseLook);
    }
    camera.updateMatrixWorld();

    this.#fly(t, camera.position, cruiseLook);

    if (this.#clock.mesh.visible) this.#clock.update(t, camera);
    setShipTime(t);
    this.#planet.update(t);
    this.#hole.face(camera);
    for (const m of this.#timed) {
      const u = m.uniforms.uTime;
      if (u) u.value = t;
    }
    const viewToWorld = new Matrix3().setFromMatrix4(camera.matrixWorld);
    uniform(this.#sky, "uViewToWorld").value = viewToWorld;
    uniform(this.#sky, "uBeta").value = this.#beta;
    uniform(this.#stars, "uBeta").value = this.#beta;
    uniform(this.#stars, "uCamera").value = camera.position.clone();
    uniform(this.#stars, "uTravel").value = this.#travel.clone();

    // where the black hole is and how big it looks, for the sky to bend round
    const toHole = this.#hole.centre.clone().sub(camera.position);
    uniform(this.#sky, "uHoleSize").value = Math.atan(this.#hole.radius / toHole.length());
    uniform(this.#sky, "uHoleAt").value = toHole.transformDirection(camera.matrixWorldInverse);

    this.#post.uniforms.uWhite.value = white;
    this.#post.uniforms.uBeam.value = beamGlow;

    this.#post.render(this.#scene, camera);
  }
}

let space: Space | null | undefined;

/** the one space (null without WebGL) */
export function getSpace(): Space | null {
  if (space === undefined) {
    try {
      space = new Space();
    } catch {
      space = null;
    }
  }
  return space;
}
