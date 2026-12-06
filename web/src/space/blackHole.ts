import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  LineSegments,
  Mesh,
  Points,
  RingGeometry,
  ShaderMaterial,
  Vector3,
} from "three";
import { NOISE } from "$space/glsl";

/**
 * The gravity well: a black hole with a swirling violet accretion disk, sitting in a sheet of
 * glowing space-time grid that is pulled down into a funnel and twisted into a vortex around it.
 * Real geometry, so it is seen in true perspective from wherever the ship is. The light bending
 * itself (the dark shadow and the lensed ring) is done on the finished frame by the lens pass.
 */
export interface BlackHole {
  readonly group: Group;
  /** the hole's centre, world space */
  readonly centre: Vector3;
  /** its shadow's radius, world units */
  readonly radius: number;
  readonly materials: ShaderMaterial[];
}

const RADIUS = 16;
/** how far the grid sheet spreads around the hole */
const SPREAD = 900;
const STEP = 30;

/** the sheet's shape around the hole: down into the funnel, twisted near the middle */
function warp(x: number, z: number): [number, number, number] {
  const r = Math.hypot(x, z);
  const twist = 2.6 / (1 + (r / 60) ** 1.4);
  const a = Math.atan2(z, x) + twist;
  const pull = r * (1 - 0.35 / (1 + (r / 40) ** 2)); // grid lines crowd in towards the throat
  const depth = -2400 / (r + 24) + 2400 / (SPREAD + 24);
  return [Math.cos(a) * pull, depth, Math.sin(a) * pull];
}

function gridGeometry(): BufferGeometry {
  const lines: number[] = [];
  const along: number[] = [];
  const segment = 6;
  for (let i = -SPREAD; i <= SPREAD; i += STEP) {
    for (let j = -SPREAD; j < SPREAD; j += segment) {
      for (const [a, b] of [
        [i, j],
        [i, j + segment],
      ] as const) {
        // lines along z, then along x
        lines.push(...warp(a, b));
        along.push(Math.hypot(a, b));
      }
      for (const [a, b] of [
        [j, i],
        [j + segment, i],
      ] as const) {
        lines.push(...warp(a, b));
        along.push(Math.hypot(a, b));
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(lines), 3));
  geometry.setAttribute("spread", new BufferAttribute(new Float32Array(along), 1));
  return geometry;
}

/** bright sparks at some of the grid's crossings */
function nodeGeometry(seed = 5): BufferGeometry {
  let s = seed;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const points: number[] = [];
  const flat: number[] = [];
  for (let i = -SPREAD; i <= SPREAD; i += STEP) {
    for (let j = -SPREAD; j <= SPREAD; j += STEP) {
      if (random() > 0.16) continue;
      points.push(...warp(i, j));
      flat.push(Math.hypot(i, j));
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
  geometry.setAttribute("spread", new BufferAttribute(new Float32Array(flat), 1));
  return geometry;
}

export function makeBlackHole(centre: Vector3, tilt: Vector3): BlackHole {
  const group = new Group();
  group.position.copy(centre);
  // the sheet's "up": the funnel opens along it
  group.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), tilt.clone().normalize());

  const fade = /* glsl */ `
    float sheetFade(float spread, float dist) {
      // bright near the well, fading far out on the sheet and far from the camera
      float near = 1.0 - smoothstep(${(SPREAD * 0.35).toFixed(1)}, ${SPREAD.toFixed(1)}, spread);
      float throat = smoothstep(${(RADIUS * 1.2).toFixed(1)}, ${(RADIUS * 3.0).toFixed(1)}, spread);
      return near * throat * (0.35 + 0.65 * (1.0 - smoothstep(150.0, 1100.0, dist)));
    }
  `;
  const gridMaterial = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float spread;
      varying float vSpread;
      varying float vDist;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vSpread = spread;
        vDist = length(view.xyz);
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uFade;
      varying float vSpread;
      varying float vDist;
      ${fade}
      void main() {
        float f = sheetFade(vSpread, vDist);
        // a slow pulse running down into the well
        float pulse = 0.75 + 0.25 * sin(vSpread * 0.05 + uTime * 1.4);
        float hot = 1.0 - smoothstep(20.0, 160.0, vSpread);
        vec3 col = mix(vec3(0.36, 0.2, 0.85), vec3(0.85, 0.55, 1.0), hot);
        gl_FragColor = vec4(col * f * pulse * 0.36 * uFade, 1.0);
      }
    `,
  });
  const grid = new LineSegments(gridGeometry(), gridMaterial);
  grid.frustumCulled = false;
  group.add(grid);

  const nodeMaterial = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPixel: { value: 1 }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float spread;
      uniform float uPixel;
      uniform float uTime;
      varying float vF;
      ${fade}
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vF = sheetFade(spread, length(view.xyz)) * (0.6 + 0.4 * sin(uTime * 2.3 + spread));
        gl_Position = projectionMatrix * view;
        gl_PointSize = 7.0 * uPixel;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      varying float vF;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float core = 1.0 - smoothstep(0.0, 0.14, length(p));
        float spikes = max(1.0 - smoothstep(0.0, 0.07, abs(p.x)), 1.0 - smoothstep(0.0, 0.07, abs(p.y)));
        spikes *= 1.0 - smoothstep(0.08, 0.5, length(p));
        float a = max(core, spikes * 0.6) * vF;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vec3(0.85, 0.6, 1.0) * a * uFade, 1.0);
      }
    `,
  });
  const nodes = new Points(nodeGeometry(), nodeMaterial);
  nodes.frustumCulled = false;
  group.add(nodes);

  // the accretion disk: a flat ring of hot gas streaming round, in the sheet's plane
  const diskMaterial = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vPos;
      void main() {
        vPos = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      ${NOISE}
      uniform float uTime;
      uniform float uFade;
      varying vec2 vPos;
      void main() {
        float r = length(vPos) / ${RADIUS.toFixed(1)};
        float a = atan(vPos.y, vPos.x);
        // gas streams round faster near the hole: spiral arms
        float swirl = a + uTime * (1.6 / r) + log(r) * 2.2;
        float arms = fbm(vec3(cos(swirl) * 1.5, sin(swirl) * 1.5, r * 1.3)) * 0.5 + 0.5;
        float streaks = pow(1.0 - abs(snoise(vec3(swirl * 3.0, r * 5.0, uTime * 0.2))), 6.0);
        float inner = smoothstep(1.4, 2.0, r);
        float outer = 1.0 - smoothstep(2.5, 6.0, r);
        float heat = 1.0 - smoothstep(1.8, 5.5, r);
        vec3 col = mix(vec3(0.32, 0.12, 0.85), vec3(1.0, 0.78, 1.0), heat * heat);
        float k = inner * outer * (arms * 0.6 + streaks * 0.8) * (0.25 + heat * 0.6);
        gl_FragColor = vec4(col * k * uFade, 1.0);
      }
    `,
  });
  const disk = new Mesh(new RingGeometry(RADIUS * 1.3, RADIUS * 6, 128, 8), diskMaterial);
  disk.rotation.x = -Math.PI / 2;
  group.add(disk);

  // the funnel's throat sits under the disk: put the hole (and so the disk) at the throat
  const throat = warp(RADIUS * 2, 0)[1];
  grid.position.y = -throat;
  nodes.position.y = -throat;

  return {
    group,
    centre: centre.clone(),
    radius: RADIUS,
    materials: [gridMaterial, nodeMaterial, diskMaterial],
  };
}
