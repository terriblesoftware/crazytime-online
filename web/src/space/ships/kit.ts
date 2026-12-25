import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  Mesh,
  OctahedronGeometry,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  BufferGeometry,
} from "three";
import { mergeGeometries, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

export const SAUCER_RADIUS = 16;
/** how far off a ship starts to fade into the haze, and is gone */
export const FADE_FROM = 1700;
export const FADE_TO = 2600;

/**
 * A modelling kit for the ships: primitives with a paint job are merged into one mesh, and what a
 * part looks like (its colour, windows, panel seams, blinking) travels with its vertices. So every
 * ship, however detailed, is one or two draws, and all ships share the same two materials.
 *
 * Models are in units of SAUCER_RADIUS; +y is up and +z is where the ship flies.
 */
export type Rgb = readonly [number, number, number];
export type Vec = readonly [number, number, number];

/** what a surface shows, decided per pixel from the part's own uv */
export const DETAIL = {
  plain: 0,
  /** plating: seams, and plates a shade apart; (across, along) = plates */
  panels: 1,
  /** rows of lit windows, some dark; (across, along) = windows */
  windows: 2,
  /** hazard stripes; across = stripes */
  stripes: 3,
  /** a nozzle seen from behind: white-hot in the middle */
  nozzle: 4,
  /** a navigation light; across = its phase */
  beacon: 5,
  /** a clock dial with running hands (on a disc); across = its speed */
  dial: 6,
  /** thin shining cloth with ribs; (across, along) = ribs */
  sail: 7,
  /** cooling fins; along = fins */
  vents: 8,
  /** one smooth skin: hairline seams that line up, some of them lit; (across, along) = parts */
  seams: 9,
  /** a ring of light cells, brightness running round it; across = cells */
  cells: 10,
  /** a turbine blade, lit from its root by what burns behind it */
  blade: 11,
  /** the drive behind the blades (on a disc): light turning inwards, white-hot in the middle */
  throat: 12,
  /** a saucer's underside: one ring of plates with bold seams, every other one with a hatch; across = plates */
  belly: 13,
  /** a ring of separate bright lamps, breathing gently; across = lamps */
  lamps: 14,
  /** the glow in the well round a lens: brighter inwards (v = 1), faint vanes turning in it; across = vanes */
  well: 15,
  /** one big soft light, from its edge (v = 0) to its middle */
  lens: 16,
  /** see-through things (the glow mesh): exhaust, glass, a soft lamp, a crackling arc */
  flame: 20,
  glass: 21,
  lamp: 22,
  arc: 23,
} as const;

export interface Paint {
  readonly tint: Rgb;
  readonly detail?: keyof typeof DETAIL;
  readonly across?: number;
  readonly along?: number;
  /** the colour of what is lit on it (windows, hands) */
  readonly light?: Rgb;
  /** 0..1: shines by itself */
  readonly glow?: number;
  /** 0..1: hard highlights */
  readonly metal?: number;
  /** how far it sways (tentacles, sails), in units */
  readonly sway?: number;
}

export interface Place {
  readonly at?: Vec;
  readonly turn?: Vec;
  readonly scale?: Vec | number;
}

const VERTEX = /* glsl */ `
  attribute vec3 tint;
  attribute vec3 light;
  attribute vec3 detail;
  attribute vec3 surface;
  uniform float uTime;
  varying vec3 vTint;
  varying vec3 vLight;
  varying vec3 vDetail;
  varying vec3 vSurface;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vFar;
  void main() {
    vTint = tint;
    vLight = light;
    vDetail = detail;
    vSurface = surface;
    vUv = uv;
    vec3 p = position;
    if (surface.z > 0.0) {
      float w = uTime * 1.5 + p.y * 0.22 + p.z * 0.1;
      p += vec3(sin(w), sin(w * 0.7) * 0.25, cos(w * 0.8)) * surface.z * ${SAUCER_RADIUS.toFixed(1)};
    }
    vNormal = normalize(mat3(modelMatrix) * normal);
    vec4 world = modelMatrix * vec4(p, 1.0);
    vView = normalize(cameraPosition - world.xyz);
    vFar = smoothstep(${FADE_FROM.toFixed(1)}, ${FADE_TO.toFixed(1)}, length(cameraPosition - world.xyz));
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const VARYINGS = /* glsl */ `
  uniform float uTime;
  varying vec3 vTint;
  varying vec3 vLight;
  varying vec3 vDetail;
  varying vec3 vSurface;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vFar;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`;

const HULL = /* glsl */ `
  ${VARYINGS}
  const vec3 SUN = vec3(-0.358, 0.894, 0.268);
  bool is(float kind) { return abs(vDetail.x - kind) < 0.5; }
  float hand(vec2 p, float turn, float len, float w) {
    vec2 d = vec2(sin(turn), cos(turn));
    float along = dot(p, d);
    return step(-0.06, along) * step(along, len) * step(abs(p.x * d.y - p.y * d.x), w);
  }
  void main() {
    vec3 n = normalize(vNormal);
    if (!gl_FrontFacing) n = -n;
    vec3 v = normalize(vView);
    vec3 col = vTint;
    vec3 glow = vTint * vSurface.x;
    float metal = vSurface.y;
    vec2 cells = vUv * vDetail.yz;
    if (is(1.0)) {
      // plates laid like bricks, each a shade apart
      cells.x += 0.5 * mod(floor(cells.y), 2.0);
      vec2 f = fract(cells);
      col *= 0.86 + 0.28 * hash(floor(cells));
      if (f.x < 0.06 || f.y < 0.08) col *= 0.55;
    } else if (is(2.0)) {
      vec2 f = abs(fract(cells) - 0.5);
      float h = hash(floor(cells) + 3.7);
      if (f.x < 0.27 && f.y < 0.27) {
        col *= 0.3;
        // most are lit, now and then one goes dark or comes on
        glow += vLight * step(0.24, fract(h + floor(uTime * 0.25 + h * 9.0) * 0.37)) * (0.65 + 0.45 * h);
      }
    } else if (is(3.0)) {
      col = mix(col, vec3(0.05, 0.045, 0.07), step(0.5, fract((vUv.x + vUv.y * 0.35) * vDetail.y)));
    } else if (is(4.0)) {
      float r = length(vUv - 0.5) * 2.0;
      glow += mix(vec3(1.0), vLight, smoothstep(0.1, 0.8, r)) * (1.25 - r * 0.5) * (0.92 + 0.08 * sin(uTime * 31.0));
    } else if (is(5.0)) {
      glow += vLight * (0.25 + 1.3 * pow(0.5 + 0.5 * sin(uTime * 2.4 + vDetail.y), 8.0));
    } else if (is(6.0)) {
      vec2 p = (vUv - 0.5) * 2.0;
      float r = length(p);
      float a = atan(p.x, p.y) / 6.2831853;
      float hour = abs(fract(a * 12.0 + 0.5) - 0.5) / 12.0 * 6.2831853 * r;
      float quarter = abs(fract(a * 4.0 + 0.5) - 0.5) / 4.0 * 6.2831853 * r;
      float marks = step(0.72, r) * step(r, 0.88) * step(hour, 0.025);
      marks = max(marks, step(0.62, r) * step(r, 0.88) * step(quarter, 0.045));
      marks = max(marks, step(0.93, r));
      float t = uTime * vDetail.y;
      marks = max(marks, hand(p, t, 0.68, 0.035));
      marks = max(marks, hand(p, t / 12.0 + 2.0, 0.44, 0.055));
      marks = max(marks, step(r, 0.09));
      glow += mix(vTint * (0.35 + 0.3 * (1.0 - r)), vLight, marks);
    } else if (is(7.0)) {
      vec2 f = fract(cells);
      col *= 0.75 + 0.35 * hash(floor(cells) + 1.3);
      if (f.x < 0.045 || f.y < 0.06) col *= 0.45;
      // light running over the cloth
      float sheen = pow(max(0.0, sin(vUv.x * 3.0 + vUv.y * 4.0 - uTime * 0.8)), 6.0);
      glow += vLight * (0.1 + sheen * 0.4);
    } else if (is(8.0)) {
      col *= mix(0.4, 1.0, step(0.42, fract(cells.y)));
    } else if (is(9.0)) {
      vec2 f = abs(fract(cells + 0.5) - 0.5);
      vec2 w = fwidth(cells) * 0.6;
      float across = 1.0 - step(max(w.x, 0.012), f.x);
      float along = 1.0 - step(max(w.y, 0.02), f.y);
      col *= 1.0 - 0.45 * max(across, along);
      // every third seam carries light, running outwards
      float lit = across * step(mod(floor(cells.x + 0.5), 3.0), 0.5);
      glow += vLight * lit * (0.35 + 0.65 * pow(0.5 + 0.5 * sin(vUv.y * 5.0 - uTime * 1.6), 3.0));
    } else if (is(10.0)) {
      float cell = abs(fract(cells.x) - 0.5);
      float chase = pow(0.5 + 0.5 * sin((vUv.x * 3.0 - uTime * 0.4) * 6.2831853), 2.0);
      glow += vLight * step(cell, 0.36) * (0.3 + 0.7 * chase);
    } else if (is(11.0)) {
      // the light behind catches the root and the leading edge
      float root = 1.0 - vUv.y;
      col *= 0.8 + 0.5 * vUv.x;
      glow += vLight * (0.4 * root * root * root + 0.5 * step(vUv.x, 0.09) * (0.25 + 0.75 * root));
    } else if (is(12.0)) {
      vec2 p = (vUv - 0.5) * 2.0;
      float r = max(length(p), 0.02);
      float swirl = 0.5 + 0.5 * sin(atan(p.y, p.x) * 3.0 + log(r) * 5.0 + uTime * 2.6);
      glow += mix(vec3(1.0), vLight, smoothstep(0.1, 0.55, r)) * (1.15 - 0.85 * r) * (0.7 + 0.3 * swirl);
    } else if (is(13.0)) {
      float seam = abs(fract(cells.x + 0.5) - 0.5);
      float hatch = abs(fract(cells.x * 0.5 + 0.25) - 0.5) * 2.0;
      if (vDetail.z > 0.5 && hatch < 0.2 && abs(vUv.y - 0.5) < 0.4) col *= hatch > 0.17 ? 0.7 : 1.4;
      if (seam < 0.018) col *= 0.4;
    } else if (is(14.0)) {
      float x = fract(cells.x);
      // (a soft pulse: up close they are big, and blinking would flicker the whole screen)
      float pulse = 0.5 + 0.5 * sin(uTime * 2.2 - floor(cells.x) * 0.9);
      if (abs(x - 0.5) < 0.21) glow += vLight * (0.8 + 0.2 * pulse);
    } else if (is(15.0)) {
      float vane = 0.5 + 0.5 * sin((cells.x + vUv.y * 0.9 - uTime * 0.35) * 6.2831853);
      glow += vLight * (0.16 + 0.84 * vUv.y * vUv.y) * (0.72 + 0.28 * smoothstep(0.25, 0.6, vane));
    } else if (is(16.0)) {
      float r = 1.0 - vUv.y;
      vec3 light = mix(vec3(0.86, 1.0, 1.0), vLight, smoothstep(0.1, 0.7, r));
      glow += light * (1.0 - 0.2 * smoothstep(0.75, 1.0, r)) * (0.97 + 0.03 * sin(uTime * 2.0));
    }
    // the light comes from high up on the left, in a few hard steps; violet space fills the shade
    float key = max(0.0, dot(n, SUN));
    float light = floor((0.18 + key * 0.5) * 9.0 + 0.5) / 9.0;
    float under = max(0.0, -n.y);
    vec3 lit = col * (light * vec3(1.04, 1.0, 0.97) + under * vec3(0.2, 0.16, 0.4));
    float spec = pow(max(0.0, dot(reflect(-v, n), SUN)), 20.0);
    lit += vec3(0.95, 0.93, 1.0) * step(0.45, spec) * metal * 0.6;
    float rim = pow(1.0 - abs(dot(n, v)), 3.0);
    lit += rim * vec3(0.36, 0.27, 0.82) * 0.5;
    gl_FragColor = vec4(lit + glow, 1.0 - vFar);
  }
`;

const GLOW = /* glsl */ `
  ${VARYINGS}
  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vView);
    float edge = 1.0 - abs(dot(n, v));
    vec3 col = vec3(0.0);
    if (vDetail.x < 20.5) {
      // exhaust: hot at the nozzle, streaking and flickering towards its tip (v = 1)
      float a = 1.0 - vUv.y;
      float streak = 0.8 + 0.2 * sin(vUv.x * 44.0 + uTime * 3.0) * sin(vUv.y * 24.0 - uTime * 30.0);
      col = mix(vTint, vLight, a * a) * a * a * (1.0 - edge * 0.65) * streak * 1.3;
    } else if (vDetail.x < 21.5) {
      float spec = pow(max(0.0, dot(reflect(-v, n), vec3(-0.358, 0.894, 0.268))), 40.0);
      col = vTint * (0.09 + 0.75 * edge * edge) + vLight * step(0.5, spec) * 0.8;
    } else if (vDetail.x < 22.5) {
      float r = length(vUv - 0.5) * 2.0;
      col = vTint * pow(max(0.0, 1.0 - r), 2.0) * (0.85 + 0.15 * sin(uTime * 2.0 + vDetail.y));
    } else {
      // a crackling arc across a flat strip
      float y = (vUv.y - 0.5) * 2.0;
      float w = sin(vUv.x * 9.0 + uTime * 11.0) * 0.3 + sin(vUv.x * 23.0 - uTime * 17.0) * 0.22;
      w *= sin(vUv.x * 3.14159);
      col = mix(vTint, vLight, step(abs(y - w), 0.07)) * (step(abs(y - w), 0.16) + 0.16 * (1.0 - abs(y)));
    }
    gl_FragColor = vec4(col * vSurface.x * (1.0 - vFar), 1.0);
  }
`;

const time = { value: 0 };
let hullMaterial: ShaderMaterial | null = null;
let glowMaterial: ShaderMaterial | null = null;
const hull = () =>
  (hullMaterial ??= new ShaderMaterial({
    transparent: true, // far off it fades into the haze
    side: DoubleSide,
    uniforms: { uTime: time },
    vertexShader: VERTEX,
    fragmentShader: HULL,
  }));
const glow = () =>
  (glowMaterial ??= new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    uniforms: { uTime: time },
    vertexShader: VERTEX,
    fragmentShader: GLOW,
  }));

/** the clock all ships run on (seconds) */
export function setShipTime(t: number): void {
  time.value = t;
}

function repeat(count: number, values: readonly number[]): BufferAttribute {
  const out = new Float32Array(count * values.length);
  for (let i = 0; i < count; i++) out.set(values, i * values.length);
  return new BufferAttribute(out, values.length);
}

export const turn = Math.PI * 2;

/** one rigid piece of a ship: add parts, then `build` merges them */
export class Piece {
  readonly #solid: BufferGeometry[] = [];
  readonly #glow: BufferGeometry[] = [];

  #add(source: BufferGeometry, paint: Paint, place: Place, crease = 0.62): this {
    const g = source.index ? source.toNonIndexed() : source;
    const { at = [0, 0, 0], turn: r = [0, 0, 0], scale = 1 } = place;
    const s = typeof scale === "number" ? ([scale, scale, scale] as const) : scale;
    g.scale(s[0], s[1], s[2]);
    g.rotateX(r[0]);
    g.rotateZ(r[2]);
    g.rotateY(r[1]);
    g.translate(at[0], at[1], at[2]);
    g.scale(SAUCER_RADIUS, SAUCER_RADIUS, SAUCER_RADIUS);
    const out = toCreasedNormals(g, crease);
    const n = out.getAttribute("position").count;
    const kind = DETAIL[paint.detail ?? "plain"];
    const seeThrough = kind >= DETAIL.flame;
    out.setAttribute("tint", repeat(n, paint.tint));
    out.setAttribute("light", repeat(n, paint.light ?? [1, 1, 1]));
    out.setAttribute("detail", repeat(n, [kind, paint.across ?? 1, paint.along ?? 1]));
    out.setAttribute(
      "surface",
      repeat(n, [paint.glow ?? (seeThrough ? 1 : 0), paint.metal ?? 0.35, paint.sway ?? 0]),
    );
    (seeThrough ? this.#glow : this.#solid).push(out);
    return this;
  }

  /** an outline (radius, height) turned round the y axis */
  lathe(
    profile: readonly (readonly [number, number])[],
    paint: Paint,
    place: Place = {},
    segments = 48,
  ): this {
    return this.#add(
      new LatheGeometry(
        profile.map(([r, y]) => new Vector2(r, y)),
        segments,
      ),
      paint,
      place,
    );
  }
  box(size: Vec, paint: Paint, place: Place = {}): this {
    return this.#add(new BoxGeometry(...size), paint, place);
  }
  /** along y, `top` radius at the +y end */
  tube(
    top: number,
    bottom: number,
    length: number,
    paint: Paint,
    place: Place = {},
    segments = 20,
    open = false,
  ): this {
    return this.#add(new CylinderGeometry(top, bottom, length, segments, 1, open), paint, place);
  }
  /** along z, `front` radius at the +z end */
  barrel(
    front: number,
    back: number,
    length: number,
    paint: Paint,
    at: Vec = [0, 0, 0],
    segments = 20,
  ): this {
    return this.tube(front, back, length, paint, { at, turn: [Math.PI / 2, 0, 0] }, segments);
  }
  ball(radius: number, paint: Paint, place: Place = {}, segments = 24): this {
    return this.#add(new SphereGeometry(radius, segments, Math.ceil(segments * 0.6)), paint, place);
  }
  /** round the y axis, unless turned */
  ring(radius: number, thickness: number, paint: Paint, place: Place = {}, segments = 64, arc = turn): this {
    const g = new TorusGeometry(radius, thickness, 8, segments, arc);
    g.rotateX(Math.PI / 2);
    return this.#add(g, paint, place);
  }
  /** a square-edged band round the y axis */
  band(inner: number, outer: number, height: number, paint: Paint, place: Place = {}, segments = 64): this {
    const h = height / 2;
    return this.lathe(
      [
        [inner, -h],
        [outer, -h],
        [outer, h],
        [inner, h],
        [inner, -h],
      ],
      paint,
      place,
      segments,
    );
  }
  /**
   * The blades of a turbine round the y axis: swept back in a curve and pitched, so each one rises
   * from its leading edge to pass over the next. `gap` is the share left open between two of them.
   */
  blades(
    count: number,
    [inner, outer]: readonly [number, number],
    { sweep, rise, gap }: { readonly sweep: number; readonly rise: number; readonly gap: number },
    paint: Paint,
    place: Place = {},
  ): this {
    const along = 9;
    const across = 3;
    const points: number[] = [];
    const uvs: number[] = [];
    const index: number[] = [];
    for (let b = 0; b < count; b++) {
      const first = points.length / 3;
      for (let i = 0; i <= along; i++) {
        const s = i / along;
        const r = inner + (outer - inner) * s;
        for (let j = 0; j <= across; j++) {
          const c = j / across;
          const a = ((b + c * (1 - gap)) * turn) / count + sweep * s;
          // bowed a little, so the light rolls over it
          points.push(Math.cos(a) * r, rise * (c + 0.35 * Math.sin(c * Math.PI)), Math.sin(a) * r);
          uvs.push(c, s);
          if (i === along || j === across) continue;
          const k = first + i * (across + 1) + j;
          index.push(k, k + 1, k + across + 1, k + 1, k + across + 2, k + across + 1);
        }
      }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return this.#add(g, paint, place);
  }
  gem(radius: number, paint: Paint, place: Place = {}): this {
    return this.#add(new OctahedronGeometry(radius, 0), paint, place, 0.01);
  }
  /** a disc facing +y unless turned */
  disc(radius: number, paint: Paint, place: Place = {}, segments = 32): this {
    const g = new CircleGeometry(radius, segments);
    g.rotateX(-Math.PI / 2);
    return this.#add(g, paint, place);
  }
  /** a flat plate lying in the x/z plane, from its outline (x, z), bevelled */
  plate(
    outline: readonly (readonly [number, number])[],
    thickness: number,
    paint: Paint,
    place: Place = {},
  ): this {
    const shape = new Shape(outline.map(([x, y]) => new Vector2(x, y)));
    const bevel = thickness * 0.35;
    const g = new ExtrudeGeometry(shape, {
      depth: thickness - bevel * 2,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 1,
    });
    g.translate(0, 0, -(thickness / 2 - bevel));
    g.rotateX(Math.PI / 2);
    return this.#add(g, paint, place, 0.3);
  }
  /** an engine at the end of something, firing towards -z */
  engine(radius: number, at: Vec, light: Rgb, flame = radius * 5): this {
    this.barrel(
      radius * 0.86,
      radius * 1.08,
      radius * 0.7,
      { tint: [0.17, 0.16, 0.22], metal: 0.8, detail: "vents", along: 3 },
      at,
    );
    this.disc(
      radius * 0.94,
      { tint: light, light, detail: "nozzle" },
      { at: [at[0], at[1], at[2] - radius * 0.37], turn: [-Math.PI / 2, 0, 0] },
    );
    return this.exhaust(radius * 0.86, [at[0], at[1], at[2] - radius * 0.36], light, flame);
  }
  exhaust(radius: number, at: Vec, light: Rgb, length: number): this {
    return this.tube(
      radius * 0.12,
      radius,
      length,
      { tint: light, light: [1, 0.96, 0.95], detail: "flame" },
      { at: [at[0], at[1], at[2] - length / 2], turn: [-Math.PI / 2, 0, 0] },
      16,
      true,
    );
  }
  beacon(at: Vec, light: Rgb, phase = 0, radius = 0.028): this {
    return this.ball(radius, { tint: [0.1, 0.1, 0.12], light, detail: "beacon", across: phase }, { at }, 8);
  }

  build(): Group {
    const group = new Group();
    for (const [parts, material] of [
      [this.#solid, hull()],
      [this.#glow, glow()],
    ] as const) {
      if (parts.length === 0) continue;
      const mesh = new Mesh(mergeGeometries([...parts]), material);
      for (const p of parts) p.dispose();
      mesh.renderOrder = material === glowMaterial ? 2 : 1;
      group.add(mesh);
    }
    return group;
  }
}

export interface Ship {
  readonly group: Group;
  /** move its parts, for time `t` in seconds */
  readonly update: (t: number) => void;
  readonly triangles: number;
}

/** put pieces together; `move` is called every frame */
export function assemble(pieces: readonly Group[], move: (t: number) => void = () => undefined): Ship {
  const group = new Group();
  group.add(...pieces);
  let vertices = 0;
  group.traverse((o) => {
    if (o instanceof Mesh) vertices += (o.geometry as BufferGeometry).getAttribute("position").count;
  });
  return { group, update: move, triangles: vertices / 3 };
}
