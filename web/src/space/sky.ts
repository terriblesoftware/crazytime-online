import {
  BackSide,
  CubeCamera,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Mesh,
  RGBFormat,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLCubeRenderTarget,
  type CubeTexture,
  type WebGLRenderer,
} from "three";
import { NOISE, RELATIVITY } from "$space/glsl";

/**
 * The far sky: everything too distant to show parallax. Banks of violet cloud lit from one side,
 * drifting from indigo to rose, with thin bright filaments, dark dust lanes and a fine dust of
 * faint stars. It is expensive noise, so it is painted once into a cube map at high resolution;
 * every frame only looks it up, in the direction each pixel sees: bent round the black hole, and
 * by aberration at speed.
 */
const PAINT = /* glsl */ `
  ${NOISE}
  uniform float uSeed;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    vec3 o = vec3(uSeed * 13.7, uSeed * 5.1, uSeed * 9.3);
    vec3 q = d * 1.1 + o;
    vec3 warp = vec3(fbm(q), fbm(q + vec3(5.2, 1.3, 2.8)), fbm(q + vec3(9.1, 4.7, 2.7)));
    vec3 p = d * 1.35 + warp * 0.9 + o;
    vec3 col = vec3(0.012, 0.006, 0.038);
    float bank = smoothstep(-0.35, 0.75, fbm(p * 0.8));
    float front = smoothstep(-0.25, 0.8, fbm(p * 1.5 + vec3(4.0)));
    // cloud is thicker away from the light: comparing two nearby spots shades it like a relief
    vec3 sun = normalize(vec3(-0.5, 0.7, 0.2));
    float relief = clamp(0.5 + (fbm(p * 1.5 + vec3(4.0)) - fbm((p + sun * 0.09) * 1.5 + vec3(4.0))) * 1.5, 0.0, 1.0);
    float grain = 0.5 + 0.5 * fbm(p * 5.0 + warp * 2.0);
    // the colour drifts across the sky: indigo, violet, a blush of rose
    float hue = smoothstep(-0.5, 0.5, fbm(d * 0.7 + o + vec3(31.0)));
    vec3 deep = mix(vec3(0.16, 0.035, 0.36), vec3(0.035, 0.06, 0.32), hue);
    vec3 lit = mix(vec3(0.62, 0.2, 0.68), vec3(0.24, 0.28, 0.85), hue);
    col += bank * bank * deep * (0.9 + 1.0 * grain);
    col += front * front * bank * lit * (0.2 + relief * relief * 3.4) * (0.4 + 0.9 * grain);
    // the filaments stay, thinner and further apart, brightest where the cloud is lit
    float fil = pow(ridged(p * 2.1 + warp * 0.8), 5.5) * (0.15 + bank * 1.9);
    col += fil * mix(vec3(0.85, 0.4, 1.0), vec3(0.45, 0.45, 1.1), hue) * (0.3 + relief * 0.7);
    col += pow(fil, 2.2) * vec3(1.0, 0.7, 1.0) * 0.8;
    // dust lanes in front
    float lanes = smoothstep(0.15, 0.7, fbm(d * 2.4 + warp * 1.5 + vec3(3.0) + o));
    col *= mix(1.0, 0.3, lanes);
    float h = hash13(floor(d * 1100.0) + o);
    if (h > 0.9935 - bank * 0.006) col += mix(vec3(0.6, 0.55, 0.95), vec3(1.0, 0.8, 0.7), hash13(floor(d * 90.0))) * (0.3 + bank) * (h - 0.98) * 30.0;
    float h2 = hash13(floor(d * 420.0) + 17.0 + o);
    if (h2 > 0.9975) col += vec3(0.85, 0.8, 1.0) * 1.3;
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** paint the sky once into a cube map (`size` texels per face) */
export function paintSky(renderer: WebGLRenderer, size = 1024, seed = 1): WebGLCubeRenderTarget {
  const target = new WebGLCubeRenderTarget(size, {
    // HDR in 4 bytes a texel instead of 8: the sky is most of what a frame reads from memory
    type: HalfFloatType,
    format: RGBFormat,
    internalFormat: "R11F_G11F_B10F",
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
  });
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { uSeed: { value: seed } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: PAINT,
  });
  const scene = new Scene();
  const geometry = new SphereGeometry(10, 64, 32);
  scene.add(new Mesh(geometry, material));
  new CubeCamera(0.1, 100, target).update(renderer, scene);
  geometry.dispose();
  material.dispose();
  return target;
}

/** the sky as seen: a sphere riding on the camera that looks the painted sky up */
export function makeSky(map: CubeTexture): { mesh: Mesh; material: ShaderMaterial } {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uMap: { value: map },
      uBeta: { value: 0 },
      uViewToWorld: { value: new Matrix3() },
      /** where the black hole is (view space, unit length) and how big it looks (radians) */
      uHoleAt: { value: new Vector3(0, 0, 1) },
      uHoleSize: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vView;
      void main() {
        vView = (viewMatrix * vec4(position, 0.0)).xyz;
        vec4 p = projectionMatrix * vec4(vView, 1.0);
        gl_Position = p.xyww; // always at the far plane
      }
    `,
    fragmentShader: /* glsl */ `
      ${RELATIVITY}
      uniform samplerCube uMap;
      uniform mat3 uViewToWorld;
      uniform vec3 uHoleAt;
      uniform float uHoleSize;
      varying vec3 vView;
      void main() {
        vec3 seen = normalize(vView);
        // light passing close to the hole is bent round it
        float c1 = dot(seen, uHoleAt);
        vec3 side = seen - uHoleAt * c1;
        float s1 = length(side);
        float angle = atan(s1, c1);
        float from = angle - uHoleSize * uHoleSize * 1.6 / max(angle, 1e-3);
        seen = uHoleAt * cos(from) + side / max(s1, 1e-4) * sin(from);
        vec3 src = seen;
        if (uBeta > 1e-4) {
          // where the light seen here really came from (moving fast, the sky crowds ahead)
          float c = -seen.z;
          float c0 = (c - uBeta) / (1.0 - uBeta * c);
          float s = length(seen.xy);
          float s0 = sqrt(max(0.0, 1.0 - c0 * c0));
          src = vec3(s > 1e-5 ? seen.xy / s * s0 : vec2(0.0), -c0);
        }
        vec3 col = textureCube(uMap, uViewToWorld * src).rgb;
        if (uBeta > 1e-4) col = dopplerTint(col, doppler(seen));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new Mesh(new SphereGeometry(1, 32, 16), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, material };
}
