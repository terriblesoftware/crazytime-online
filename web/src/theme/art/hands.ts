import { TEXTURE_CANVAS } from "$theme/art/canvas";
import type { HandSkin } from "$protocol/generated/HandSkin";
import { BACK, PALM, ROBOT_BACK, ROBOT_PALM } from "$theme/art/handSprites";

/**
 * Pixel-art hands, from the hand images in inspiration/ (tools/extract_hands.py and
 * tools/extract_robot.py). The back of the hand (knuckles, thumb inwards) is a hit with the hand
 * flat; the palm (creases, lighter skin, thumb outwards) is the palm-up hit, so the two read
 * differently even when small. Every player has a skin: humans pick a skin tone and a sleeve
 * colour; bots always have robot hands.
 */
export type HandKind = "right" | "left" | "palm";

interface Tone {
  readonly base: string;
  readonly light: string;
  readonly shade: string;
  readonly line: string;
}
interface Sleeve {
  readonly cuff: string;
  readonly light: string;
  readonly shade: string;
}

/**
 * Skin tones (the server allows indices below its SKIN_TONES): three natural ones, light to dark,
 * then fantasy colours. Later: gloves and other accessories as further skin fields.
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

/** sleeve colours (the server allows indices below its SLEEVE_COLOURS) */
export const SLEEVES: readonly Sleeve[] = [
  { cuff: "#5b4787", light: "#7a66a8", shade: "#3b2c5e" },
  { cuff: "#2f6f73", light: "#4c9599", shade: "#1d4a4d" },
  { cuff: "#8a2f3a", light: "#b04a55", shade: "#5e1d26" },
  { cuff: "#9a7424", light: "#c49a3c", shade: "#6b4f14" },
  { cuff: "#3f6b34", light: "#5b8f4c", shade: "#2a4a22" },
  { cuff: "#2e3f7a", light: "#4a5fa8", shade: "#1d2a55" },
];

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

export const DEFAULT_SKIN: HandSkin = { Human: { tone: 1, sleeve: 0 } };

const CUFF_ROWS = 6;
const SPRITE_W = Math.max(...[...BACK, ...PALM, ...ROBOT_BACK, ...ROBOT_PALM].map((row) => row.length));
const SPRITE_H = Math.max(BACK.length, PALM.length);

export const HAND_W = SPRITE_W;
export const HAND_H = SPRITE_H + CUFF_ROWS;
/** the fingertip row, where a hit lands */
export const HAND_TIP_Y = 1;

/** a stable key for caching drawn skins */
export function skinKey(skin: HandSkin): string {
  return skin === "Robot" ? "robot" : `t${skin.Human.tone}s${skin.Human.sleeve}`;
}

/** every pixel of the sprite: [x, y, colour] */
export function handPixels(kind: HandKind, skin: HandSkin = DEFAULT_SKIN): [number, number, string][] {
  const palm = kind === "palm";
  const out: [number, number, string][] = [];
  if (skin === "Robot") {
    // steel hands: fingertips on the top row like human hands, and the wrist extended into a
    // steel forearm down to the bottom of the sprite
    const hand = palm ? ROBOT_PALM : ROBOT_BACK;
    const forearm = hand.slice(-3, -1);
    const rows = [...hand];
    while (rows.length < HAND_H) rows.splice(rows.length - 1, 0, forearm[rows.length % 2] ?? "");
    const dy = 0;
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const colour = ROBOT[row.charAt(x)];
        if (colour) out.push([x, y + dy, colour]);
      }
    });
  } else {
    const tone = SKIN_TONES[skin.Human.tone] ?? SKIN_TONES[1];
    const sleeve = SLEEVES[skin.Human.sleeve] ?? SLEEVES[0];
    if (!tone || !sleeve) return out;
    // the palm side is paler and pinker than the back of the hand
    const skinOf = palm
      ? {
          base: mix(tone.base, "#ffd8c8", 0.3),
          light: mix(tone.light, "#fff0e6", 0.3),
          shade: mix(tone.shade, "#e8a890", 0.25),
          line: tone.line,
        }
      : tone;
    const colours: Record<string, string> = {
      o: OUTLINE,
      d: skinOf.line,
      s: skinOf.shade,
      b: skinOf.base,
      l: skinOf.light,
    };
    const rows = palm ? PALM : BACK;
    // centred, wrists on the same row so both sprites line up
    const width = Math.max(...rows.map((row) => row.length));
    const dx = Math.floor((SPRITE_W - width) / 2);
    const dy = SPRITE_H - rows.length;
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const colour = colours[row.charAt(x)];
        if (colour) out.push([x + dx, y + dy, colour]);
      }
    });
    // a sleeve cuff under the wrist
    const wrist = rows.at(-1) ?? "";
    const from = wrist.search(/[^.]/);
    const to = wrist.search(/[^.]\.*$/);
    if (from >= 0) {
      for (let y = 0; y < CUFF_ROWS; y++) {
        for (let x = from - 1; x <= to + 1; x++) {
          const edge = x === from - 1 || x === to + 1 || y === CUFF_ROWS - 1;
          const colour = edge
            ? OUTLINE
            : y === 0
              ? sleeve.shade
              : x === from
                ? sleeve.light
                : x === to
                  ? sleeve.shade
                  : sleeve.cuff;
          out.push([x + dx, SPRITE_H + y, colour]);
        }
      }
    }
  }
  // the left hand is the right hand mirrored
  return kind === "left" ? out.map(([x, y, c]) => [HAND_W - 1 - x, y, c]) : out;
}

/** crisp SVG markup for DOM use */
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

export function handSvg(kind: HandKind, skin: HandSkin = DEFAULT_SKIN): string {
  const rects = handPixels(kind, skin)
    .map(([x, y, c]) => `<rect x="${x}" y="${y}" width="1" height="1" fill="${c}"/>`)
    .join("");
  return `<svg viewBox="0 0 ${HAND_W} ${HAND_H}" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}

/** a player's own colour, from their sleeve */
export function playerColour(skin: HandSkin = DEFAULT_SKIN): string {
  if (skin === "Robot") return "#5b7478";
  return SLEEVES[skin.Human.sleeve]?.light ?? "#7a66a8";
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
