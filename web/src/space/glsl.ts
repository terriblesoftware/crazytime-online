/** Shared GLSL: 3D simplex noise (Ashima Arts / Stefan Gustavson, MIT), fbm, and relativity. */

export const NOISE = /* glsl */ `
vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + 2.0 * C.xxx;
  vec3 x3 = x0 - 1.0 + 3.0 * C.xxx;
  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 1.0 / 7.0;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
float fbm(vec3 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += amp * snoise(p);
    p = p * 2.03 + vec3(1.7, 9.2, 4.1);
    amp *= 0.5;
  }
  return sum;
}
/* thin bright ridges: the filaments of the nebula */
float ridged(vec3 p) {
  float sum = 0.0;
  float amp = 0.55;
  for (int i = 0; i < 4; i++) {
    float n = 1.0 - abs(snoise(p));
    sum += amp * n * n * n;
    p = p * 2.11 + vec3(3.1, 1.3, 7.7);
    amp *= 0.5;
  }
  return sum;
}
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
`;

/**
 * Special relativity for what the camera sees while it moves at `beta` (v/c) along its forward
 * axis (view space, looking down -z): aberration crowds directions towards the front, and the
 * Doppler factor blue-shifts and brightens what is ahead (red-shifts and dims what is behind).
 */
export const RELATIVITY = /* glsl */ `
uniform float uBeta;
vec3 aberrate(vec3 dir) {
  if (uBeta < 1e-4) return normalize(dir);
  vec3 d = normalize(dir);
  float c = -d.z; // cosine to the forward axis
  float c2 = (c + uBeta) / (1.0 + uBeta * c);
  vec2 side = d.xy;
  float s = length(side);
  float s2 = sqrt(max(0.0, 1.0 - c2 * c2));
  return vec3(s > 1e-5 ? side / s * s2 : vec2(0.0), -c2);
}
float doppler(vec3 dir) {
  float c = -normalize(dir).z;
  float g = 1.0 / sqrt(max(1e-4, 1.0 - uBeta * uBeta));
  return 1.0 / (g * (1.0 - uBeta * c));
}
vec3 dopplerTint(vec3 colour, float D) {
  // above 1: bluer and brighter; below: redder and dimmer
  vec3 blue = colour * vec3(0.75, 0.95, 1.35);
  vec3 red = colour * vec3(1.3, 0.6, 0.45);
  vec3 tinted = D >= 1.0 ? mix(colour, blue, clamp(D - 1.0, 0.0, 1.0)) : mix(red, colour, clamp(D, 0.0, 1.0));
  return tinted * clamp(pow(D, 1.5), 0.05, 6.0);
}
`;
