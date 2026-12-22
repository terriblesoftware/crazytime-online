import { DoubleSide, Group, Mesh, RingGeometry, ShaderMaterial, SphereGeometry, Vector3 } from "three";
import { GAS, gas } from "$space/gas";

/** a striped giant with rings and a small moon, far off */
export function makePlanet(): { group: Group; update: (t: number) => void } {
  const at = new Vector3(300, 165, -620);
  const light = new Vector3(-0.72, 0.5, 0.48).normalize();
  const common = { uGas: { value: gas() }, uLight: { value: light }, uTime: { value: 0 } };
  const ball = new ShaderMaterial({
    uniforms: common,
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vL; varying vec3 vV;
      void main() {
        vL = normalize(position);
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 w = modelMatrix * vec4(position, 1.0);
        vV = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      ${GAS} uniform vec3 uLight; uniform float uTime;
      varying vec3 vN; varying vec3 vL; varying vec3 vV;
      void main() {
        float lon = atan(vL.z, vL.x) / 6.2831853;
        float lat = asin(clamp(vL.y, -1.0, 1.0)) / 3.14159;
        float px = length(fwidth(vL)) * 0.3;
        // belts drift past each other, their edges curling
        float belt = floor((lat + 0.5) * 14.0);
        float drift = uTime * 0.0025 * (mod(belt, 2.0) * 2.0 - 1.0);
        vec2 curl = gasAt(vec2(lon * 3.0 + drift, lat * 2.0), px).rb - 0.5;
        float v = gasAt(vec2(lon + drift * 0.4, lat * 1.6 + curl.x * 0.12), px).g;
        float w = gasAt(vec2(lon * 2.0 + curl.y * 0.12, lat * 3.1 + curl.x * 0.1), px).r;
        vec3 col = mix(vec3(0.2, 0.12, 0.44), vec3(0.62, 0.4, 0.78), smoothstep(0.2, 0.75, v));
        col = mix(col, vec3(0.95, 0.68, 0.72), smoothstep(0.55, 0.85, w) * 0.6);
        // one long-lived storm
        vec2 storm = vec2((fract(lon + 0.62 + uTime * 0.0015) - 0.5) * 6.0, (lat + 0.13) * 13.0);
        float eye = length(storm);
        col = mix(col, vec3(1.0, 0.62, 0.52), (1.0 - smoothstep(0.35, 0.6, eye)) * 0.85);
        col *= 1.0 - 0.45 * (smoothstep(0.42, 0.55, eye) - smoothstep(0.58, 0.8, eye));
        float day = dot(vN, uLight);
        float lit = floor((smoothstep(-0.12, 0.85, day)) * 9.0 + 0.5) / 9.0;
        // the rings' shadow across it
        float shade = smoothstep(0.015, 0.03, abs(lat + 0.055 + 0.03 * dot(vN, vec3(1.0, 0.0, 0.0))));
        float rim = pow(1.0 - max(0.0, dot(normalize(vN), normalize(vV))), 3.0);
        col = col * (0.02 + lit * 0.85 * mix(0.45, 1.0, shade)) * 1.25 + vec3(0.5, 0.42, 1.0) * rim * (0.06 + 0.8 * smoothstep(-0.25, 0.5, day));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const rings = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: common,
    vertexShader:
      "varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `
      ${GAS} uniform vec3 uLight;
      varying vec2 vP;
      void main() {
        float r = length(vP) / 62.0;
        float px = fwidth(r) * 1.9;
        float grain = gasAt(vec2(0.13, r * 1.9), px).g * 0.6 + gasAt(vec2(0.6, r * 5.3), px).g * 0.4;
        float a = smoothstep(1.32, 1.36, r) * (1.0 - smoothstep(2.3, 2.42, r)) * smoothstep(0.22, 0.6, grain);
        a *= 1.0 - (smoothstep(1.87, 1.89, r) - smoothstep(1.95, 1.97, r));
        // the planet's shadow falls across them behind it
        vec2 l = normalize(vec2(-0.72, -0.48));
        float behind = dot(vP / 62.0, -l);
        float across = abs(dot(vP / 62.0, vec2(-l.y, l.x)));
        float dark = step(0.0, behind) * (1.0 - smoothstep(0.92, 1.02, across));
        vec3 col = mix(vec3(0.42, 0.32, 0.62), vec3(0.92, 0.78, 0.86), grain);
        gl_FragColor = vec4(col * (1.0 - dark * 0.93) * 0.85, a * 0.85);
      }
    `,
  });
  const group = new Group();
  group.position.copy(at);
  group.rotation.set(0.5, 0, -0.36);
  const globe = new Mesh(new SphereGeometry(62, 64, 40), ball);
  const ring = new Mesh(new RingGeometry(80, 152, 128, 1), rings);
  ring.rotation.x = -Math.PI / 2;
  const moon = new Mesh(new SphereGeometry(8, 24, 16), ball);
  group.add(globe, ring, moon);
  return {
    group,
    update(t) {
      common.uTime.value = t;
      moon.position.set(Math.cos(t * 0.03 + 2.4) * 205, 14, Math.sin(t * 0.03 + 2.4) * 205);
    },
  };
}
