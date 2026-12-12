import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  Points,
  ShaderMaterial,
  Vector2,
  Vector3,
} from "three";

/**
 * The flying saucer, as a real model so it looks right from any side, in particular from right
 * underneath while it pulls you up: a wide flattened disc in layered blue bands, a ring of lit
 * windows round the rim, a violet glass dome on top, and on its belly concentric hull plates, a
 * ring of lights and the glowing emitter. Shaded in a few hard bands like pixel art. With it: the
 * tractor beam, a cone of light from the emitter full of rising motes.
 *
 * The saucers drifting by in the distance come in a few models (the classic disc, a tall tiered
 * bell, a thin lens) and paint jobs (SAUCER_MODELS, SAUCER_PAINTS); the one that abducts you is
 * always the classic blue one.
 */
export const SAUCER_RADIUS = 16;
/** the emitter, in the saucer's local units (y down from the disc's middle) */
export const EMITTER_Y = -0.28 * SAUCER_RADIUS;
const BEAM_LENGTH = 70;
/** how far off a saucer starts to fade into the haze, and is gone */
export const FADE_FROM = 1700;
export const FADE_TO = 2600;

/**
 * A hull: its outline (radius, height; turned round the vertical axis) and where its parts begin
 * from the top down: the dome above `dome`, the disc's top above `top`, the rim of windows above
 * `rim`, the belly below.
 */
export interface SaucerModel {
  readonly profile: readonly (readonly [number, number])[];
  readonly dome: number;
  readonly top: number;
  readonly rim: number;
  /** a second row of windows round an upper tier, between these heights (if any) */
  readonly tier?: readonly [number, number];
}

type Rgb = readonly [number, number, number];

/**
 * a paint job: the disc's two bands, the dome's glass (low, high), the rim, the belly, the lit
 * windows (and every fifth one), the ring of lights under it, and how metallic it shines (0..1)
 */
export interface SaucerPaint {
  readonly bandA: Rgb;
  readonly bandB: Rgb;
  readonly domeLow: Rgb;
  readonly domeHigh: Rgb;
  readonly rim: Rgb;
  readonly belly: Rgb;
  readonly windows: Rgb;
  readonly accent: Rgb;
  readonly ring: Rgb;
  readonly metal: number;
}

const CLASSIC_PROFILE: [number, number][] = [
  [0.0, -0.28],
  [0.15, -0.28],
  [0.19, -0.23],
  [0.36, -0.2],
  [0.64, -0.12],
  [0.9, -0.05],
  [1.0, -0.01],
  [1.0, 0.02],
  [0.95, 0.05],
  [0.8, 0.1],
  [0.55, 0.15],
  [0.37, 0.18],
  [0.34, 0.2],
  [0.33, 0.28],
  [0.28, 0.37],
  [0.19, 0.44],
  [0.0, 0.47],
];

export const SAUCER_MODELS = {
  classic: { profile: CLASSIC_PROFILE, dome: 0.195, top: 0.035, rim: -0.015 },
  /** a tall bell: a tiered cabin on a narrower disc */
  bell: {
    profile: [
      [0.0, -0.2],
      [0.22, -0.2],
      [0.26, -0.16],
      [0.5, -0.12],
      [0.8, -0.05],
      [0.92, -0.02],
      [0.92, 0.03],
      [0.75, 0.08],
      [0.55, 0.12],
      [0.5, 0.2],
      [0.46, 0.26],
      [0.36, 0.3],
      [0.34, 0.34],
      [0.3, 0.44],
      [0.2, 0.54],
      [0.0, 0.58],
    ],
    dome: 0.31,
    top: 0.03,
    rim: -0.025,
  },
  /** a thin lens, wider, with a small bubble on top */
  lens: {
    profile: [
      [0.0, -0.16],
      [0.14, -0.16],
      [0.18, -0.13],
      [0.5, -0.09],
      [0.85, -0.035],
      [1.05, -0.005],
      [1.05, 0.015],
      [0.85, 0.045],
      [0.5, 0.09],
      [0.26, 0.12],
      [0.24, 0.135],
      [0.2, 0.2],
      [0.1, 0.24],
      [0.0, 0.25],
    ],
    dome: 0.125,
    top: 0.022,
    rim: -0.012,
  },
  /** the mothership (rare, and much bigger): a wide disc, a tiered cabin ringed with windows */
  mothership: {
    profile: [
      [0.0, -0.22],
      [0.3, -0.22],
      [0.36, -0.17],
      [0.7, -0.12],
      [1.0, -0.04],
      [1.0, 0.02],
      [0.86, 0.06],
      [0.62, 0.1],
      [0.6, 0.155],
      [0.58, 0.205],
      [0.44, 0.24],
      [0.42, 0.3],
      [0.3, 0.36],
      [0.16, 0.4],
      [0.0, 0.41],
    ],
    dome: 0.3,
    top: 0.03,
    rim: -0.02,
    tier: [0.15, 0.21],
  },
} as const satisfies Record<string, SaucerModel>;

export const SAUCER_PAINTS = {
  classic: {
    bandA: [0.27, 0.36, 0.78],
    bandB: [0.36, 0.46, 0.88],
    domeLow: [0.27, 0.18, 0.6],
    domeHigh: [0.55, 0.45, 0.95],
    rim: [0.2, 0.24, 0.55],
    belly: [0.1, 0.1, 0.27],
    windows: [0.55, 0.95, 1.0],
    accent: [1.0, 0.7, 0.35],
    ring: [0.6, 0.9, 1.0],
    metal: 0.2,
  },
  /** dark grey metal, amber glass and warm lights */
  gunmetal: {
    bandA: [0.3, 0.32, 0.36],
    bandB: [0.38, 0.4, 0.45],
    domeLow: [0.22, 0.1, 0.04],
    domeHigh: [0.95, 0.58, 0.25],
    rim: [0.18, 0.19, 0.22],
    belly: [0.08, 0.08, 0.1],
    windows: [1.0, 0.64, 0.28],
    accent: [1.0, 0.32, 0.22],
    ring: [1.0, 0.58, 0.28],
    metal: 0.6,
  },
  /** polished silver, a pale blue dome */
  chrome: {
    bandA: [0.6, 0.64, 0.72],
    bandB: [0.72, 0.76, 0.84],
    domeLow: [0.14, 0.3, 0.5],
    domeHigh: [0.55, 0.85, 1.0],
    rim: [0.3, 0.33, 0.4],
    belly: [0.14, 0.15, 0.2],
    windows: [0.62, 0.95, 1.0],
    accent: [1.0, 0.85, 0.42],
    ring: [0.62, 0.95, 1.0],
    metal: 0.9,
  },
  /** deep green, green-lit */
  emerald: {
    bandA: [0.12, 0.36, 0.31],
    bandB: [0.18, 0.46, 0.39],
    domeLow: [0.08, 0.24, 0.2],
    domeHigh: [0.55, 1.0, 0.76],
    rim: [0.08, 0.22, 0.2],
    belly: [0.04, 0.12, 0.11],
    windows: [0.66, 1.0, 0.62],
    accent: [1.0, 0.9, 0.42],
    ring: [0.56, 1.0, 0.72],
    metal: 0.35,
  },
  /** bronze plates, a rosy dome, golden lights */
  bronze: {
    bandA: [0.52, 0.36, 0.2],
    bandB: [0.63, 0.46, 0.27],
    domeLow: [0.3, 0.12, 0.1],
    domeHigh: [1.0, 0.62, 0.42],
    rim: [0.3, 0.19, 0.1],
    belly: [0.14, 0.09, 0.05],
    windows: [1.0, 0.86, 0.5],
    accent: [0.5, 0.9, 1.0],
    ring: [1.0, 0.8, 0.46],
    metal: 0.55,
  },
} as const satisfies Record<string, SaucerPaint>;

export interface Saucer {
  readonly group: Group;
  readonly materials: ShaderMaterial[];
  /** 0..1: the beam's strength */
  setBeam(strength: number): void;
}

const vec = (c: readonly [number, number, number]) => new Vector3(...c);

export function makeSaucer(
  model: SaucerModel = SAUCER_MODELS.classic,
  paint: SaucerPaint = SAUCER_PAINTS.classic,
): Saucer {
  const group = new Group();
  const hullMaterial = new ShaderMaterial({
    // far off, a saucer fades into the haze instead of popping out of existence
    transparent: true,
    uniforms: {
      uTime: { value: 0 },
      uBeam: { value: 0 },
      uParts: { value: new Vector3(model.dome, model.top, model.rim) },
      uBandA: { value: vec(paint.bandA) },
      uBandB: { value: vec(paint.bandB) },
      uDomeLow: { value: vec(paint.domeLow) },
      uDomeHigh: { value: vec(paint.domeHigh) },
      uRim: { value: vec(paint.rim) },
      uBelly: { value: vec(paint.belly) },
      uWindows: { value: vec(paint.windows) },
      uAccent: { value: vec(paint.accent) },
      uRing: { value: vec(paint.ring) },
      uMetal: { value: paint.metal },
      uTier: { value: new Vector2(...(model.tier ?? [1, 0])) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vFar;
      void main() {
        vLocal = position;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 world = modelMatrix * vec4(position, 1.0);
        vView = normalize(cameraPosition - world.xyz);
        vFar = smoothstep(${FADE_FROM.toFixed(1)}, ${FADE_TO.toFixed(1)}, length(cameraPosition - world.xyz));
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uBeam;
      // where the dome, the disc's top and the rim begin (from the top down)
      uniform vec3 uParts;
      uniform vec3 uBandA;
      uniform vec3 uBandB;
      uniform vec3 uDomeLow;
      uniform vec3 uDomeHigh;
      uniform vec3 uRim;
      uniform vec3 uBelly;
      uniform vec3 uWindows;
      uniform vec3 uAccent;
      uniform vec3 uRing;
      uniform float uMetal;
      // a second row of windows round an upper tier (empty when x > y)
      uniform vec2 uTier;
      varying float vFar;
      varying vec3 vLocal;
      varying vec3 vNormal;
      varying vec3 vView;
      const float PI = 3.14159265;
      float band(float x, float steps) { return floor(x * steps + 0.5) / steps; }
      void main() {
        vec3 n = normalize(vNormal);
        float r = length(vLocal.xz);
        float y = vLocal.y;
        float a = atan(vLocal.z, vLocal.x);
        // light: the nebula's glow from above, violet bounce from below, the beam on the belly
        float key = max(0.0, dot(n, normalize(vec3(-0.4, 1.0, 0.3))));
        float fill = max(0.0, dot(n, vec3(0.0, -1.0, 0.0)));
        float light = band(0.28 + key * 0.75 + fill * 0.35, 5.0);
        float rim = pow(1.0 - abs(dot(n, normalize(vView))), 3.0);
        vec3 col;
        vec3 glow = vec3(0.0);
        if (y > uParts.x) {
          // the glass dome
          col = mix(uDomeLow, uDomeHigh, smoothstep(uParts.x, uParts.x + 0.26, y));
          float spec = pow(max(0.0, dot(reflect(-normalize(vView), n), normalize(vec3(-0.4, 1.0, 0.3)))), 24.0);
          glow += vec3(0.8, 0.75, 1.0) * step(0.5, spec);
        } else if (y > uParts.y) {
          // the top of the disc: layered bands with panel seams
          float b = floor(r * 6.0);
          col = mod(b, 2.0) < 1.0 ? uBandA : uBandB;
          if (fract(r * 6.0) < 0.07) col *= 0.55;
          if (fract(a * 12.0 / PI) < 0.04) col *= 0.7;
        } else if (y > uParts.z) {
          // the rim: a ring of lit windows
          col = uRim;
          float w = fract(a * 15.0 / PI);
          float mid = (uParts.y + uParts.z) * 0.5;
          if (w > 0.25 && w < 0.75 && abs(y - mid) < (uParts.y - uParts.z) * 0.32) {
            bool amber = mod(floor(a * 15.0 / PI), 5.0) < 1.0;
            glow += amber ? uAccent : uWindows;
          }
        } else {
          // the belly: dark hull plates in rings, ribs, a ring of lights, the emitter
          col = uBelly;
          float ring = floor(r * 7.0);
          col *= mod(ring, 2.0) < 1.0 ? 1.0 : 1.5;
          if (fract(r * 7.0) < 0.08) col *= 0.35;
          if (fract(a * 8.0 / PI) < 0.03) col *= 0.45;
          // hatches and vents on alternate plates
          if (mod(ring, 2.0) > 0.5 && fract(a * 4.0 / PI + 0.25) < 0.12) col = uRim * vec3(1.0, 0.92, 0.91);
          float lights = fract(a * 10.0 / PI);
          if (abs(r - 0.6) < 0.025 && lights > 0.3 && lights < 0.7) {
            // a soft pulse running round the ring (not hard on/off: up close the lights are big,
            // and blinking them would flicker the whole screen)
            float pulse = 0.5 + 0.5 * sin(uTime * 2.2 - floor(a * 10.0 / PI) * 0.9);
            glow += uRing * (0.72 + 0.28 * pulse);
          }
          if (r < 0.19) {
            // the emitter: a lens, and while the beam is on a blinding light
            col = vec3(0.35, 0.65, 0.95);
            float lens = 1.0 - smoothstep(0.0, 0.17, r);
            glow += vec3(0.75, 0.95, 1.0) * (0.3 + uBeam * 1.2) * lens * lens;
          }
          // the beam's own light on the belly near the emitter
          col += vec3(0.15, 0.25, 0.45) * uBeam * (1.0 - smoothstep(0.15, 0.4, r));
        }
        // the tier's own row of windows
        if (y > uTier.x && y < uTier.y) {
          float w2 = fract(a * 24.0 / PI);
          if (w2 > 0.3 && w2 < 0.7 && abs(y - (uTier.x + uTier.y) * 0.5) < (uTier.y - uTier.x) * 0.3) glow += uWindows * 0.9;
        }
        // metal catches the light in a hard highlight (glass has its own)
        if (y <= uParts.x) {
          float sheen = pow(max(0.0, dot(reflect(-normalize(vView), n), normalize(vec3(-0.4, 1.0, 0.3)))), 14.0);
          col += vec3(0.9, 0.9, 1.0) * step(0.55, sheen) * uMetal * 0.35;
        }
        col = col * light + rim * vec3(0.4, 0.35, 0.9) * 0.6 + glow;
        gl_FragColor = vec4(col, 1.0 - vFar);
      }
    `,
  });
  const hull = new Mesh(
    new LatheGeometry(
      model.profile.map(([r, y]) => new Vector2(r, y)),
      96,
    ),
    hullMaterial,
  );
  hull.scale.setScalar(SAUCER_RADIUS);
  group.add(hull);

  // the tractor beam: a cone from the emitter, downwards
  const beamMaterial = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uBeam: { value: 0 } },
    vertexShader: /* glsl */ `
      varying float vAlong;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vAngle;
      void main() {
        vAlong = 0.5 - position.y / ${BEAM_LENGTH.toFixed(1)}; // 0 at the emitter, 1 at the far end
        vAngle = atan(position.z, position.x);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 world = modelMatrix * vec4(position, 1.0);
        vView = normalize(cameraPosition - world.xyz);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uBeam;
      varying float vAlong;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vAngle;
      void main() {
        float edge = 1.0 - abs(dot(normalize(vNormal), normalize(vView)));
        float body = 0.06 + 0.94 * pow(edge, 2.5);
        // rings of light travelling up the beam, and soft vertical rays
        float rings = 0.75 + 0.25 * sin(vAlong * 60.0 + uTime * 9.0);
        float rays = 0.8 + 0.2 * sin(vAngle * 11.0 + uTime * 0.7) * sin(vAngle * 5.0 - uTime * 0.4);
        float fall = pow(1.0 - vAlong, 1.4);
        vec3 col = mix(vec3(0.35, 0.6, 1.0), vec3(0.85, 0.97, 1.0), fall);
        gl_FragColor = vec4(col * body * rings * rays * fall * uBeam * 0.4, 1.0);
      }
    `,
  });
  const beam = new Mesh(
    new CylinderGeometry(SAUCER_RADIUS * 0.17, 30, BEAM_LENGTH, 64, 1, true),
    beamMaterial,
  );
  beam.position.y = EMITTER_Y - BEAM_LENGTH / 2;
  group.add(beam);

  // motes drifting up the beam
  const count = 500;
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) seeds.set([Math.random(), Math.random(), Math.random()], i * 3);
  const motesGeometry = new BufferGeometry();
  motesGeometry.setAttribute("position", new BufferAttribute(seeds, 3));
  const motesMaterial = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uBeam: { value: 0 }, uPixel: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPixel;
      varying float vA;
      void main() {
        // position.xyz are seeds: height along the beam, angle, distance from its axis
        float along = fract(position.x - uTime * (0.08 + position.z * 0.1));
        float radius = mix(${(SAUCER_RADIUS * 0.17).toFixed(2)}, 30.0, along) * sqrt(position.z) * 0.95;
        float a = position.y * 6.2832 + uTime * 0.3;
        vec3 p = vec3(cos(a) * radius, ${EMITTER_Y.toFixed(2)} - along * ${BEAM_LENGTH.toFixed(1)}, sin(a) * radius);
        vA = sin(along * 3.14159);
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = (length(view.xyz) < 25.0 ? 2.0 : 1.0) * uPixel;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uBeam;
      varying float vA;
      void main() {
        gl_FragColor = vec4(vec3(0.8, 0.95, 1.0) * vA * uBeam, 1.0);
      }
    `,
  });
  const motes = new Points(motesGeometry, motesMaterial);
  motes.frustumCulled = false;
  group.add(motes);

  const materials = [hullMaterial, beamMaterial, motesMaterial];
  return {
    group,
    materials,
    setBeam(strength) {
      for (const m of materials) {
        const u = m.uniforms.uBeam;
        if (u) u.value = strength;
      }
      beam.visible = strength > 0;
      motes.visible = strength > 0;
    },
  };
}
