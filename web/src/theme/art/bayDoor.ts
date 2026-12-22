/**
 * The spaceship's bay door (Arrival): two blast doors meeting on a toothed seam, pulled apart by four
 * rams, in the game's purple steel. A height map plus paint, lit in a fragment shader: the shade in
 * the corners, the shadows and the lamps' light stay right while the parts move. Drawn small and
 * scaled up with hard pixels; where the door is open the picture is see-through.
 */

/** how long the steam hangs about, in seconds */
export const STEAM_S = 4.6;

const HEAD = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uFree; // 1 once it is unlocked
uniform float uOpen; // 0..1: how far it has opened
uniform float uSteam; // seconds since it began to
const float HOLE = -1.0;
const float STEAM = ${STEAM_S.toFixed(2)};
const vec3 STEEL = vec3(0.196, 0.176, 0.275);
const vec3 RED = vec3(1.0, 0.2, 0.17);
const vec3 GREEN = vec3(0.35, 1.0, 0.52);
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float bayer(vec2 f) {
  vec2 a = floor(mod(f, 2.0)), b = floor(mod(f / 2.0, 2.0));
  float x = mod(a.x + a.y, 2.0) * 2.0 + a.y, y = mod(b.x + b.y, 2.0) * 2.0 + b.y;
  return (x * 4.0 + y + 0.5) / 16.0;
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
/** a box with cut corners */
float plate(vec2 p, vec2 b, float cut) { vec2 q = abs(p) - b; return max(max(q.x, q.y), (q.x + q.y + cut) * 0.7071); }
/** how far up a slab with a sloping edge is, 0..1, from the distance to its outline */
float slab(float d, float w) { return clamp(-d / w, 0.0, 1.0); }
float groove(float d, float w) { return 1.0 - smoothstep(w * 0.5, w, abs(d)); }
float dome(float d, float r) { float k = clamp(1.0 + d / r, 0.0, 1.0); return d < 0.0 ? sqrt(max(0.0, 1.0 - k * k)) : 0.0; }
float half_() { return 0.5 * uRes.x / uRes.y; }
vec3 lamp(vec2 p, float h, vec3 n, vec2 at, vec3 colour, float reach) {
  vec3 d = vec3(at - p, 0.09 - h);
  float l = length(d);
  return colour * max(0.0, dot(n, d / l)) * reach * reach / (l * l + reach * reach * 0.12);
}
`;

const DOOR = `
/** everything moves at one constant speed from start to end, as doors did in the old raycasters */
float slide() { return (half_() + 0.16) * uOpen; }
float away() { return 0.3 * uOpen; }
float frame(vec2 p) { return min(half_() - abs(p.x), 0.5 - abs(p.y)) + 0.06 * uOpen; }
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
/** true distance to the line the halves meet on */
float toSeam(vec2 p) {
  p.y = abs(p.y);
  float d = seg(p, vec2(0.0, 0.8), vec2(0.0, 0.26));
  d = min(d, seg(p, vec2(0.0, 0.26), vec2(-0.075, 0.21)));
  d = min(d, seg(p, vec2(-0.075, 0.21), vec2(-0.075, 0.125)));
  d = min(d, seg(p, vec2(-0.075, 0.125), vec2(0.075, 0.075)));
  return min(d, seg(p, vec2(0.075, 0.075), vec2(0.075, -0.075)));
}
/** the same line: two broad teeth */
float seam(float y) {
  float t = 0.0;
  t += clamp((0.26 - abs(y)) / 0.05, 0.0, 1.0) * -0.075;
  t += clamp((0.125 - abs(y)) / 0.05, 0.0, 1.0) * 0.15;
  return t;
}
/** distance from the seam into this half (it slopes in places), and which half */
vec3 local(vec2 p) {
  float s = slide();
  float l = seam(p.y) - (p.x + s);
  float r = (p.x - s) - seam(p.y);
  if (l > 0.0) return vec3(p.x + s, toSeam(vec2(p.x + s, p.y)), -1.0);
  if (r > 0.0) return vec3(p.x - s, toSeam(vec2(p.x - s, p.y)), 1.0);
  return vec3(0.0, -1.0, 0.0);
}
/** a stencilled 1 on the left half, a 3 on the right */
float digit(vec2 q, float side) {
  vec2 c = vec2(side * 0.33, 0.0);
  vec2 g = (q - c) / 0.105;
  float d;
  if (side < 0.0) {
    d = min(box(g - vec2(0.1, 0.0), vec2(0.17, 1.0), 0.0), max(box(rot(0.7) * (g - vec2(-0.16, 0.68)), vec2(0.42, 0.15), 0.0), abs(g.y) - 1.0));
  } else {
    d = box(g - vec2(0.38, 0.0), vec2(0.17, 1.0), 0.0);
    for (int i = -1; i <= 1; i++) d = min(d, box(g - vec2(-0.06, float(i) * 0.84), vec2(0.45, 0.16), 0.0));
    d = max(d, 0.045 - abs(abs(g.y) - 0.42));
  }
  return d * 0.105;
}
/** the proud plate across the middle, its inner end following the seam */
float middle(vec3 l, float y) { return max(plate(vec2(l.x * l.z - 0.23, y), vec2(0.33, 0.145), 0.035), 0.068 - l.y); }
float piston(vec2 p) { return abs(abs(p.y) - 0.37); }
float H(vec2 p) {
  float f = frame(p);
  if (f < 0.04) return 0.085 + 0.012 * slab(f - 0.04, 0.008) - 0.014 * groove(f - 0.016, 0.005);
  vec3 l = local(p);
  float w = half_();
  // the rams stand on the frame; their rods end on the doors
  float ax = abs(p.x);
  float py = piston(p);
  float cyl = max(py - 0.034, (w - 0.24 + away()) - ax);
  if (cyl < 0.0) {
    float cap = step(ax, w - 0.215 + away()) + step(abs(ax - (w - 0.09 + away())), 0.01);
    return 0.035 + 0.045 * sqrt(max(0.0, 1.0 - pow(py / 0.036, 2.0))) + 0.006 * min(cap, 1.0);
  }
  if (l.y < 0.0) return HOLE;
  float q = l.x * l.z; // outwards from the middle
  float h = 0.0;
  // the lip along the seam
  h = max(h, 0.034 * slab(max(-l.y, l.y - 0.052), 0.007));
  // cast plates: tall ones above and below, a proud one across the middle
  float mid = middle(l, p.y);
  h = max(h, 0.03 * slab(mid, 0.01));
  h -= 0.007 * groove(mid + 0.02, 0.004);
  float side = plate(vec2(q - (w - 0.085), p.y), vec2(0.075, 0.25), 0.02);
  h = max(h, 0.018 * slab(side, 0.008));
  h -= 0.02 * slab(side + 0.02, 0.004) * step(0.5, fract(p.y / 0.03));
  float top = plate(vec2(q - 0.3, abs(p.y) - 0.345), vec2(0.4, 0.125), 0.03);
  top = max(top, 0.068 - l.y);
  h = max(h, 0.016 * slab(top, 0.008));
  h -= 0.018 * slab(box(vec2(q - 0.3, abs(p.y) - 0.37), vec2(0.4, 0.045), 0.01), 0.008) * step(top, -0.012);
  // bolts
  vec2 m = vec2(q - 0.53, abs(p.y) - 0.108);
  h += 0.009 * dome(length(m) - 0.0105, 0.0105);
  float run = (fract(p.y / 0.06) - 0.5) * 0.06;
  h += 0.006 * dome(length(vec2(l.y - 0.043, run)) - 0.0048, 0.0048);
  // the ram's rod and the block it pulls on
  float block = box(vec2(q - 0.2, py), vec2(0.03, 0.036), 0.008);
  h = max(h, 0.055 * slab(block, 0.008));
  if (py < 0.016 && q > 0.2) h = max(h, 0.02 + 0.024 * sqrt(max(0.0, 1.0 - pow(py / 0.016, 2.0))));
  h += 0.008 * dome(length(vec2(q - 0.2, py)) - 0.013, 0.013);
  return h;
}
vec3 state() { return mix(RED, GREEN, uFree); }
void M(vec2 p, float h, inout vec3 c, inout float metal, inout vec3 emit) {
  float f = frame(p);
  float w = half_();
  if (f < 0.04) {
    c = STEEL * 1.08;
    // lamps let into the header
    float lx = abs(abs(p.x) - w * 0.5);
    if (p.y > 0.0 && 0.5 - p.y < 0.034 && 0.5 - p.y > 0.012 && (lx < 0.04)) { emit += state() * 0.95; c = vec3(0.02); }
    return;
  }
  if (piston(p) < 0.034 && abs(p.x) > w - 0.24 + away()) { c = STEEL * 1.2; metal = 1.0; return; }
  vec3 l = local(p);
  float q = l.x * l.z;
  c = STEEL * 0.82;
  float py = piston(p);
  float worn = noise(vec2(l.x, p.y) * vec2(34.0, 48.0) + 3.0) * 0.55 + noise(vec2(l.x, p.y) * 130.0) * 0.45;
  if (l.y < 0.03) {
    // hazard paint, chipped
    float stripe = step(0.5, fract((l.x * l.z + p.y) / 0.07));
    vec3 paint = mix(vec3(0.07, 0.06, 0.1), vec3(0.56, 0.4, 0.17), stripe);
    c = mix(STEEL * 1.1, paint, step(0.3, worn));
    metal = 0.3;
  }
  if (middle(l, p.y) < 0.0) {
    c = STEEL * 1.02;
    if (digit(vec2(l.x, p.y), l.z) < 0.0 && worn > 0.33) { c = vec3(0.5, 0.47, 0.6); metal = 0.1; }
  }
  if (py < 0.016 && q > 0.23) { c = vec3(0.36, 0.34, 0.45); metal = 1.0; }
  if (box(vec2(q - 0.2, py), vec2(0.03, 0.036), 0.008) < 0.0) c = STEEL * 1.25;
  float leak = step(0.001, uOpen) * (1.0 - uOpen);
  emit += vec3(0.75, 0.64, 1.0) * exp(-l.y / 0.008) * leak;
}
vec3 lamps(vec2 p, float h, vec3 n) {
  float w = half_();
  // a turning beacon at each upper corner while it is shut; steady once it is free
  vec3 c = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? -1.0 : 1.0;
    vec2 at = vec2(s * w * 0.5, 0.47);
    vec2 d = p - at;
    float beam = pow(0.5 + 0.5 * cos(atan(d.y, d.x) - s * uTime * 4.2), 5.0) * 2.4;
    c += lamp(p, h, n, at, state(), 0.3) * mix(beam, 0.7, uFree);
  }
  vec3 l = local(p);
  float leak = step(0.001, uOpen);
  vec3 e = vec3(-l.z * l.y, 0.0, 0.04);
  return c + vec3(0.72, 0.62, 1.0) * leak * max(0.0, dot(n, normalize(e))) * 0.006 / (dot(e, e) + 0.002);
}
/**
 * steam from the seam as the pressure goes: billows roll out to both sides, slower and slower, growing
 * and rising as they do; then they do not fade but come apart, from their thin places inwards
 */
vec4 over(vec2 p) {
  float s = uSteam;
  if (s <= 0.0 || s >= STEAM) return vec4(0.0);
  // (its shape is the seam's at first, and soon only its own)
  float x = p.x - seam(p.y) * exp(-s * 2.2);
  float d = abs(x);
  float slow = 1.0 - exp(-s / 1.1);
  float reach = 0.05 + 0.62 * slow * (0.75 + 0.5 * noise(vec2(p.y * 5.0 + 9.0 * sign(x), s * 0.35)));
  // the cloud's own space: pulled out from the middle to both sides, rising, growing as it ages
  vec2 q = vec2(x / (0.75 + 1.5 * slow), p.y - 0.05 * s) / (1.0 + 0.3 * s) + vec2(3.1, 0.0);
  q += 0.06 * vec2(noise(q * 9.0 + s * 0.5), noise(q * 9.0 + 17.0 - s * 0.4));
  float n = noise(q * 8.0) * 0.45 + noise(q * 17.0 + 3.0) * 0.28 + noise(q * 37.0 + 5.0 + s * 0.3) * 0.17 + noise(q * 80.0) * 0.1;
  float body = smoothstep(reach, reach * 0.2, d) * smoothstep(0.0, 0.3, s);
  // what is needed to be seen rises with age, sooner at the edges
  float need = mix(0.22, 0.7, s / STEAM) + 0.22 * (1.0 - body);
  float a = body * smoothstep(need, need + 0.34, n) * mix(1.0, 0.7, s / STEAM);
  a = floor(clamp(a, 0.0, 1.0) * 9.0 + bayer(gl_FragCoord.xy)) / 9.0;
  return vec4(mix(vec3(0.62, 0.58, 0.78), vec3(0.86, 0.83, 0.96), smoothstep(0.3, 0.75, n)), a * 0.85);
}
`;

const LIT = `
void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  float px = 1.0 / uRes.y;
  float dith = bayer(gl_FragCoord.xy);
  float h = H(p);
  vec4 haze = over(p);
  if (h <= HOLE + 0.01) {
    // the lobby, with the door's shadow still lying on what is next to it
    float near = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7854;
      near += step(HOLE + 0.01, H(p + vec2(cos(a), sin(a)) * 0.018));
      near += step(HOLE + 0.01, H(p + vec2(cos(a), sin(a)) * 0.045));
    }
    float shade = floor(clamp(near / 13.0, 0.0, 1.0) * 6.0 + dith) / 6.0 * 0.75;
    gl_FragColor = vec4(haze.rgb * haze.a, max(shade * (1.0 - haze.a) + haze.a, 0.0));
    return;
  }
  float floor_ = h - 0.07;
  float hx = max(H(p + vec2(px, 0.0)), floor_) - max(H(p - vec2(px, 0.0)), floor_);
  float hy = max(H(p + vec2(0.0, px)), floor_) - max(H(p - vec2(0.0, px)), floor_);
  vec3 n = normalize(vec3(-hx, -hy, 2.0 * px * 1.1));
  // corners are darker, and what stands proud throws a shadow
  float ao = 0.0;
  for (int i = 0; i < 6; i++) {
    float a = float(i) * 1.0472 + 0.4;
    vec2 d = vec2(cos(a), sin(a));
    ao += clamp((H(p + d * 0.010) - h) * 34.0, 0.0, 1.0) * 0.6 + clamp((H(p + d * 0.026) - h) * 24.0, 0.0, 1.0) * 0.4;
  }
  ao = 1.0 - 0.8 * ao / 6.0;
  vec2 toSun = normalize(vec2(-0.45, 1.0));
  float shadow = 1.0;
  for (int i = 1; i <= 7; i++) {
    float s = float(i) * 0.0065;
    if (H(p + toSun * s) > h + s * 0.62 + 0.0015) shadow = min(shadow, 0.4 + 0.05 * float(i));
  }
  vec3 albedo = STEEL; float metal = 0.5; vec3 emit = vec3(0.0);
  M(p, h, albedo, metal, emit);
  // rubbed steel: long faint strokes, patches of wear, grain
  float wear = noise(p * vec2(26.0, 5.0) + 7.0) * 0.6 + noise(p * vec2(90.0, 160.0)) * 0.4;
  albedo *= 0.86 + 0.26 * wear + 0.05 * (hash(floor(gl_FragCoord.xy)) - 0.5);
  // outer edges are worn bright
  float edge = clamp((h - min(min(H(p + vec2(2.0 * px, 0.0)), H(p - vec2(2.0 * px, 0.0))), min(H(p + vec2(0.0, 2.0 * px)), H(p - vec2(0.0, 2.0 * px))))) * 60.0, 0.0, 1.0);
  albedo += STEEL * edge * 0.45 * step(0.42, wear);
  vec3 L = normalize(vec3(-0.42, 0.75, 0.62));
  float key = max(0.0, dot(n, L)) * shadow;
  float spec = pow(max(0.0, dot(reflect(-L, n), vec3(0.0, 0.0, 1.0))), 14.0) * shadow * metal;
  float fall = 1.12 - 0.5 * clamp(0.5 - p.y, 0.0, 1.0);
  vec3 col = albedo * (vec3(0.4, 0.37, 0.54) * ao + vec3(1.42, 1.36, 1.4) * key * fall * (0.4 + 0.6 * ao)) + vec3(0.6, 0.57, 0.74) * spec * 0.42;
  col += albedo * lamps(p, h, n) * ao;
  col += emit;
  col *= 1.0 - 0.35 * smoothstep(0.45, 1.0, length(p));
  col = floor(col * 22.0 + dith) / 22.0;
  gl_FragColor = vec4(mix(col, haze.rgb, haze.a), 1.0);
}
`;

export interface BayDoor {
  readonly canvas: HTMLCanvasElement;
  /** `seconds` runs the beacons; `free`: unlocked (green); `open`: 0 shut .. 1 gone; `steam`:
   * seconds since it began to open */
  draw(seconds: number, free: boolean, open: number, steam: number): void;
}

/** screen pixels to one of the door's */
const PIXEL = 3;

let kept: { door: BayDoor; gl: WebGLRenderingContext } | null = null;

/**
 * The door, made once and kept (call ahead while idle: building the shader takes a moment). Null
 * without WebGL: then there is simply no door.
 */
export function bayDoor(): BayDoor | null {
  if (kept && !kept.gl.isContextLost()) return kept.door;
  kept = null;
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: true });
  const program = gl?.createProgram();
  if (!gl || !program) return null;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, "attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }"],
    [gl.FRAGMENT_SHADER, HEAD + DOOR + LIT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, "a");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn("bay door:", gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const at = (name: string) => gl.getUniformLocation(program, name);
  const [res, time, unlocked, opened, steamed] = [
    at("uRes"),
    at("uTime"),
    at("uFree"),
    at("uOpen"),
    at("uSteam"),
  ];
  const door: BayDoor = {
    canvas,
    draw(seconds, free, open, steam) {
      const [w, h] = [Math.ceil(innerWidth / PIXEL), Math.ceil(innerHeight / PIXEL)];
      if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
      gl.viewport(0, 0, w, h);
      gl.uniform2f(res, w, h);
      gl.uniform1f(time, seconds);
      gl.uniform1f(unlocked, free ? 1 : 0);
      gl.uniform1f(opened, open);
      gl.uniform1f(steamed, steam);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
  kept = { door, gl };
  door.draw(0, false, 0, 0);
  return door;
}
