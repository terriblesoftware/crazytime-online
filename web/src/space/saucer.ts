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
} from "three";

/**
 * The flying saucer, as a real model so it looks right from any side, in particular from right
 * underneath while it pulls you up: a wide flattened disc in layered blue bands, a ring of lit
 * windows round the rim, a violet glass dome on top, and on its belly concentric hull plates, a
 * ring of lights and the glowing emitter. Shaded in a few hard bands like pixel art. With it: the
 * tractor beam, a cone of light from the emitter full of rising motes.
 */
export const SAUCER_RADIUS = 16;
/** the emitter, in the saucer's local units (y down from the disc's middle) */
export const EMITTER_Y = -0.28 * SAUCER_RADIUS;
const BEAM_LENGTH = 70;
/** how far off a saucer starts to fade into the haze, and is gone */
export const FADE_FROM = 1700;
export const FADE_TO = 2600;

const PROFILE: [number, number][] = [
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

export interface Saucer {
  readonly group: Group;
  readonly materials: ShaderMaterial[];
  /** 0..1: the beam's strength */
  setBeam(strength: number): void;
}

export function makeSaucer(): Saucer {
  const group = new Group();
  const hullMaterial = new ShaderMaterial({
    // far off, a saucer fades into the haze instead of popping out of existence
    transparent: true,
    uniforms: { uTime: { value: 0 }, uBeam: { value: 0 } },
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
        if (y > 0.195) {
          // the glass dome
          col = mix(vec3(0.27, 0.18, 0.6), vec3(0.55, 0.45, 0.95), smoothstep(0.2, 0.46, y));
          float spec = pow(max(0.0, dot(reflect(-normalize(vView), n), normalize(vec3(-0.4, 1.0, 0.3)))), 24.0);
          glow += vec3(0.8, 0.75, 1.0) * step(0.5, spec);
        } else if (y > 0.035) {
          // the top of the disc: layered blue bands with panel seams
          float b = floor(r * 6.0);
          col = mod(b, 2.0) < 1.0 ? vec3(0.27, 0.36, 0.78) : vec3(0.36, 0.46, 0.88);
          if (fract(r * 6.0) < 0.07) col *= 0.55;
          if (fract(a * 12.0 / PI) < 0.04) col *= 0.7;
        } else if (y > -0.015) {
          // the rim: a ring of lit windows
          col = vec3(0.2, 0.24, 0.55);
          float w = fract(a * 15.0 / PI);
          if (w > 0.25 && w < 0.75 && abs(y - 0.01) < 0.016) {
            bool amber = mod(floor(a * 15.0 / PI), 5.0) < 1.0;
            glow += amber ? vec3(1.0, 0.7, 0.35) : vec3(0.55, 0.95, 1.0);
          }
        } else {
          // the belly: dark hull plates in rings, ribs, a ring of lights, the emitter
          col = vec3(0.1, 0.1, 0.27);
          float ring = floor(r * 7.0);
          col *= mod(ring, 2.0) < 1.0 ? 1.0 : 1.5;
          if (fract(r * 7.0) < 0.08) col *= 0.35;
          if (fract(a * 8.0 / PI) < 0.03) col *= 0.45;
          // hatches and vents on alternate plates
          if (mod(ring, 2.0) > 0.5 && fract(a * 4.0 / PI + 0.25) < 0.12) col = vec3(0.2, 0.22, 0.5);
          float lights = fract(a * 10.0 / PI);
          if (abs(r - 0.6) < 0.025 && lights > 0.3 && lights < 0.7) {
            // a soft pulse running round the ring (not hard on/off: up close the lights are big,
            // and blinking them would flicker the whole screen)
            float pulse = 0.5 + 0.5 * sin(uTime * 2.2 - floor(a * 10.0 / PI) * 0.9);
            glow += vec3(0.6, 0.9, 1.0) * (0.72 + 0.28 * pulse);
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
        col = col * light + rim * vec3(0.4, 0.35, 0.9) * 0.6 + glow;
        gl_FragColor = vec4(col, 1.0 - vFar);
      }
    `,
  });
  const hull = new Mesh(
    new LatheGeometry(
      PROFILE.map(([r, y]) => new Vector2(r, y)),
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
