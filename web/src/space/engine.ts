import {
  Matrix3,
  PerspectiveCamera,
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
import { makeClocks, type Clock } from "$space/clocks";
import { EMITTER_Y, makeSaucer, type Saucer } from "$space/saucer";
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
export const ABDUCTION = { lookUp: 1300, beamOn: 1150, pullFrom: 1500, pullTo: 2900, OUT: 2900 } as const;

/** size of one art pixel in CSS pixels */
const PIXEL = 2;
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
  uniforms: { tDiffuse: { value: null }, uWhite: { value: 0 }, uSize: { value: new Vector2(1, 1) } },
  vertexShader: LENS.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uWhite;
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
      col = mix(col, vec3(0.95, 0.98, 1.0), uWhite);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

type Mode =
  { kind: "cruise" } | { kind: "abduct"; start: number; from: Vector3; look: Quaternion; ufo: Vector3 };

export class Space {
  readonly canvas: HTMLCanvasElement;
  readonly #renderer: WebGLRenderer;
  readonly #composer: EffectComposer;
  readonly #lens: ShaderPass;
  readonly #finish: ShaderPass;
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(62, 16 / 9, 0.5, 4000);
  readonly #sky: ShaderMaterial;
  readonly #stars: ShaderMaterial;
  readonly #hole: BlackHole;
  readonly #clocks: Clock[];
  readonly #clockMaterial: ShaderMaterial;
  readonly #saucer: Saucer;
  readonly #timed: ShaderMaterial[];
  readonly #pixelled: ShaderMaterial[];
  #mode: Mode = { kind: "cruise" };
  #beta = 0;
  #travel = new Vector3();
  #time = 0;
  #last = 0;
  #frame = 0;
  #running = false;
  readonly #hosts: HTMLElement[] = [];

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
    const stars = makeStars();
    this.#stars = stars.material;
    this.#scene.add(stars.points);
    this.#hole = makeBlackHole(new Vector3(-170, -70, -360), new Vector3(0.25, 1, 0.55));
    this.#scene.add(this.#hole.group);
    const clocks = makeClocks();
    this.#clocks = clocks.clocks;
    this.#clockMaterial = clocks.material;
    this.#scene.add(clocks.group);
    this.#saucer = makeSaucer();
    this.#saucer.group.visible = false;
    this.#scene.add(this.#saucer.group);

    this.#timed = [this.#stars, ...this.#hole.materials, this.#clockMaterial, ...this.#saucer.materials];
    this.#pixelled = [this.#stars, ...this.#hole.materials, ...this.#saucer.materials].filter(
      (m) => "uPixel" in m.uniforms,
    );

    this.#composer = new EffectComposer(this.#renderer);
    this.#composer.addPass(new RenderPass(this.#scene, this.#camera));
    this.#lens = new ShaderPass(LENS);
    this.#composer.addPass(this.#lens);
    this.#composer.addPass(new UnrealBloomPass(new Vector2(256, 256), 0.6, 0.3, 0.4));
    this.#finish = new ShaderPass(FINISH);
    this.#composer.addPass(this.#finish);

    this.#resize();
    addEventListener("resize", this.#resize);
  }

  /** show the space inside `host` (the latest host wins; detaching hands it back) */
  attach(host: HTMLElement): void {
    this.#hosts.push(host);
    host.appendChild(this.canvas);
    this.#resize();
  }

  detach(host: HTMLElement): void {
    const i = this.#hosts.lastIndexOf(host);
    if (i >= 0) this.#hosts.splice(i, 1);
    const top = this.#hosts.at(-1);
    if (top) top.appendChild(this.canvas);
    else {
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
    this.#mode = { kind: "abduct", start: performance.now(), from, look, ufo };
    this.#saucer.group.position.copy(ufo);
    this.#saucer.group.visible = true;
    this.#saucer.setBeam(0);
  }

  /** back to cruising (behind the bay door) */
  cruise(): void {
    this.#mode = { kind: "cruise" };
    this.#saucer.group.visible = false;
    uniform(this.#finish, "uWhite").value = 0;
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

  readonly #resize = (): void => {
    const w = Math.max(1, Math.ceil(innerWidth / PIXEL));
    const h = Math.max(1, Math.ceil(innerHeight / PIXEL));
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
      const turn = smooth(clamp01(ms / ABDUCTION.lookUp));
      camera.quaternion.copy(m.look).slerp(up, turn);
      const pull = clamp01((ms - ABDUCTION.pullFrom) / (ABDUCTION.pullTo - ABDUCTION.pullFrom));
      camera.position.copy(m.from).lerp(emitter, pull ** 2.3 * 0.97);
      // a little sway, as if hanging in the beam
      camera.position.x += Math.sin(ms / 260) * 0.5 * (1 - pull);
      this.#saucer.setBeam(smooth(clamp01((ms - ABDUCTION.beamOn) / 350)));
      this.#saucer.group.rotation.y = ms / 3000;
      this.#saucer.group.position.y = m.ufo.y + Math.sin(ms / 500) * 0.6;
      white = clamp01((ms - (ABDUCTION.pullTo - 380)) / 380);
    } else {
      camera.position.copy(cruisePos);
      camera.quaternion.copy(cruiseLook);
    }
    camera.updateMatrixWorld();

    // drifting clocks: they keep their faces turned to you, swaying and slowly turning round
    for (const clock of this.#clocks) {
      clock.mesh.lookAt(camera.position);
      clock.mesh.rotateZ(clock.roll + t * clock.spin.z);
      clock.mesh.rotateX(Math.sin(t * clock.spin.x + clock.roll) * 0.4);
      clock.mesh.rotateY(Math.sin(t * clock.spin.y + clock.roll * 2) * 0.4);
    }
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
