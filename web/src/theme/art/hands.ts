import { TEXTURE_CANVAS } from "$theme/art/canvas";
import type { HandAccessory } from "$protocol/generated/HandAccessory";
import type { HandSkin } from "$protocol/generated/HandSkin";
import { ACCESSORIES, type WornPixel, dress } from "$theme/art/accessories";
import { BACK, PALM, ROBOT_BACK, ROBOT_PALM } from "$theme/art/handSprites";

/**
 * Pixel-art hands, from the hand images in inspiration/ (tools/extract_hands.py and
 * tools/extract_robot.py). The back of the hand (knuckles, thumb inwards) is a hit with the hand
 * flat; the palm (creases, lighter skin, thumb outwards) is the palm-up hit, so the two read
 * differently even when small. Every player has a skin: humans pick a skin tone and
 * something to wear (theme/art/accessories); bots always have robot hands.
 */
export type HandKind = "right" | "left" | "palm";

interface Tone {
  readonly base: string;
  readonly light: string;
  readonly shade: string;
  readonly line: string;
}

/**
 * Skin tones (the server allows indices below its SKIN_TONES): three natural ones, light to dark,
 * then fantasy colours.
 */
export const SKIN_TONES: readonly Tone[] = [
  { base: "#f0c4a2", light: "#fddcc2", shade: "#cf9474", line: "#ad6e52" },
  { base: "#c68452", light: "#dca070", shade: "#93582f", line: "#7a4524" },
  { base: "#6e4428", light: "#8a5a38", shade: "#4c2c16", line: "#3c2110" },
  // fantasy: alien green, cosmic purple, ice blue, rose pink, gilded gold
  { base: "#6fbf4a", light: "#9ad86e", shade: "#468a2c", line: "#336a1e" },
  { base: "#9a62d8", light: "#b98cec", shade: "#6c3fa8", line: "#532e85" },
  { base: "#5aa8e0", light: "#8cc8f2", shade: "#3478b0", line: "#255d8c" },
  { base: "#e87aa8", light: "#f6a6c6", shade: "#bc4f80", line: "#9a3a66" },
  { base: "#e0b23c", light: "#f2d26a", shade: "#a87e1e", line: "#865f12" },
];

/** how many of SKIN_TONES are natural (the picker groups them apart from the fantasy ones) */
export const NATURAL_TONES = 3;

const OUTLINE = "#1b0f0c";
const ROBOT: Readonly<Record<string, string>> = {
  o: "#141016",
  s: "#546a6e",
  b: "#809b98",
  l: "#b4c8c6",
  w: "#e8f0ec",
  k: "#46464c",
  r: "#c0404c",
};

/** blends two #rrggbb colours */
function mix(a: string, b: string, t: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const out = [0, 1, 2].map((i) => Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * t));
  return `#${out.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export const DEFAULT_SKIN: HandSkin = { Human: { tone: 1, accessory: null } };

/** the forearm goes on this far under the sprites' last row */
const ARM_ROWS = 6;
const SPRITE_W = Math.max(...[...BACK, ...PALM, ...ROBOT_BACK, ...ROBOT_PALM].map((row) => row.length));
const SPRITE_H = Math.max(BACK.length, PALM.length);

export const HAND_W = SPRITE_W;
export const HAND_H = SPRITE_H + ARM_ROWS;
/** the fingertip row, where a hit lands */
export const HAND_TIP_Y = 1;

/** the skin as far as this page can draw it: a newer server may have others */
export function knownSkin(skin: HandSkin): HandSkin {
  if (skin === "Robot") return skin;
  const human = (skin as Partial<Exclude<HandSkin, string>>).Human;
  if (!human) return DEFAULT_SKIN;
  return ACCESSORIES.includes(human.accessory) ? skin : { Human: { ...human, accessory: null } };
}

/** a stable key for caching drawn skins */
export function skinKey(worn: HandSkin): string {
  const skin = knownSkin(worn);
  if (skin === "Robot") return "robot";
  const { tone, accessory } = skin.Human;
  return `t${tone}${accessory ?? ""}`;
}

type Pixel = [x: number, y: number, colour: string];

/** steel hands: the wrist extended into a steel forearm down to the bottom of the sprite */
function robotPixels(palm: boolean): Pixel[] {
  const hand = palm ? ROBOT_PALM : ROBOT_BACK;
  const forearm = hand.slice(-3, -1);
  const rows = [...hand];
  while (rows.length < HAND_H) rows.splice(rows.length - 1, 0, forearm[rows.length % 2] ?? "");
  return rows.flatMap((row, y) =>
    Array.from(row).flatMap((char, x): Pixel[] => {
      const colour = ROBOT[char];
      return colour ? [[x, y, colour]] : [];
    }),
  );
}

/** a skin-coloured hand with what it wears, on its bare forearm */
function humanPixels(palm: boolean, tone: Tone, accessory: HandAccessory | null): Pixel[] {
  // the palm side is paler and pinker than the back of the hand
  const skin = palm
    ? {
        base: mix(tone.base, "#ffd8c8", 0.3),
        light: mix(tone.light, "#fff0e6", 0.3),
        shade: mix(tone.shade, "#e8a890", 0.25),
        line: tone.line,
      }
    : tone;
  const colours: Record<string, string> = {
    o: OUTLINE,
    d: skin.line,
    s: skin.shade,
    b: skin.base,
    l: skin.light,
  };
  const rows = palm ? PALM : BACK;
  // centred, wrists on the same row so both sprites line up
  const width = Math.max(...rows.map((row) => row.length));
  const dx = Math.floor((SPRITE_W - width) / 2);
  const dy = SPRITE_H - rows.length;
  const hand = rows.flatMap((row, y) =>
    Array.from(row).flatMap((char, x): Pixel[] => (char in colours ? [[x + dx, y + dy, char]] : [])),
  );

  const drawn = new Map<number, string>();
  const put = ([x, y, colour]: WornPixel) => {
    if (colour) drawn.set(y * SPRITE_W + x, colour);
    else drawn.delete(y * SPRITE_W + x);
  };
  const worn = accessory ? dress(accessory, palm ? "palm" : "back", hand) : null;
  for (const [x, y, char] of hand) put([x, y, colours[char]]);
  worn?.under.forEach(put);
  // the forearm (or the glove's) goes on as it ends, and is closed off
  for (let x = 0; x < SPRITE_W; x++) {
    const end = drawn.get((SPRITE_H - 1) * SPRITE_W + x);
    for (let y = SPRITE_H; end && y < HAND_H; y++) put([x, y, y === HAND_H - 1 ? OUTLINE : end]);
  }
  worn?.over.forEach(put);
  return [...drawn].map(([at, colour]): Pixel => [at % SPRITE_W, Math.floor(at / SPRITE_W), colour]);
}

/** every pixel of the sprite */
export function handPixels(kind: HandKind, worn: HandSkin = DEFAULT_SKIN): Pixel[] {
  const skin = knownSkin(worn);
  const palm = kind === "palm";
  const tone = skin === "Robot" ? undefined : (SKIN_TONES[skin.Human.tone] ?? SKIN_TONES[1]);
  const out = skin === "Robot" || !tone ? robotPixels(palm) : humanPixels(palm, tone, skin.Human.accessory);
  // the left hand is the right hand mirrored
  return kind === "left" ? out.map(([x, y, c]) => [HAND_W - 1 - x, y, c]) : out;
}

/**
 * Where the arm runs across the sprite, as a fraction of its width (the middle of the forearm's
 * bottom rows): anchoring there makes a hand point straight at its tip, with no sideways offset.
 */
export function handAxisX(kind: HandKind): number {
  const pixels = handPixels(kind);
  const rows = pixels.filter(([, y]) => y >= HAND_H - 6);
  if (rows.length === 0) return 0.5;
  const xs = rows.map(([x]) => x);
  return (Math.min(...xs) + Math.max(...xs) + 1) / 2 / HAND_W;
}

const svgs = new Map<string, string>();
/** crisp SVG markup for DOM use: one shape for all pixels of a colour (thousands of elements otherwise) */
export function handSvg(kind: HandKind, skin: HandSkin = DEFAULT_SKIN): string {
  const key = `${kind} ${skinKey(skin)}`;
  let svg = svgs.get(key);
  if (svg === undefined) {
    const shapes = new Map<string, string>();
    for (const [x, y, colour] of handPixels(kind, skin))
      shapes.set(colour, `${shapes.get(colour) ?? ""}M${x} ${y}h1v1h-1z`);
    const paths = [...shapes].map(([colour, d]) => `<path fill="${colour}" d="${d}"/>`).join("");
    svg = `<svg viewBox="0 0 ${HAND_W} ${HAND_H}" shape-rendering="crispEdges" aria-hidden="true">${paths}</svg>`;
    svgs.set(key, svg);
  }
  return svg;
}

/** 1px-per-pixel canvas for textures (scale with nearest-neighbour filtering) */
export function handCanvas(kind: HandKind, skin: HandSkin = DEFAULT_SKIN): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = HAND_W;
  canvas.height = HAND_H;
  const ctx = canvas.getContext("2d", TEXTURE_CANVAS);
  if (ctx) {
    for (const [x, y, c] of handPixels(kind, skin)) {
      ctx.fillStyle = c;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}
