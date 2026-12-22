import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  LineSegments,
  Mesh,
  PlaneGeometry,
  Points,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Camera,
} from "three";
import { GAS, gas } from "$space/gas";

/**
 * The gravity well: a black hole in a sheet of glowing space-time grid that is pulled down into a
 * funnel and twisted into a vortex around it. Its gas crosses in front of the shadow, and light from
 * the disk's far side is bent up over the top and under the bottom: the bright arch. Real geometry,
 * so it is seen in true perspective from wherever the ship is. The sky behind it is bent by the sky
 * itself (space/sky.ts).
 */
export interface BlackHole {
  readonly group: Group;
  /** the hole's centre, world space */
  readonly centre: Vector3;
  /** its shadow's radius, world units */
  readonly radius: number;
  readonly materials: ShaderMaterial[];
  /** turn what always faces the viewer (every frame, once the camera has moved) */
  readonly face: (camera: Camera) => void;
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

/** glowing, see-through things */
const additive = (vertexShader: string, fragmentShader: string) =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uGas: { value: gas() } },
    vertexShader,
    fragmentShader,
  });

/** `tilt`: which way the grid's funnel opens; `diskTilt`: the axis the gas turns round */
export function makeBlackHole(centre: Vector3, tilt: Vector3, diskTilt: Vector3): BlackHole {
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
    uniforms: { uTime: { value: 0 } },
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
      varying float vSpread;
      varying float vDist;
      ${fade}
      void main() {
        float f = sheetFade(vSpread, vDist);
        // a slow pulse running down into the well
        float pulse = 0.75 + 0.25 * sin(vSpread * 0.05 + uTime * 1.4);
        float hot = 1.0 - smoothstep(20.0, 160.0, vSpread);
        vec3 col = mix(vec3(0.5, 0.24, 0.95), vec3(0.9, 0.6, 1.0), hot);
        gl_FragColor = vec4(col * f * pulse * 0.36, 1.0);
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
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float spread;
      uniform float uTime;
      varying float vF;
      ${fade}
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vF = sheetFade(spread, length(view.xyz)) * (0.6 + 0.4 * sin(uTime * 2.3 + spread));
        gl_Position = projectionMatrix * view;
        gl_PointSize = 7.0;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vF;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float core = 1.0 - smoothstep(0.0, 0.14, length(p));
        float spikes = max(1.0 - smoothstep(0.0, 0.07, abs(p.x)), 1.0 - smoothstep(0.0, 0.07, abs(p.y)));
        spikes *= 1.0 - smoothstep(0.08, 0.5, length(p));
        float a = max(core, spikes * 0.6) * vF;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vec3(0.85, 0.6, 1.0) * a, 1.0);
      }
    `,
  });
  const nodes = new Points(nodeGeometry(), nodeMaterial);
  nodes.frustumCulled = false;
  group.add(nodes);

  // the shadow: nothing comes back from inside it
  const shadow = new Mesh(
    new SphereGeometry(RADIUS * 1.05, 40, 24),
    new ShaderMaterial({
      vertexShader: "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "void main() { gl_FragColor = vec4(0.0, 0.0, 0.004, 1.0); }",
    }),
  );
  group.add(shadow);

  // the accretion disk: rings of hot gas streaming round, brighter on the side turning towards you
  const HEAT = /* glsl */ `
    ${GAS}
    uniform float uTime;
    // white-hot inside, through pink and violet to a deep blue-violet edge
    vec3 heat(float k) {
      vec3 c = mix(vec3(0.16, 0.05, 0.6), vec3(0.62, 0.18, 1.0), smoothstep(0.0, 0.4, k));
      c = mix(c, vec3(1.0, 0.5, 0.82), smoothstep(0.35, 0.72, k));
      return mix(c, vec3(1.0, 0.93, 0.86), smoothstep(0.7, 1.0, k));
    }
    float streams(float a, float r, float speed, float px) {
      // rings of gas, faster further in, each streaked along the way it runs
      float x = a / 6.2831853 + log(r) * 0.22;
      float slow = gasAt(vec2(x * 2.0 - uTime * speed, r * 0.55), px).r;
      float fine = gasAt(vec2(x - uTime * speed * 0.6, r * 1.3 + 0.37), px).g;
      return smoothstep(0.24, 0.8, slow * 0.65 + fine * 0.45);
    }
  `;
  const disk = additive(
    /* glsl */ `
      varying vec2 vPos;
      varying float vTowards;
      void main() {
        vPos = position.xy;
        vec3 way = normalize(mat3(modelMatrix) * vec3(-position.y, position.x, 0.0));
        vec4 world = modelMatrix * vec4(position, 1.0);
        vTowards = dot(way, normalize(cameraPosition - world.xyz));
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    /* glsl */ `
      ${HEAT}
      varying vec2 vPos;
      varying float vTowards;
      void main() {
        float r = length(vPos) / ${RADIUS.toFixed(1)};
        float px = fwidth(r);
        float g = streams(atan(vPos.y, vPos.x), r, 0.09, px);
        float near = 1.0 - smoothstep(1.5, 6.4, r);
        float k = smoothstep(1.42, 1.6, r) * (1.0 - smoothstep(3.0, 6.4, r));
        // gaps between the rings
        k *= 0.45 + 0.55 * smoothstep(0.1, 0.5, gasAt(vec2(0.31, r * 0.9), px).g);
        float beam = pow(1.0 + vTowards * 0.24, 3.0);
        gl_FragColor = vec4(heat(near * (0.55 + 0.5 * g) * mix(0.8, 1.15, vTowards * 0.5 + 0.5)) * k * (0.03 + g * g * 1.25) * (0.46 + near * 0.26) * beam * 0.64, 1.0);
      }
    `,
  );
  const diskMesh = new Mesh(new RingGeometry(RADIUS * 1.4, RADIUS * 6.4, 128, 1), disk);
  // seen flatter than the grid it lies in, so it crosses in front of the shadow
  diskMesh.position.copy(centre);
  diskMesh.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), diskTilt);
  diskMesh.renderOrder = 3;
  // the disk's far side, seen bent round the hole; always faces you
  const arch = additive(
    /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    /* glsl */ `
      ${HEAT}
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0 * 2.6;
        float r = length(p);
        float px = fwidth(r);
        float a = atan(p.y, p.x);
        float up = p.y / max(r, 1e-3);
        // a tall arch over the top, a thin one under
        float reach = mix(0.16, 0.75, smoothstep(-0.7, 0.9, up));
        float k = (r - 1.1) / reach;
        float g = streams(a, r * 1.4, 0.12, px);
        float body = smoothstep(0.0, 0.12, k) * pow(max(0.0, 1.0 - k), 1.6);
        float beam = 1.0 - 0.3 * p.x / max(r, 1e-3);
        vec3 col = heat((1.0 - k) * (0.7 + 0.35 * g)) * body * (0.12 + g * 0.8) * beam * 0.95;
        // the photon ring: light that went all the way round
        float wide = max(0.028, px * 0.6);
        float x = (r - 1.06 - wide) / wide;
        col += vec3(1.0, 0.86, 0.95) * exp(-x * x) * 0.85 * beam;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  );
  const archMesh = new Mesh(new PlaneGeometry(RADIUS * 5.2, RADIUS * 5.2), arch);
  archMesh.position.copy(centre);
  archMesh.renderOrder = 2;

  // the funnel's throat sits under the disk: put the hole (and so the disk) at the throat
  const throat = warp(RADIUS * 2, 0)[1];
  grid.position.y = -throat;
  nodes.position.y = -throat;

  // everything glowing is drawn from back to front over the shadow
  grid.renderOrder = nodes.renderOrder = 1;
  const all = new Group();
  all.add(group, archMesh, diskMesh);
  const up = new Vector3();
  return {
    group: all,
    centre: centre.clone(),
    radius: RADIUS,
    materials: [gridMaterial, nodeMaterial, disk, arch],
    face(camera) {
      archMesh.quaternion.copy(camera.quaternion);
      // the arch rises along the disk's axis, as seen on screen
      up.copy(diskTilt).transformDirection(camera.matrixWorldInverse);
      archMesh.rotateZ(Math.atan2(-up.x, up.y));
    },
  };
}
