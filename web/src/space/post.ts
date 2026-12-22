import {
  HalfFloatType,
  LinearFilter,
  RGBFormat,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

/**
 * From the drawn scene to the finished picture, in as little GPU work as possible: the scene is
 * drawn once, its bright parts are halved in size again and again and added back up (the glow),
 * and one last pass does everything else at once: adds the glow, grades the
 * colours and dithers them down to a pixel-art palette. All in R11F_G11F_B10F buffers
 * (HDR in 4 bytes a pixel, where the usual half floats take 8: memory traffic is what costs here).
 */

/** an HDR target without alpha, half the size of RGBA16F */
export function hdrTarget(depth = false): WebGLRenderTarget {
  const target = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    format: RGBFormat,
    internalFormat: "R11F_G11F_B10F",
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: depth,
  });
  return target;
}

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const BRIGHT = /* glsl */ `
  uniform sampler2D uScene;
  varying vec2 vUv;
  void main() {
    vec3 col = texture2D(uScene, vUv).rgb;
    float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
    gl_FragColor = vec4(min(col, 12.0) * smoothstep(0.4, 0.41, l), 1.0);
  }
`;
const DOWN = /* glsl */ `
  uniform sampler2D uFrom;
  uniform vec2 uTexel;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(uFrom, vUv).rgb * 4.0;
    c += texture2D(uFrom, vUv + uTexel).rgb + texture2D(uFrom, vUv - uTexel).rgb;
    c += texture2D(uFrom, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture2D(uFrom, vUv - vec2(uTexel.x, -uTexel.y)).rgb;
    gl_FragColor = vec4(c / 8.0, 1.0);
  }
`;
const UP = /* glsl */ `
  uniform sampler2D uFrom;
  uniform sampler2D uSame;
  uniform vec2 uTexel;
  uniform float uKeep;
  uniform float uWide;
  varying vec2 vUv;
  void main() {
    vec4 o = vec4(uTexel, -uTexel.x, 0.0);
    vec3 c = texture2D(uFrom, vUv + o.xy).rgb + texture2D(uFrom, vUv - o.xy).rgb
      + texture2D(uFrom, vUv + o.zy).rgb + texture2D(uFrom, vUv - o.zy).rgb;
    c = c * 2.0 + texture2D(uFrom, vUv + 2.0 * o.xw).rgb + texture2D(uFrom, vUv - 2.0 * o.xw).rgb
      + texture2D(uFrom, vUv + 2.0 * o.wy).rgb + texture2D(uFrom, vUv - 2.0 * o.wy).rgb;
    gl_FragColor = vec4(c / 12.0 * uWide + texture2D(uSame, vUv).rgb * uKeep, 1.0);
  }
`;
const FINISH = /* glsl */ `
  uniform sampler2D uScene;
  uniform sampler2D uGlow;
  uniform float uWhite;
  uniform float uBeam;
  uniform vec2 uSize;
  varying vec2 vUv;
  float bayer(vec2 p) {
    vec2 q = mod(floor(p), 4.0);
    // 4x4 ordered dither
    return mod((q.x + q.y * 4.0) * 7.0, 16.0) / 16.0 - 0.47;
  }
  void main() {
    vec3 col = texture2D(uScene, vUv).rgb + texture2D(uGlow, vUv).rgb;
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
    gl_FragColor = vec4(mix(col, vec3(0.95, 0.98, 1.0), uWhite), 1.0);
  }
`;

/**
 * How strongly each halving of the picture glows, from tight to wide (summing to about the glow
 * the look was tuned with).
 */
const GLOW = [0.0, 0.58, 0.6, 0.74, 0.58, 0.44, 0.38] as const;

export class Post {
  readonly #renderer: WebGLRenderer;
  readonly #scene = hdrTarget(true);
  /** the bright parts at 1/2, 1/4, ... */
  readonly #down = GLOW.map(() => hdrTarget());
  readonly #up = GLOW.slice(1).map(() => hdrTarget());
  readonly #quad = new FullScreenQuad();
  readonly uniforms = {
    uScene: { value: null as Texture | null },
    uGlow: { value: null as Texture | null },
    uWhite: { value: 0 },
    uBeam: { value: 0 },
    uSize: { value: new Vector2(1, 1) },
  };
  readonly #bright = pass(BRIGHT, { uScene: this.uniforms.uScene });
  readonly #downPass = pass(DOWN, {
    uFrom: { value: null as Texture | null },
    uTexel: { value: new Vector2() },
  });
  readonly #upPass = pass(UP, {
    uFrom: { value: null as Texture | null },
    uSame: { value: null as Texture | null },
    uTexel: { value: new Vector2() },
    uKeep: { value: 1 },
    uWide: { value: 1 },
  });
  readonly #finish = pass(FINISH, this.uniforms);
  /** for benchmarks: draw without the glow */
  glow = true;

  constructor(renderer: WebGLRenderer) {
    this.#renderer = renderer;
  }

  setSize(w: number, h: number): void {
    this.#scene.setSize(w, h);
    const half = (n: number, i: number) => Math.max(1, Math.round(n / 2 ** (i + 1)));
    this.#down.forEach((t, i) => {
      t.setSize(half(w, i), half(h, i));
    });
    this.#up.forEach((t, i) => {
      t.setSize(half(w, i), half(h, i));
    });
    this.uniforms.uSize.value.set(w, h);
  }

  #draw(material: ShaderMaterial, to: WebGLRenderTarget | null): void {
    this.#renderer.setRenderTarget(to);
    this.#quad.material = material;
    this.#quad.render(this.#renderer);
  }

  render(scene: Scene, camera: Camera): void {
    const renderer = this.#renderer;
    renderer.setRenderTarget(this.#scene);
    renderer.render(scene, camera);
    this.uniforms.uScene.value = this.#scene.texture;
    // each target is painted over completely: no need to clear them
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    const [first, ...rest] = this.#down;
    if (first && this.glow) {
      this.#draw(this.#bright.material, first);
      let from = first;
      for (const to of rest) {
        this.#downPass.uniforms.uFrom.value = from.texture;
        this.#downPass.uniforms.uTexel.value.set(0.5 / to.width, 0.5 / to.height);
        this.#draw(this.#downPass.material, to);
        from = to;
      }
      const u = this.#upPass.uniforms;
      let wide: number = GLOW[GLOW.length - 1] ?? 0;
      for (let i = this.#up.length - 1; i >= 0; i--) {
        const same = this.#down[i];
        const to = this.#up[i];
        if (!same || !to) continue;
        u.uFrom.value = from.texture;
        u.uSame.value = same.texture;
        u.uTexel.value.set(0.5 / from.width, 0.5 / from.height);
        u.uKeep.value = GLOW[i] ?? 0;
        u.uWide.value = wide;
        this.#draw(this.#upPass.material, to);
        wide = 1;
        from = to;
      }
      this.uniforms.uGlow.value = from.texture;
    } else {
      this.uniforms.uGlow.value = null;
    }
    this.#draw(this.#finish.material, null);
    renderer.autoClear = clear;
  }

  dispose(): void {
    for (const t of [this.#scene, ...this.#down, ...this.#up]) t.dispose();
    for (const p of [this.#bright, this.#downPass, this.#upPass, this.#finish]) p.material.dispose();
    this.#quad.dispose();
  }
}

function pass<U extends Record<string, { value: unknown }>>(fragmentShader: string, uniforms: U) {
  return {
    uniforms,
    material: new ShaderMaterial({
      uniforms,
      vertexShader: VERTEX,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
    }),
  };
}
