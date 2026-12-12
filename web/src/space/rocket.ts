import {
  AdditiveBlending,
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
} from "three";
import { FADE_FROM, FADE_TO, SAUCER_RADIUS } from "$space/saucer";

/**
 * Now and then something other than a saucer crosses the sky: a rocket, nose first, its engine
 * burning. Two paint jobs: a retro one (cream, red nose and fins) and a steel starship (bare
 * stainless with a dark heat shield down one side). Shaded in hard bands like the saucers, and
 * fading into the haze the same way. Its long axis is local +y (the nose).
 */
export interface RocketPaint {
  readonly body: readonly [number, number, number];
  readonly accent: readonly [number, number, number];
  /** the dark side (the starship's heat shield); same as body for none */
  readonly shield: readonly [number, number, number];
  readonly fins: boolean;
}

export const ROCKET_PAINTS = {
  retro: { body: [0.86, 0.82, 0.72], accent: [0.78, 0.2, 0.18], shield: [0.86, 0.82, 0.72], fins: true },
  starship: { body: [0.68, 0.7, 0.76], accent: [0.6, 0.62, 0.68], shield: [0.13, 0.13, 0.17], fins: false },
} as const satisfies Record<string, RocketPaint>;

/** half the rocket's length, in its own units (times SAUCER_RADIUS) */
const HALF = 1.1;

export interface Rocket {
  readonly group: Group;
  readonly materials: ShaderMaterial[];
}

const vec = (c: readonly [number, number, number]) => new Vector3(...c);

export function makeRocket(paint: RocketPaint): Rocket {
  const group = new Group();
  const body = new ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: { value: 0 },
      uBody: { value: vec(paint.body) },
      uAccent: { value: vec(paint.accent) },
      uShield: { value: vec(paint.shield) },
      uFins: { value: paint.fins ? 1 : 0 },
      uAll: { value: 0 },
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
      uniform vec3 uBody;
      uniform vec3 uAccent;
      uniform vec3 uShield;
      uniform float uFins;
      uniform float uAll;
      varying vec3 vLocal;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vFar;
      float band(float x, float steps) { return floor(x * steps + 0.5) / steps; }
      void main() {
        vec3 n = normalize(vNormal);
        // the units here are the rocket's own (scaled by SAUCER_RADIUS)
        float y = vLocal.y / ${SAUCER_RADIUS.toFixed(1)};
        float a = atan(vLocal.z, vLocal.x);
        float key = max(0.0, dot(n, normalize(vec3(-0.4, 1.0, 0.3))));
        float light = band(0.3 + key * 0.75, 5.0);
        float rim = pow(1.0 - abs(dot(n, normalize(vView))), 3.0);
        vec3 col = uBody;
        // the heat shield down one side, the nose and a band round the waist in the accent
        if (cos(a) < -0.5) col = uShield;
        if (y > 0.62 || abs(y + 0.32) < 0.05) col = mix(col, uAccent, uFins);
        // panel seams
        if (fract(y * 5.0) < 0.05) col *= 0.75;
        vec3 glow = vec3(0.0);
        // a row of lit portholes
        float w = fract(a * 4.0 / 3.14159);
        if (abs(y - 0.3) < 0.06 && w > 0.35 && w < 0.65 && cos(a) > -0.1) glow += vec3(1.0, 0.8, 0.45);
        // the fins wear the accent all over
        if (uAll > 0.5) col = uAccent;
        // a hard highlight where the light glints off the metal
        float spec = pow(max(0.0, dot(reflect(-normalize(vView), n), normalize(vec3(-0.4, 1.0, 0.3)))), 18.0);
        col = col * light + vec3(0.95, 0.95, 1.0) * step(0.5, spec) * 0.45 + rim * vec3(0.35, 0.3, 0.8) * 0.5 + glow;
        gl_FragColor = vec4(col, 1.0 - vFar);
      }
    `,
  });
  const profile: [number, number][] = paint.fins
    ? [
        [0.0, -1.0],
        [0.2, -1.0],
        [0.28, -0.9],
        [0.32, -0.6],
        [0.33, 0.2],
        [0.3, 0.5],
        [0.24, 0.75],
        [0.14, 0.95],
        [0.0, HALF],
      ]
    : [
        // the starship: a long straight steel tube with a blunt round nose
        [0.0, -1.0],
        [0.3, -1.0],
        [0.3, 0.55],
        [0.28, 0.75],
        [0.22, 0.92],
        [0.12, 1.03],
        [0.0, HALF],
      ];
  const hull = new Mesh(
    new LatheGeometry(
      profile.map(([r, y]) => new Vector2(r * SAUCER_RADIUS, y * SAUCER_RADIUS)),
      32,
    ),
    body,
  );
  group.add(hull);
  // fins (the retro rocket) or small flaps (the starship), all in the body's material
  const fin = paint.fins ? new BoxGeometry(0.04, 0.55, 0.5) : new BoxGeometry(0.03, 0.3, 0.32);
  fin.scale(SAUCER_RADIUS, SAUCER_RADIUS, SAUCER_RADIUS);
  // the retro rocket's fins in its accent colour, the starship's flaps in its own steel
  const finMaterial = body.clone();
  finMaterial.uniforms = { ...body.uniforms, uAll: { value: paint.fins ? 1 : 0 } };
  const finCount = paint.fins ? 3 : 2;
  for (let i = 0; i < finCount; i++) {
    const a = (i / finCount) * Math.PI * 2;
    const m = new Mesh(fin, finMaterial);
    const out = paint.fins ? 0.42 : 0.36;
    m.position.set(
      Math.sin(a) * out * SAUCER_RADIUS,
      (paint.fins ? -0.75 : -0.7) * SAUCER_RADIUS,
      Math.cos(a) * out * SAUCER_RADIUS,
    );
    m.rotation.y = a;
    group.add(m);
    if (!paint.fins) {
      // and a pair up front
      const front = m.clone();
      front.position.y = 0.6 * SAUCER_RADIUS;
      front.scale.setScalar(0.7);
      group.add(front);
    }
  }
  // the engine's flame: a flickering cone of light out of the back
  const flame = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying float vAlong;
      varying float vFar;
      void main() {
        // 0 at the engine, 1 at the flame's tip (the cone's apex)
        vAlong = 0.5 + position.y / ${(0.9 * SAUCER_RADIUS).toFixed(2)};
        vec4 world = modelMatrix * vec4(position, 1.0);
        vFar = smoothstep(${FADE_FROM.toFixed(1)}, ${FADE_TO.toFixed(1)}, length(cameraPosition - world.xyz));
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying float vAlong;
      varying float vFar;
      void main() {
        float flicker = 0.8 + 0.2 * sin(uTime * 40.0 + vAlong * 12.0);
        vec3 col = mix(vec3(1.0, 0.95, 0.7), vec3(1.0, 0.35, 0.1), vAlong);
        gl_FragColor = vec4(col * (1.0 - vAlong) * flicker * (1.0 - vFar), 1.0);
      }
    `,
  });
  const cone = new Mesh(new ConeGeometry(0.22 * SAUCER_RADIUS, 0.9 * SAUCER_RADIUS, 16, 1, true), flame);
  // pointing backwards out of the engine
  cone.rotation.x = Math.PI;
  cone.position.y = -1.45 * SAUCER_RADIUS;
  group.add(cone);
  // the engine's bell under the tail
  const nozzleMaterial = body.clone();
  nozzleMaterial.uniforms = {
    ...body.uniforms,
    uBody: { value: vec([0.22, 0.22, 0.26]) },
    uShield: { value: vec([0.22, 0.22, 0.26]) },
    uAll: { value: 0 },
    uFins: { value: 0 },
  };
  const nozzle = new Mesh(
    new CylinderGeometry(0.15 * SAUCER_RADIUS, 0.24 * SAUCER_RADIUS, 0.22 * SAUCER_RADIUS, 16, 1, true),
    nozzleMaterial,
  );
  nozzle.position.y = -1.08 * SAUCER_RADIUS;
  group.add(nozzle);
  return { group, materials: [body, finMaterial, nozzleMaterial, flame] };
}
