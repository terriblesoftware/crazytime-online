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
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { makeBlackHole, type BlackHole } from "$space/blackHole";
import { makeLogoClock, type LogoClock } from "$space/clocks";
import { EMITTER_Y, FADE_TO, SAUCER_MODELS, SAUCER_PAINTS, makeSaucer, type Saucer } from "$space/saucer";
import { ROCKET_PAINTS, makeRocket } from "$space/rocket";
import { makeSky, paintSky } from "$space/sky";
import { makeStars } from "$space/stars";

/**
 * The space the whole game happens in: one 3D scene behind every screen. The ship cruises through
 * it (stars pass with parallax, the gravity well and the melted clocks are landmarks seen in true
 * perspective), it can go relativistic (`setBeta`: the sky crowds ahead and shifts blue), and the
 * arrival cutscene flies the camera up into a flying saucer. Rendered small and scaled up with hard
 * pixels, with a lens pass that bends light round the black hole and a bloom for the glow.
 */

/** the arrival timeline, ms */
export const ABDUCTION = {
  /** a saucer swishes in from the side, through the upper corner, up out of sight */
  swoop: 850,
  /** a moment later its beam catches you, and you start to rise while still looking ahead */
  beamOn: 1350,
  pullFrom: 1450,
  /** then you slowly look up at it */
  lookFrom: 1950,
  lookUp: 1500,
  /** pulled all the way in */
  pullTo: 4100,
  OUT: 4100,
} as const;

/** distant saucers drifting by now and then (decoration: other lobbies, symbolically) */
const FLYERS = 14;
/** beyond this a saucer has faded away into the haze */
const FLYER_FAR = FADE_TO;

/** size of one art pixel in CSS pixels */
const PIXEL = 2;
const UP = new Vector3(0, 1, 0);
/** how much bigger the mothership is than the other saucers */
const MOTHERSHIP_SCALE = 2.6;
const smooth = (t: number) => t * t * (3 - 2 * t);
function uniform(material: { uniforms: Record<string, { value: unknown } | undefined> }, name: string) {
  const u = material.uniforms[name];
  if (!u) throw new Error(`no uniform ${name}`);
  return u;
}
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

const LENS = {
  uniforms: {
    tDiffuse: { value: null },
    uHole: { value: new Vector2(-1, -1) },
    uRadius: { value: 0 },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uHole;
    uniform float uRadius;
    uniform float uAspect;
    varying vec2 vUv;
    void main() {
      if (uRadius <= 0.0) { gl_FragColor = texture2D(tDiffuse, vUv); return; }
      vec2 d = (vUv - uHole) * vec2(uAspect, 1.0);
      float r = length(d);
      float rs = uRadius;
      // light passing close is bent round: sample from where it really came from
      float bent = r - rs * rs * 1.2 / max(r, 1e-4);
      vec2 src = uHole + (d / max(r, 1e-4)) * bent / vec2(uAspect, 1.0);
      vec3 col = texture2D(tDiffuse, src).rgb;
      // the photon ring, and the shadow
      float ring = exp(-pow((r - rs * 1.12) / (rs * 0.07), 2.0));
      col += vec3(0.8, 0.6, 1.0) * ring * 0.8;
      col *= smoothstep(rs * 1.0, rs * 1.06, r);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

const FINISH = {
  uniforms: {
    tDiffuse: { value: null },
    uWhite: { value: 0 },
    uBeam: { value: 0 },
    uSize: { value: new Vector2(1, 1) },
  },
  vertexShader: LENS.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uWhite;
    uniform float uBeam;
    uniform vec2 uSize;
    varying vec2 vUv;
    float bayer(vec2 p) {
      vec2 q = mod(floor(p), 4.0);
      float i = q.x + q.y * 4.0;
      // 4x4 ordered dither
      return mod(i * 7.0, 16.0) / 16.0 - 0.47;
    }
    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      // the painting's grade: deep blacks, high contrast, an indigo-violet cast
      col = max(col - 0.012, 0.0);
      col = pow(col, vec3(1.25)) * 1.45;
      col *= vec3(1.0, 0.86, 1.0);
      // soft limit so bright cores keep their colour
      col = col / (1.0 + max(0.0, max(col.r, max(col.g, col.b)) - 1.0) * 0.6);
      // a slight pixel-art palette: fewer levels, ordered dither between them
      float levels = 40.0;
      col = floor(col * levels + 0.5 + bayer(vUv * uSize) * 0.9) / levels;
      // the tractor beam from above: cool light falling from the top of the view, with soft rays
      if (uBeam > 0.0) {
        float fall = pow(vUv.y, 2.2);
        float rays = 0.8 + 0.2 * sin(vUv.x * 40.0 + vUv.y * 6.0);
        col += vec3(0.45, 0.72, 1.0) * fall * rays * uBeam * 0.55;
      }
      col = mix(col, vec3(0.95, 0.98, 1.0), uWhite);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

type Mode =
  | { kind: "cruise" }
  | {
      kind: "abduct";
      start: number;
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
  /** a saucer (spins as it drifts), or a rocket (flies nose first) */
  readonly craft: { readonly group: Group; readonly materials: ShaderMaterial[] };
  readonly kind: "saucer" | "rocket";
  /** the mothership: much bigger, slower, and only now and then, far off */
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
  readonly #composer: EffectComposer;
  readonly #lens: ShaderPass;
  readonly #finish: ShaderPass;
  readonly #bloom: UnrealBloomPass;
  /** the scene's parts by name, for benchmark() */
  readonly #parts = new Map<string, Object3D[]>();
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(62, 16 / 9, 0.5, 4000);
  readonly #sky: ShaderMaterial;
  readonly #stars: ShaderMaterial;
  readonly #hole: BlackHole;
  /** the melted clock round the start screen's logo (shown by that screen only) */
  readonly #clock: LogoClock;
  readonly #saucer: Saucer;
  readonly #flyers: Flyer[] = [];
  /** scratch: a rocket's heading */
  readonly #heading = new Vector3();
  /** fine dust lit by the beam round where you are taken: it streams down past you as you rise */
  readonly #dust: Points;
  readonly #dustMaterial: ShaderMaterial;
  /** engine time (s) when the next distant saucer may set off */
  #nextFlyer = 4;
  /** and when the next far-off one may (background traffic, far more often) */
  #nextFar = 1;
  readonly #timed: ShaderMaterial[];
  readonly #pixelled: ShaderMaterial[];
  #mode: Mode = { kind: "cruise" };
  #beta = 0;
  #travel = new Vector3();
  #time = 0;
  #last = 0;
  #frame = 0;
  #running = false;
  readonly #hosts: { el: HTMLElement; logoClock: boolean }[] = [];

  constructor() {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "space-canvas";
    this.#renderer = new WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      powerPreference: "high-performance",
    });
    this.#renderer.setPixelRatio(1);

    const sky = makeSky(paintSky(this.#renderer, 1536).texture);
    this.#sky = sky.material;
    this.#scene.add(sky.mesh);
    this.#parts.set("sky", [sky.mesh]);
    const stars = makeStars();
    this.#stars = stars.material;
    this.#scene.add(stars.points);
    this.#parts.set("stars", [stars.points]);
    this.#hole = makeBlackHole(new Vector3(-170, -70, -360), new Vector3(0.25, 1, 0.55));
    this.#scene.add(this.#hole.group);
    this.#clock = makeLogoClock();
    this.#clock.mesh.visible = false;
    this.#scene.add(this.#clock.mesh);
    this.#saucer = makeSaucer();
    this.#saucer.group.visible = false;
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
    // the traffic: mostly saucers, in every model and paint, and a couple of rockets
    const { mothership, ...everyday } = SAUCER_MODELS;
    const models = Object.values(everyday);
    const paints = Object.values(SAUCER_PAINTS);
    const rockets = Object.values(ROCKET_PAINTS);
    for (let i = 0; i < FLYERS; i++) {
      const rocket = i >= FLYERS - rockets.length;
      let craft: Flyer["craft"];
      if (rocket) {
        craft = makeRocket(rockets[FLYERS - 1 - i] ?? ROCKET_PAINTS.retro);
      } else {
        const saucer = makeSaucer(
          models[i % models.length] ?? SAUCER_MODELS.classic,
          // the paints offset against the models, so every model comes in several colours
          paints[(i + Math.floor(i / models.length)) % paints.length] ?? SAUCER_PAINTS.classic,
        );
        saucer.setBeam(0);
        craft = saucer;
      }
      craft.group.visible = false;
      craft.group.scale.setScalar(0.8 + Math.random() * 0.25);
      this.#scene.add(craft.group);
      this.#flyers.push({
        craft,
        kind: rocket ? "rocket" : "saucer",
        rare: false,
        from: new Vector3(),
        velocity: new Vector3(),
        start: 0,
        duration: 0,
        active: false,
      });
    }

    // and the mothership
    {
      const craft = makeSaucer(mothership, SAUCER_PAINTS.chrome);
      craft.setBeam(0);
      craft.group.visible = false;
      craft.group.scale.setScalar(MOTHERSHIP_SCALE);
      this.#scene.add(craft.group);
      this.#flyers.push({
        craft,
        kind: "saucer",
        rare: true,
        from: new Vector3(),
        velocity: new Vector3(),
        start: 0,
        duration: 0,
        active: false,
      });
    }

    this.#timed = [
      this.#stars,
      ...this.#hole.materials,
      this.#clock.material,
      ...this.#saucer.materials,
      ...this.#flyers.flatMap((f) => f.craft.materials),
    ];
    this.#pixelled = [this.#stars, ...this.#hole.materials, ...this.#saucer.materials].filter(
      (m) => "uPixel" in m.uniforms,
    );

    this.#composer = new EffectComposer(this.#renderer);
    this.#composer.addPass(new RenderPass(this.#scene, this.#camera));
    this.#lens = new ShaderPass(LENS);
    this.#composer.addPass(this.#lens);
    this.#bloom = new UnrealBloomPass(new Vector2(256, 256), 0.6, 0.3, 0.4);
    this.#composer.addPass(this.#bloom);
    this.#finish = new ShaderPass(FINISH);
    this.#composer.addPass(this.#finish);

    this.#resize();
    addEventListener("resize", this.#resize);
    this.#precompile();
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

  /** show the space inside `host` (the latest host wins; detaching hands it back) */
  attach(host: HTMLElement, options: { logoClock?: boolean } = {}): void {
    this.#hosts.push({ el: host, logoClock: options.logoClock ?? false });
    host.appendChild(this.canvas);
    this.#showClock();
    this.#resize();
    // moving a WebGL canvas can leave it blank until it is drawn again: draw now, before the
    // browser composites (otherwise some browsers flash an empty frame)
    this.#step(0, performance.now());
  }

  /** the melted clock belongs to the start screen: shown while its backdrop is the one in front */
  #showClock(): void {
    this.#clock.mesh.visible = this.#hosts.at(-1)?.logoClock ?? false;
  }

  detach(host: HTMLElement): void {
    const i = this.#hosts.findLastIndex((h) => h.el === host);
    if (i >= 0) this.#hosts.splice(i, 1);
    const top = this.#hosts.at(-1);
    this.#showClock();
    if (top) {
      top.el.appendChild(this.canvas);
      this.#step(0, performance.now());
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
        const dt = Math.min(0.1, (now - this.#last) / 1000);
        this.#last = now;
        this.#step(dt, now);
        this.#frame = requestAnimationFrame(tick);
      };
      this.#frame = requestAnimationFrame(tick);
    } else {
      this.#step(0, performance.now());
    }
  }

  /** for tests: the saucers in flight, where they are on screen and how far off */
  traffic(): { x: number; y: number; distance: number }[] {
    return this.#flyers
      .filter((f) => f.active)
      .map((f) => {
        const p = f.craft.group.position;
        const ndc = p.clone().project(this.#camera);
        return { x: ndc.x, y: ndc.y, distance: Math.round(p.distanceTo(this.#camera.position)) };
      });
  }

  /** how close to the speed of light the ship is going, 0..~0.99 */
  setBeta(beta: number): void {
    this.#beta = Math.max(0, Math.min(0.995, beta));
    if (!this.#running) this.#step(0, performance.now());
  }

  /** start the arrival: look up at the saucer above, then be pulled up into it */
  abduct(): void {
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
    this.#mode = { kind: "abduct", start: performance.now(), from, look, ufo, swoopFrom, swoopVia, side };
    this.#saucer.group.position.copy(ufo);
    this.#saucer.group.visible = true;
    this.#dust.position.copy(from);
    this.#dust.visible = true;
    this.#saucer.setBeam(0);
  }

  /** back to cruising (behind the bay door) */
  cruise(): void {
    this.#mode = { kind: "cruise" };
    this.#saucer.group.visible = false;
    this.#dust.visible = false;
    uniform(this.#finish, "uWhite").value = 0;
    uniform(this.#finish, "uBeam").value = 0;
    if (!this.#running) this.#step(0, performance.now());
  }

  /** draw the arrival at `t` ms (for tests and stills) */
  abductionAt(t: number): void {
    if (this.#mode.kind !== "abduct") this.abduct();
    if (this.#mode.kind === "abduct") this.#mode.start = performance.now() - t;
    this.#step(0, performance.now());
  }

  dispose(): void {
    this.setLive(false);
    removeEventListener("resize", this.#resize);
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
      const g = f.craft.group;
      g.position.copy(f.from).addScaledVector(f.velocity, age);
      if (f.kind === "saucer") {
        // a saucer bobs, spins and sways as it drifts
        g.position.y += Math.sin(t * 1.3 + f.start) * 2;
        g.rotation.set(0, t * 0.4, Math.sin(t * 0.9 + f.start) * 0.12);
      } else {
        // a rocket flies nose first, rolling slowly round its length
        g.quaternion.setFromUnitVectors(UP, this.#heading.copy(f.velocity).normalize());
        g.rotateY(t * 0.5 + f.start);
      }
      if (age >= f.duration) {
        f.active = false;
        g.visible = false;
      }
    }
    // now and then a nearer one (rare: most traffic keeps its distance)
    if (t >= this.#nextFlyer) {
      this.#nextFlyer = t + (Math.random() < 0.1 ? 3 + Math.random() * 4 : 18 + Math.random() * 22);
      this.#launch(t, eye, look, "near");
    }
    // and the everyday traffic far off: tiny saucers drifting across the upper sky, now and then
    // one heading off into the horizon or out of it
    if (t >= this.#nextFar) {
      this.#nextFar = t + 1.5 + Math.random() * 3.5;
      this.#launch(t, eye, look, Math.random() < 0.8 ? "background" : "horizon");
    }
  }

  /** send an idle saucer along a line through a point in the view; both ends out of sight */
  #launch(t: number, eye: Vector3, look: Quaternion, kind: "near" | "background" | "horizon"): void {
    // any idle craft, so every model gets its turn (mostly saucers: most of the pool); now and
    // then, far off, the mothership
    const mothership = this.#flyers.find((f) => f.rare && !f.active);
    const rare = mothership && kind !== "near" && Math.random() < 1 / 14;
    const idles = this.#flyers.filter((f) => !f.active && !f.rare);
    const idle = rare ? mothership : idles[Math.floor(Math.random() * idles.length)];
    if (!idle) return;
    const ahead = new Vector3(0, 0, -1).applyQuaternion(look);
    const lift =
      kind === "near"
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
    const step = kind === "near" ? 20 : 40;
    const from = via.clone();
    for (let i = 0; i < 300 && !this.#hidden(from, eye); i++) from.addScaledVector(heading, -step);
    const to = via.clone();
    for (let i = 0; i < 300 && !this.#hidden(to, eye); i++) to.addScaledVector(heading, step);
    if (!this.#hidden(from, eye) || !this.#hidden(to, eye)) return;
    const speed =
      kind === "near"
        ? 35 + Math.random() * 45
        : kind === "background"
          ? 40 + Math.random() * 50
          : 50 + Math.random() * 60;
    idle.from.copy(from);
    // the big one drifts by slowly
    idle.velocity.copy(heading).multiplyScalar(idle.rare ? speed * 0.55 : speed);
    idle.start = t;
    idle.duration = from.distanceTo(to) / idle.velocity.length();
    idle.active = true;
    idle.craft.group.position.copy(from);
    idle.craft.group.visible = true;
  }

  /** render scale override for benchmark() (null: PIXEL) */
  #pixel: number | null = null;

  /**
   * Dev tool: GPU time per frame (ms, median of `frames`) of the whole space, then with each part
   * of the scene or each post pass switched off in turn (the difference is that part's cost), at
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
      this.#flyers.map((f) => f.craft.group),
    );
    const after = () => new Promise((r) => requestAnimationFrame(() => r(null)));
    const measure = async (): Promise<number> => {
      const queries: WebGLQuery[] = [];
      for (let i = 0; i < frames; i++) {
        const q = gl.createQuery();
        gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
        this.#step(1 / 60, performance.now());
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
    for (const [name, pass] of [
      ["lens pass", this.#lens],
      ["bloom pass", this.#bloom],
      ["finish pass", this.#finish],
    ] as const) {
      pass.enabled = false;
      out[`- ${name}`] = Math.round((full - (await measure())) * 1000) / 1000;
      pass.enabled = true;
    }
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

  readonly #resize = (): void => {
    const pixel = this.#pixel ?? PIXEL;
    const w = Math.max(1, Math.ceil(innerWidth / pixel));
    const h = Math.max(1, Math.ceil(innerHeight / pixel));
    // setting a canvas's size clears it (even to the same size): only when it really changes
    if (this.canvas.width === w && this.canvas.height === h) return;
    this.#renderer.setSize(w, h, false);
    this.#composer.setSize(w, h);
    this.#camera.aspect = w / h;
    this.#camera.updateProjectionMatrix();
    uniform(this.#finish, "uSize").value = new Vector2(w, h);
    if (!this.#running) this.#step(0, performance.now());
  };

  #step(dt: number, now: number): void {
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
      const ms = now - m.start;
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
    uniform(this.#clock.material, "uTime").value = t;
    for (const m of this.#timed) {
      const u = m.uniforms.uTime;
      if (u) u.value = t;
    }
    for (const m of this.#pixelled) {
      const u = m.uniforms.uPixel;
      if (u) u.value = 1;
    }
    const viewToWorld = new Matrix3().setFromMatrix4(camera.matrixWorld);
    uniform(this.#sky, "uViewToWorld").value = viewToWorld;
    uniform(this.#sky, "uBeta").value = this.#beta;
    uniform(this.#stars, "uBeta").value = this.#beta;
    uniform(this.#stars, "uCamera").value = camera.position.clone();
    uniform(this.#stars, "uTravel").value = this.#travel.clone();

    // where the black hole is on screen, for the lens
    const centre = this.#hole.centre.clone().project(camera);
    const toHole = this.#hole.centre.clone().sub(camera.position);
    const ahead = toHole.dot(new Vector3(0, 0, -1).applyQuaternion(camera.quaternion)) > 0;
    const angular = Math.atan((this.#hole.radius * 1.25) / toHole.length());
    const radius = ahead ? Math.tan(angular) / Math.tan(((camera.fov / 2) * Math.PI) / 180) / 2 : 0;
    uniform(this.#lens, "uHole").value = new Vector2(centre.x * 0.5 + 0.5, centre.y * 0.5 + 0.5);
    uniform(this.#lens, "uRadius").value = radius;
    uniform(this.#lens, "uAspect").value = camera.aspect;
    uniform(this.#finish, "uWhite").value = white;
    uniform(this.#finish, "uBeam").value = beamGlow;

    this.#composer.render(dt);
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
