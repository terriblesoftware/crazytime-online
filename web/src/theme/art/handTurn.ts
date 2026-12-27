import type { HandAccessory } from "$protocol/generated/HandAccessory";
import type { HandSkin } from "$protocol/generated/HandSkin";
import { HAND_H, HAND_W, handPixels, knownSkin } from "$theme/art/hands";

/**
 * The right hand turned over by its forearm, from its back (0) to its palm (1): a small solid hand,
 * drawn pixel by pixel. Its two sides are the sprites (theme/art/hands): each part (a finger, the
 * thumb, the hand with its arm) is as wide in every row as it is in them, is given a thickness, and
 * wears their pixels. So it begins and ends as the sprites themselves, whatever the hand wears.
 *
 * The hand's own space: the back sprite's pixels, x from the middle of the box (the thumb is at
 * x < 0), y down, z out of the back of the hand. Halfway the thumb's side is towards you, the palm
 * to the left.
 */

/** the palm's sprite is drawn on a coarser grid (tools/extract_hands.py): its pixels are larger */
export const PALM_SCALE = 13.2 / 11.8;
/** the wrist's row, where both sprites line up: the hand is placed and scaled from here */
export const PIVOT_Y = 57;
const MID_X = HAND_W / 2;

// ---- the parts of a hand

type Line = readonly (readonly [row: number, value: number])[];

/** a line through points, level beyond its ends */
export function along(line: Line, at: number): number {
  let [row, value] = line[0] ?? [0, 0];
  for (const [nextRow, next] of line) {
    if (at <= nextRow)
      return nextRow === row ? next : value + ((next - value) * (at - row)) / (nextRow - row);
    [row, value] = [nextRow, next];
  }
  return value;
}

/** where a part is in a sprite: its rows, and the columns it is between */
interface Place {
  readonly rows: readonly [tip: number, root: number];
  readonly left: Line;
  readonly right: Line;
}
type Kind = "arm" | "thumb" | "finger";
interface Part {
  readonly kind: Kind;
  readonly back: Place;
  readonly palm: Place;
  /** half its thickness, by the back's rows */
  readonly depth: Line;
  /** how far it bends towards the palm halfway through the turn (radians), above which row */
  readonly curl: number;
  readonly hinge: number;
}

const box = (tip: number, root: number, left: number, right: number): Place => ({
  rows: [tip, root],
  left: [[0, left]],
  right: [[0, right]],
});
const finger = (back: Place, palm: Place, curl: number): Part => {
  const root = back.rows[1];
  return {
    kind: "finger",
    back,
    palm,
    depth: [
      [root - 4, 2.8],
      [root, 1.5],
    ],
    curl,
    hinge: root - 4,
  };
};
/** nearest to you halfway first; each bends more than the one before it, so that all of them show */
const FINGERS: readonly Part[] = [
  finger(box(0, 25, 7, 13), box(6, 28, 17, 22), 0.2),
  finger(box(0, 25, 13, 18), box(6, 28, 12, 17), 0.42),
  finger(box(0, 25, 18, 24), box(6, 28, 7, 12), 0.68),
  finger(box(9, 26, 24, 30), box(15, 29, 1, 7), 0.95),
];
const THUMB: Part = {
  kind: "thumb",
  back: {
    rows: [16, 38],
    left: [[0, 0]],
    right: [
      [24, 7],
      [30, 11],
      [38, 15],
    ],
  },
  palm: {
    rows: [18, 40],
    left: [
      [26, 22],
      [32, 17],
      [40, 13],
    ],
    right: [[0, 30]],
  },
  depth: [
    [24, 3],
    [31, 4],
    [38, 3.5],
  ],
  curl: 0.25,
  hinge: 34,
};
const ARM_BELOW: Line = [
  [33, 4.8],
  [40, 4.8],
  [46, 5.4],
];
const HAND: Part = {
  kind: "arm",
  back: {
    rows: [20, HAND_H],
    left: [
      [25, 7],
      [30, 7],
      [35, 0],
    ],
    right: [[0, 30]],
  },
  palm: {
    rows: [21, HAND_H],
    left: [[0, 0]],
    right: [
      [27, 22],
      [32, 21],
      [37, 30],
    ],
  },
  depth: [[20, 3], [25, 4.2], ...ARM_BELOW],
  curl: 0,
  hinge: 0,
};
/** all the fingers in one */
const MITTEN: Part = {
  ...HAND,
  back: { ...HAND.back, rows: [0, HAND_H] },
  palm: {
    ...HAND.palm,
    rows: [5, HAND_H],
    right: [
      [27, 23],
      [32, 22],
      [37, 30],
    ],
  },
  depth: [[0, 4.6], [20, 5.6], ...ARM_BELOW],
  curl: 0.3,
  hinge: 24,
};
/** no thumb to be seen either */
const PAW: Part = {
  ...MITTEN,
  back: box(0, HAND_H, 0, 30),
  palm: box(5, HAND_H, 0, 30),
  depth: [
    [0, 4.6],
    [20, 6],
    [36, 5.6],
    [46, 5.4],
  ],
};

interface Build {
  readonly parts: readonly Part[];
  /** what its sides are made of: what most of it is, or what is at the sprites' edges, with or without
      the outermost pixels */
  readonly sides: "most" | "edge" | "line";
}
const BARE: Build = { parts: [HAND, THUMB, ...FINGERS], sides: "most" };
const BUILDS: Readonly<Partial<Record<HandAccessory, Build>>> = {
  OvenMitt: { parts: [MITTEN, THUMB], sides: "most" },
  CatPaw: { parts: [PAW], sides: "edge" },
  SkeletonGlove: { ...BARE, sides: "line" },
  HardShellGlove: { ...BARE, sides: "line" },
};

// ---- the sprites, to wrap around them

type Rgba = readonly [r: number, g: number, b: number, a: number];

/** one side of a part: its edges in every row, in the hand's own space, and the colours between */
interface Side {
  readonly tip: number;
  readonly rows: number;
  readonly from: Float32Array;
  readonly to: Float32Array;
  /** the same without the pixels' jumps from row to row */
  readonly evenFrom: Float32Array;
  readonly evenTo: Float32Array;
  readonly inks: readonly Int16Array[];
  /** the same without the outline, which is drawn anew around the turned hand */
  readonly bare: readonly Int16Array[];
  /** the same without the dark lines along the edges, and what continues around them */
  readonly plain: readonly Int16Array[];
  readonly around: readonly (readonly [left: number, right: number])[];
}
interface Solid {
  readonly part: Part;
  readonly back: Side;
  readonly palm: Side;
}
export interface HandModel {
  readonly solids: readonly Solid[];
  readonly colours: readonly Rgba[];
  /** per step of light, each colour in it */
  readonly lit: Int16Array;
  /** how many of the colours the sprites have (the rest is for other light) */
  readonly drawn: number;
  /** the line around the hand, and per colour the one between its parts */
  readonly edge: number;
  readonly crease: Int16Array;
}

const LIGHTS = 25;
const UNLIT = (LIGHTS - 1) / 2;
/** light and shade go at most this far from how the sprites are lit */
const LIGHT_RANGE = 0.6;

function commonest(inks: readonly number[]): number {
  const count = new Map<number, number>();
  for (const ink of inks) count.set(ink, (count.get(ink) ?? 0) + 1);
  return [...count].reduce((best, one) => (one[1] > best[1] ? one : best), [-1, 0])[0];
}

/** averaged over the rows next to it */
const evened = (values: Float32Array): Float32Array =>
  values.map((_, i) => {
    const reach = Math.min(3, i, values.length - 1 - i);
    const near = values.subarray(i - reach, i + reach + 1);
    return near.reduce((sum, v) => sum + v, 0) / near.length;
  });

function sideOf(
  sprite: Int16Array,
  { rows: [tip, root], left, right }: Place,
  kind: Kind,
  palm: boolean,
  brightness: (ink: number) => number,
  sides: Build["sides"],
  edge: number,
): Side {
  const at = (x: number, y: number) => (x < 0 || x >= HAND_W ? -1 : (sprite[y * HAND_W + x] ?? -1));
  const rows: { y: number; from: number; to: number; inks: number[] }[] = [];
  for (let y = tip; y < root; y++) {
    let [from, to] = [Math.round(along(left, y)), Math.round(along(right, y))];
    while (from < to && at(from, y) < 0) from++;
    while (to > from && at(to - 1, y) < 0) to--;
    if (from === to) continue;
    const inks: number[] = [];
    for (let x = from; x < to; x++) inks.push(at(x, y) < 0 ? (inks.at(-1) ?? -1) : at(x, y));
    if (palm) inks.reverse();
    rows.push({ y, from: palm ? to : from, to: palm ? from : to, inks });
  }
  /** what goes on from the first pixel inwards that is no line, in place of those that are */
  const without = (inks: readonly number[], isLine: (ink: number) => boolean) => {
    // (the outermost pixel is always line)
    const skip = inks.length > 3 && sides !== "line" ? 1 : 0;
    const inner = inks.slice(skip, inks.length - skip);
    const [first, last] = [
      inner.findIndex((ink) => !isLine(ink)),
      inner.findLastIndex((ink) => !isLine(ink)),
    ];
    return Int16Array.from(
      inks,
      (_, i) => inner[Math.min(Math.max(i - skip, first, 0), Math.max(last, 0))] ?? -1,
    );
  };
  const lines = rows.map(({ inks }) => {
    const usual = brightness([...inks].sort((a, b) => brightness(a) - brightness(b))[inks.length >> 1] ?? -1);
    return without(inks, (ink) => sides === "most" && brightness(ink) <= usual * 0.82);
  });
  // a finger's specks would only flicker while it turns
  const plain = lines.map((row, i) =>
    sides === "most" && kind === "finger"
      ? row.map((ink, x) => {
          const near = lines.slice(Math.max(0, i - 1), i + 2);
          return commonest([ink, ...near.flatMap((r) => [...r.subarray(Math.max(0, x - 1), x + 2)])]);
        })
      : row,
  );
  const around = plain.map((_, i): [number, number] => {
    const near = plain.slice(Math.max(0, i - 2), i + 3);
    const reach = (row: Int16Array) => (sides === "most" ? row.length : 2);
    const of = (inks: number[]) => {
      const without = inks.filter((ink) => ink !== edge);
      return commonest(without.length ? without : inks);
    };
    return [
      of(near.flatMap((row) => [...row.subarray(0, reach(row))])),
      of(near.flatMap((row) => [...row.subarray(row.length - reach(row))])),
    ];
  });
  const x = palm ? (column: number) => (MID_X - column) * PALM_SCALE : (column: number) => column - MID_X;
  const from = Float32Array.from(rows, (row) => x(row.from));
  const to = Float32Array.from(rows, (row) => x(row.to));
  return {
    tip: rows[0]?.y ?? tip,
    rows: rows.length,
    from,
    to,
    evenFrom: evened(from),
    evenTo: evened(to),
    inks: rows.map((row) => Int16Array.from(row.inks)),
    bare: rows.map(({ inks }) => without(inks, (ink) => sides !== "line" && ink === edge)),
    plain,
    around,
  };
}

export function handModel(worn: HandSkin): HandModel {
  const skin = knownSkin(worn);
  const colours: Rgba[] = [];
  const known = new Map<string, number>();
  const uses: number[] = [];
  const outermost: number[] = [];
  const sprite = (kind: "right" | "palm") => {
    const out = new Int16Array(HAND_W * HAND_H).fill(-1);
    for (const [x, y, hex] of handPixels(kind, skin)) {
      const channel = (i: number) => parseInt(hex.slice(i, i + 2) || "ff", 16);
      if (!known.has(hex)) known.set(hex, colours.push([channel(1), channel(3), channel(5), channel(7)]) - 1);
      const ink = known.get(hex) ?? -1;
      out[y * HAND_W + x] = ink;
      uses[ink] = (uses[ink] ?? 0) + 1;
    }
    for (let y = 0; y < PIVOT_Y; y++) {
      const first = out.subarray(y * HAND_W, (y + 1) * HAND_W).find((ink) => ink >= 0);
      if (first !== undefined) outermost.push(first);
    }
    return out;
  };
  const [back, palm] = [sprite("right"), sprite("palm")];

  // a colour in another light: one the hand has already, if there is one like it (and it is no detail's)
  const drawn = colours.length;
  const like = (r: number, g: number, b: number, a: number): number => {
    const sum = r + g + b + 1;
    let [best, least] = [-1, 1600];
    for (let i = 0; i < drawn; i++) {
      if ((uses[i] ?? 0) < 25) continue;
      const [cr, cg, cb, ca] = colours[i] ?? [0, 0, 0, 0];
      const other = cr + cg + cb + 1;
      const hue =
        Math.abs(r / sum - cr / other) + Math.abs(g / sum - cg / other) + Math.abs(b / sum - cb / other);
      const off = ((sum - other) / 3) ** 2 + (hue * 450) ** 2 + (a - ca) ** 2 * 4;
      if (off < least) [best, least] = [i, off];
    }
    return best >= 0 ? best : colours.push([Math.min(r, 255), Math.min(g, 255), Math.min(b, 255), a]) - 1;
  };
  const lit = new Int16Array(LIGHTS * drawn);
  const crease = new Int16Array(1024);
  for (let i = 0; i < drawn; i++) {
    const [r, g, b, a] = colours[i] ?? [0, 0, 0, 0];
    for (let step = 0; step < LIGHTS; step++) {
      // (in jumps of three steps: few shades, as in the sprites)
      const f = 1 + (Math.round((step - UNLIT) / 3) * 3 * LIGHT_RANGE) / UNLIT;
      lit[step * drawn + i] = f === 1 ? i : like(r * f, g * f, b * f, a);
    }
  }
  const shades = colours.length;
  for (let i = 0; i < shades; i++) {
    const [r, g, b, a] = colours[i] ?? [0, 0, 0, 0];
    crease[i] = a < 200 ? commonest(outermost) : like(r * 0.6, g * 0.55, b * 0.55, a);
  }

  const edge = commonest(outermost);
  const build = (skin !== "Robot" && skin.Human.accessory && BUILDS[skin.Human.accessory]) || BARE;
  const brightness = (ink: number) => {
    const [r, g, b, a] = colours[ink] ?? [0, 0, 0, 0];
    return ((r + g + b) * a) / 255;
  };
  return {
    solids: build.parts.map((part) => ({
      part,
      back: sideOf(back, part.back, part.kind, false, brightness, build.sides, edge),
      palm: sideOf(palm, part.palm, part.kind, true, brightness, build.sides, edge),
    })),
    colours,
    lit,
    drawn,
    edge,
    crease,
  };
}

// ---- the turn

/** the light falls from the top left, towards you */
const [LIGHT_X, LIGHT_Y, LIGHT_Z] = [-0.46, -0.5, 0.73];
const LIGHT_GAIN = 0.34;
/** the thumb folds in front of the palm while the hand turns (radians), about its own root */
const THUMB_FOLD = 0.75;
const THUMB_X = -4;
/** samples across and down a pixel */
const FINE = 3;
const FINE_W = HAND_W * FINE;
const FINE_H = HAND_H * FINE;

/** a cross-section: the points around it at equal angles, and which way they face; rounder or boxier */
const ROUND = 192;
function section(power: number): Float32Array {
  const out = new Float32Array(ROUND * 4);
  for (let i = 0; i < ROUND; i++) {
    const [c, s] = [Math.cos((i / ROUND) * 2 * Math.PI), Math.sin((i / ROUND) * 2 * Math.PI)];
    const r = (Math.abs(c) ** power + Math.abs(s) ** power) ** (-1 / power);
    const [u, w] = [c * r, s * r];
    out.set(
      [u, w, Math.sign(u) * Math.abs(u) ** (power - 1), Math.sign(w) * Math.abs(w) ** (power - 1)],
      i * 4,
    );
  }
  return out;
}
const SECTIONS: Readonly<Record<Kind, Float32Array>> = {
  arm: section(2.4),
  thumb: section(2),
  finger: section(2),
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function between(values: Float32Array, at: number): number {
  const i = Math.min(Math.max(at - 0.5, 0), values.length - 1);
  const k = Math.floor(i);
  return lerp(values[k] ?? 0, values[Math.min(k + 1, values.length - 1)] ?? 0, i - k);
}

/** the size of the frame's pixels: from the back sprite's to the palm's */
export const frameScale = (turn: number): number => lerp(1, PALM_SCALE, turn);

/** what is nearest to you in every sample: how near, its colour, and which part it is of */
interface Samples {
  readonly near: Float32Array;
  readonly inks: Int16Array;
  readonly parts: Uint8Array;
}

/** the hand at a moment of the turn, as RGBA pixels in a box as large as the sprites' */
export function turnedHand(model: HandModel, turn: number): Uint8ClampedArray<ArrayBuffer> {
  const samples: Samples = {
    near: new Float32Array(FINE_W * FINE_H).fill(-Infinity),
    inks: new Int16Array(FINE_W * FINE_H).fill(-1),
    parts: new Uint8Array(FINE_W * FINE_H),
  };
  model.solids.forEach((solid, id) => sample(model, solid, id, turn, samples));
  return pixelate(model, samples, turn);
}

/** (near both ends it is still the sprite with its own lines, and then a hand in the round) */
const isLoose = (turn: number) => Math.sin(Math.PI * turn) > 0.2;

const SHADED = 0.42;

function sample(
  { lit, drawn }: HandModel,
  { part, back, palm }: Solid,
  id: number,
  turn: number,
  out: Samples,
) {
  const middle = Math.sin(Math.PI * turn);
  const loose = isLoose(turn);
  // the shading in the sprites themselves lasts a little longer than their outline
  const inRound = middle > SHADED;
  const even = Math.min(1, middle * 3);
  const scale = frameScale(turn);
  const round = SECTIONS[part.kind];
  const [cosTurn, sinTurn] = [Math.cos(Math.PI * turn), Math.sin(Math.PI * turn)];

  const long = lerp(back.rows, palm.rows * PALM_SCALE, turn);
  const root = lerp(back.tip + back.rows, PIVOT_Y + (palm.tip + palm.rows - PIVOT_Y) * PALM_SCALE, turn);
  const steps = Math.ceil(long * FINE * 1.25);
  const step = long / steps;
  // from the root to the tip, bending on the way
  let [y, drop] = [root, 0];
  for (let i = steps - 1; i >= 0; i--) {
    const v = (i + 0.5) / steps;
    const [atBack, atPalm] = [v * back.rows, v * palm.rows];
    const line = back.tip + atBack;
    const bend = part.curl * middle ** 1.5 * Math.min(1, Math.max(0, (part.hinge - line) / 11));
    const [cosBend, sinBend] = [Math.cos(bend), Math.sin(bend)];
    y -= cosBend * step;
    drop += sinBend * step;

    const from = lerp(
      lerp(between(back.from, atBack), between(back.evenFrom, atBack), even),
      lerp(between(palm.from, atPalm), between(palm.evenFrom, atPalm), even),
      turn,
    );
    const to = lerp(
      lerp(between(back.to, atBack), between(back.evenTo, atBack), even),
      lerp(between(palm.to, atPalm), between(palm.evenTo, atPalm), even),
      turn,
    );
    const [centre, half] = [(from + to) / 2, (to - from) / 2];
    const full =
      part.kind === "arm" ? along(part.depth, line) : Math.min(along(part.depth, line), half * 1.05);
    const tip = 1 - Math.min(1, (v * long + 0.3) / full);
    const thick = full * Math.sqrt(1 - tip * tip);

    const fold = part.kind === "thumb" ? THUMB_FOLD * middle * Math.min(1, (1 - v) * 1.6) : 0;
    const [cos, sin] = [Math.cos(Math.PI * turn - fold), Math.sin(Math.PI * turn - fold)];
    const [foldX, foldZ] = [THUMB_X * (cosTurn - cos), THUMB_X * (sin - sinTurn)];

    const [rowBack, rowPalm] = [
      Math.min(Math.floor(atBack), back.rows - 1),
      Math.min(Math.floor(atPalm), palm.rows - 1),
    ];
    const inkBack = (inRound ? back.plain : loose ? back.bare : back.inks)[rowBack];
    const inkPalm = (inRound ? palm.plain : loose ? palm.bare : palm.inks)[rowPalm];
    const [backLeft, backRight] = back.around[rowBack] ?? [-1, -1];
    const [palmLeft, palmRight] = palm.around[rowPalm] ?? [-1, -1];
    if (!inkBack || !inkPalm) continue;

    const stride = Math.max(1, Math.floor(ROUND / ((half + thick) * FINE * 3)));
    for (let k = 0; k < ROUND * 4; k += stride * 4) {
      const [u, w] = [round[k] ?? 0, round[k + 1] ?? 0];
      let nx = (round[k + 2] ?? 0) / half;
      let nz = (round[k + 3] ?? 0) / thick;
      const size = 1 / Math.sqrt(nx * nx + nz * nz);
      nx *= size;
      nz *= size;
      const facing = nz * cosBend * cos - nx * sin;
      if (facing < -0.05) continue;
      const x = centre + u * half;
      const z = w * thick * cosBend - drop;
      const column = Math.floor((MID_X + (x * cos + z * sin + foldX) / scale) * FINE);
      const rowAt = Math.floor((PIVOT_Y + (y - w * thick * sinBend - PIVOT_Y) / scale) * FINE);
      if (column < 0 || rowAt < 0 || column >= FINE_W || rowAt >= FINE_H) continue;
      const at = rowAt * FINE_W + column;
      const near = z * cos - x * sin + foldZ;
      if (near <= (out.near[at] ?? 0)) continue;

      const flank = w < 0.5 && w > -0.5;
      const inks = w > 0 ? inkBack : inkPalm;
      const ink =
        !flank || !inRound
          ? (inks[Math.min(Math.floor(((u + 1) / 2) * inks.length), inks.length - 1)] ?? -1)
          : w > 0
            ? u > 0
              ? backRight
              : backLeft
            : u > 0
              ? palmRight
              : palmLeft;
      if (ink < 0) continue;
      // as light as in the sprite where this side lies flat before you; that much more or less now
      const was = flank ? LIGHT_Z : w > 0 ? nx * LIGHT_X + nz * LIGHT_Z : -nx * LIGHT_X - nz * LIGHT_Z;
      const now = (nx * cos + nz * cosBend * sin) * LIGHT_X - nz * sinBend * LIGHT_Y + facing * LIGHT_Z;
      const light = Math.round(UNLIT + ((now - was) * even * LIGHT_GAIN * UNLIT) / LIGHT_RANGE);
      out.near[at] = near;
      out.parts[at] = id;
      out.inks[at] = lit[Math.min(Math.max(light, 0), LIGHTS - 1) * drawn + ink] ?? ink;
    }
  }
}

/** gaps between fingers are above this row */
const GAP_ROWS = 30;
/** the thumb stands out from the palm above this row */
const THUMB_ROOT = 29;

/** samples to pixels: the colour most of them have, a line around the hand and between its parts */
function pixelate(model: HandModel, samples: Samples, turn: number): Uint8ClampedArray<ArrayBuffer> {
  const { colours, crease, edge, solids } = model;
  const loose = isLoose(turn);
  // the sprites' fingers have dark gaps between them; pressed together they have a soft line
  const pressed = Math.sin(Math.PI * turn) > 0.8;
  const inks = new Int16Array(HAND_W * HAND_H).fill(-1);
  const near = new Float32Array(HAND_W * HAND_H);
  const parts = new Uint8Array(HAND_W * HAND_H);
  const votes = new Uint8Array(colours.length);
  for (let y = 0; y < HAND_H; y++) {
    for (let x = 0; x < HAND_W; x++) {
      votes.fill(0);
      let [filled, most] = [0, 0];
      const pixel = y * HAND_W + x;
      for (let j = 0; j < FINE * FINE; j++) {
        const at = (y * FINE + Math.floor(j / FINE)) * FINE_W + x * FINE + (j % FINE);
        const ink = samples.inks[at] ?? -1;
        if (ink < 0) continue;
        filled++;
        const n = (votes[ink] ?? 0) + 1;
        votes[ink] = n;
        if (n <= most) continue;
        most = n;
        inks[pixel] = ink;
        near[pixel] = samples.near[at] ?? 0;
        parts[pixel] = samples.parts[at] ?? 0;
      }
      if (filled * 2 < FINE * FINE) inks[pixel] = -1;
    }
  }

  // no pixel that sticks out of the edge between two parts by itself: the lines there run smoothly
  for (let at = HAND_W; loose && at < HAND_W * (HAND_H - 1); at++) {
    const [above, below] = [at - HAND_W, at + HAND_W];
    if ((inks[at] ?? -1) < 0 || (inks[above] ?? -1) < 0 || (inks[below] ?? -1) < 0) continue;
    if (parts[above] !== parts[below] || parts[above] === parts[at]) continue;
    parts[at] = parts[above] ?? 0;
    inks[at] = inks[above] ?? -1;
    near[at] = near[above] ?? 0;
  }

  const empty = (x: number, y: number) =>
    x < 0 || x >= HAND_W || y < 0 || y >= HAND_H || (inks[y * HAND_W + x] ?? -1) < 0;
  /** a gap of a pixel or two between fingers: just a line */
  const isGap = (x: number, y: number) =>
    loose &&
    y < GAP_ROWS &&
    empty(x, y) &&
    ((!empty(x - 1, y) && (!empty(x + 1, y) || !empty(x + 2, y))) || (!empty(x + 1, y) && !empty(x - 2, y)));
  const kindAt = (at: number) => solids[parts[at] ?? 0]?.part.kind;
  /** how strong a line the pixel gets against the one next to it: 0 none, 1 soft, 2 dark */
  const line = (at: number, next: number, beside: boolean): number => {
    if (parts[next] === parts[at]) return 0;
    const [kind, other] = [kindAt(at), kindAt(next)];
    // (the thumb's side is towards you all the way, so the fingers are always in the same order)
    if (kind === "finger" && other === "finger")
      return beside && (parts[at] ?? 0) > (parts[next] ?? 0) ? (pressed ? 1 : 2) : 0;
    const step = (near[next] ?? 0) - (near[at] ?? 0);
    // fingers and thumb grow out of the hand: no more than a fold there
    if (kind === "finger" || other === "finger") {
      if (kind === "arm" || other === "arm") return step > 1.7 ? 1 : 0;
    } else return step < 3.7 ? 0 : at < THUMB_ROOT * HAND_W ? 2 : 1;
    return step > 3.2 ? 2 : step > 1.7 ? 1 : 0;
  };
  const lines = new Uint8Array(HAND_W * HAND_H);
  for (let y = 0; y < HAND_H; y++) {
    for (let x = 0; x < HAND_W; x++) {
      const at = y * HAND_W + x;
      if (empty(x, y)) {
        if (isGap(x, y)) lines[at] = 2;
        continue;
      }
      let [outer, lined, strength] = [false, false, 0];
      for (const [dx, dy] of SIDES) {
        if (empty(x + dx, y + dy)) {
          outer ||= !isGap(x + dx, y + dy);
          continue;
        }
        const next = at + dy * HAND_W + dx;
        lined ||= inks[next] === edge;
        if (loose) strength = Math.max(strength, line(at, next, dy === 0));
      }
      // (the sprites' own outline is enough while it shows)
      lines[at] = outer && (loose || !lined) ? 2 : strength;
    }
  }

  const out = new Uint8ClampedArray(HAND_W * HAND_H * 4);
  lines.forEach((strength, at) => {
    const ink = inks[at] ?? -1;
    if (ink < 0 && !strength) return;
    // (one pixel by itself is no line)
    const alone = AROUND.every((step) => !lines[at + step]);
    const drawn = !strength || (alone && ink >= 0) ? ink : strength > 1 ? edge : (crease[ink] ?? ink);
    out.set(colours[drawn] ?? [0, 0, 0, 0], at * 4);
  });
  return out;
}
const AROUND = [-1, 1, -HAND_W - 1, -HAND_W, -HAND_W + 1, HAND_W - 1, HAND_W, HAND_W + 1];
const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

// ---- its timing

/** the frames a whole turn has; the first and the last are the sprites themselves */
export const TURN_FRAMES = 24;
export const TURN_MS = 240;

/** the turn's time (0 to 1), `ms` further on the way to `to`, from wherever it is */
export function stepTurn(time: number, to: 0 | 1, ms: number): number {
  const step = ms / TURN_MS;
  return to > time ? Math.min(to, time + step) : Math.max(to, time - step);
}

/** how far the hand is turned at a time: it sets off and arrives gently, the same way there and back */
export const easeTurn = (time: number): number => lerp(time, time * time * (3 - 2 * time), 0.75);
