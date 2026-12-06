import {
  BackSide,
  CubeCamera,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Mesh,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  WebGLCubeRenderTarget,
  type CubeTexture,
  type WebGLRenderer,
} from "three";
import { NOISE, RELATIVITY } from "$space/glsl";

/**
 * The far sky: everything too distant to show parallax. A swirling violet nebula with bright
 * filament streaks and hot pink-white cores, cooler blue clouds, dark dust lanes and a fine dust of
 * faint stars. It is expensive noise, so it is painted once into a cube map at high resolution;
 * every frame only looks it up, in the direction each pixel sees (bent by aberration at speed).
 */
const PAINT = /* glsl */ `
  ${NOISE}
  uniform float uSeed;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    vec3 o = vec3(uSeed * 13.7, uSeed * 5.1, uSeed * 9.3);

    // domain warp: the nebula swirls and streams instead of looking like plain noise
    vec3 q = d * 1.3 + o;
    vec3 warp = vec3(fbm(q), fbm(q + vec3(5.2, 1.3, 2.8)), fbm(q + vec3(9.1, 4.7, 2.7)));
    vec3 p = d * 1.6 + warp * 1.1 + o;

    vec3 col = vec3(0.012, 0.005, 0.036);
    // the violet body, in big swirling banks with dark space between
    float body = smoothstep(-0.2, 0.7, fbm(p * 0.8));
    col += body * body * vec3(0.17, 0.05, 0.4);
    // a faint violet haze everywhere, so nothing is dead black
    col += smoothstep(-0.6, 0.6, fbm(d * 0.7 + o)) * vec3(0.03, 0.012, 0.075);
    // cooler blue clouds where the violet is thin
    float blue = smoothstep(-0.1, 0.8, fbm(d * 0.8 + warp * 0.5 + vec3(20.0) + o));
    col += blue * (1.0 - body * 0.7) * vec3(0.03, 0.05, 0.24);
    // dark dust lanes
    float lanes = smoothstep(0.0, 0.5, fbm(d * 2.6 + warp * 1.4 + vec3(3.0) + o));
    // bright filaments, streaming along the warp, hottest where the body is thick
    float fil = ridged(p * 2.2 + warp * 0.8);
    float strands = pow(fil, 5.5) * (0.2 + body * 2.2);
    float fine = pow(ridged(p * 7.0 + warp * 2.2 + vec3(7.0)), 7.0) * (0.15 + body);
    col *= mix(1.0, 0.3, lanes * (1.0 - strands));
    col += strands * vec3(0.6, 0.24, 1.05);
    col += fine * vec3(0.62, 0.32, 1.05) * 1.4;
    col += pow(strands, 2.6) * vec3(1.0, 0.62, 1.0) * 0.9; // pink-white cores
    // glowing knots along the brightest strands
    float knots = smoothstep(0.62, 0.95, fbm(p * 4.0 + vec3(11.0))) * strands;
    col += knots * vec3(1.2, 0.8, 1.4);

    // a fine dust of faint stars, denser in the nebula
    float h = hash13(floor(d * 1100.0) + o);
    if (h > 0.994 - body * 0.006) col += vec3(0.5, 0.45, 0.85) * (0.3 + body) * (h - 0.98) * 30.0;
    float h2 = hash13(floor(d * 420.0) + 17.0 + o);
    if (h2 > 0.9975) col += vec3(0.85, 0.8, 1.0) * 1.3;

    gl_FragColor = vec4(col, 1.0);
  }
`;

/** paint the sky once into a cube map (`size` texels per face) */
export function paintSky(renderer: WebGLRenderer, size = 1024, seed = 1): WebGLCubeRenderTarget {
  const target = new WebGLCubeRenderTarget(size, {
    type: HalfFloatType,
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
      uBright: { value: 1 },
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
      uniform float uBright;
      varying vec3 vView;
      void main() {
        vec3 seen = normalize(vView);
        vec3 src = seen;
        if (uBeta > 1e-4) {
          // where the light seen here really came from (moving fast, the sky crowds ahead)
          float c = -seen.z;
          float c0 = (c - uBeta) / (1.0 - uBeta * c);
          float s = length(seen.xy);
          float s0 = sqrt(max(0.0, 1.0 - c0 * c0));
          src = vec3(s > 1e-5 ? seen.xy / s * s0 : vec2(0.0), -c0);
        }
        vec3 col = textureCube(uMap, uViewToWorld * src).rgb * uBright;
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
