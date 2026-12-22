import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3 } from "three";
import { RELATIVITY } from "$space/glsl";

/**
 * Stars at real depths around the ship, so they shift with parallax as it moves (and crowd ahead,
 * bluer, at high speed). They fill a box of side 2·REACH that wraps around the camera, so the ship
 * can travel forever (`uTravel`) without running out of them. Tiny square pixels for most; the
 * brightest get a four-point glint like in the painting.
 */
export const STAR_REACH = 520;

export function makeStars(count = 4200, seed = 3): { points: Points; material: ShaderMaterial } {
  let s = seed;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const position = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const colour = new Float32Array(count * 3);
  const palette: [number, number, number][] = [
    [1, 1, 1],
    [0.8, 0.82, 1],
    [0.78, 0.62, 1],
    [0.62, 0.9, 1],
    [1, 0.82, 0.95],
  ];
  for (let i = 0; i < count; i++) {
    const z = random() * 2 - 1;
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    const dist = 30 + random() ** 0.8 * (STAR_REACH * 1.6);
    position.set([r * Math.cos(a) * dist, z * dist, r * Math.sin(a) * dist], i * 3);
    const bright = random();
    size[i] = bright > 0.983 ? 9 + Math.floor(random() * 9) : bright > 0.9 ? 2 : 1;
    const c = palette[Math.floor(random() * palette.length)] ?? [1, 1, 1];
    const k = 0.45 + random() * 0.55;
    colour.set([c[0] * k, c[1] * k, c[2] * k], i * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  geometry.setAttribute("size", new BufferAttribute(size, 1));
  geometry.setAttribute("colour", new BufferAttribute(colour, 3));
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: {
      uBeta: { value: 0 },
      uTime: { value: 0 },
      uCamera: { value: new Vector3() },
      uTravel: { value: new Vector3() },
      uReach: { value: STAR_REACH },
    },
    vertexShader: /* glsl */ `
      ${RELATIVITY}
      attribute float size;
      attribute vec3 colour;
      uniform float uTime;
      uniform vec3 uCamera;
      uniform vec3 uTravel;
      uniform float uReach;
      varying vec3 vColour;
      varying float vGlint;
      varying float vSize;
      void main() {
        // wrap into the box around the camera
        vec3 rel = mod(position - uCamera - uTravel + uReach, 2.0 * uReach) - uReach;
        float fade = 1.0 - smoothstep(uReach * 0.75, uReach, max(abs(rel.x), max(abs(rel.y), abs(rel.z))));
        // the big glinting stars are far suns: always there, past any parallax
        if (size > 4.0) { rel = normalize(position) * uReach * 0.7; fade = 1.0; }
        vec4 view = viewMatrix * vec4(uCamera + rel, 1.0);
        float dist = length(view.xyz);
        vec3 dir = aberrate(view.xyz);
        vec3 c = colour * fade * (0.8 + 0.2 * sin(uTime * 1.7 + position.x * 3.1));
        if (uBeta > 1e-4) c = dopplerTint(c, doppler(view.xyz));
        vColour = c;
        vGlint = size > 4.0 ? 1.0 : 0.0;
        vSize = size;
        gl_Position = projectionMatrix * vec4(dir * dist, 1.0);
        // behind every ship and planet, however near its parallax makes it seem
        gl_Position.z = gl_Position.w * 0.99999;
        // near stars a little bigger
        gl_PointSize = (size + (dist < 60.0 && size < 4.0 ? 1.0 : 0.0));
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColour;
      varying float vGlint;
      varying float vSize;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float a = 1.0;
        if (vGlint > 0.5) {
          // a four-point glint: a bright core and thin spikes
          // in whole pixels: a bright 2-3 px core, one-pixel spikes fading out, a faint halo
          vec2 q = floor(p * vSize) + 0.5;
          float r = length(q);
          float core = r < 1.3 ? 1.0 : 0.0;
          float spike = (abs(q.x) < 0.6 || abs(q.y) < 0.6) ? pow(1.0 - min(1.0, r / (vSize * 0.5)), 1.6) : 0.0;
          float halo = 0.18 * (1.0 - smoothstep(0.0, vSize * 0.32, r));
          a = max(core, max(spike, halo));
          if (a < 0.02) discard;
        }
        gl_FragColor = vec4(vColour * a * (vGlint > 0.5 ? 1.8 : 1.0), 1.0);
      }
    `,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  return { points, material };
}
