import { TEXTURE_CANVAS } from "$theme/art/canvas";
import { BACK, PALM } from "$theme/art/handSprites";

/**
 * Pixel-art hands, from the hand images in inspiration/ (tools/extract_hands.py). The back of the
 * hand (knuckles, thumb inwards) is a hit with the hand flat; the palm (creases, lighter skin,
 * thumb outwards) is the palm-up hit, so the two read differently even when small. Colours are
 * palette roles, so hand skins (docs/PLAN.md D12) can recolour them per player.
 */
export type HandKind = "right" | "left" | "palm";

export interface HandPalette {
  readonly base: string;
  readonly light: string;
  readonly shade: string;
  readonly line: string;
  readonly nail: string;
  readonly outline: string;
  readonly cuff: string;
  readonly cuffLight: string;
  readonly cuffShade: string;
}

export const DEFAULT_HAND: HandPalette = {
  base: "#d9996f",
  light: "#ecb894",
  shade: "#a8684a",
  line: "#8e5338",
  nail: "#f3d6c2",
  outline: "#1b0f0c",
  cuff: "#5b4787",
  cuffLight: "#7a66a8",
  cuffShade: "#3b2c5e",
};

/** the palm side is paler and pinker than the back of the hand */
const PALM_SKIN = { base: "#f2c0a2", light: "#fcdcc8", shade: "#d9977c", line: "#a95c44" };

const CUFF_ROWS = 6;
const SPRITE_W = Math.max(...[...BACK, ...PALM].map((row) => row.length));
const SPRITE_H = Math.max(BACK.length, PALM.length);

export const HAND_W = SPRITE_W;
export const HAND_H = SPRITE_H + CUFF_ROWS;
/** the fingertip row, where a hit lands */
export const HAND_TIP_Y = 1;

/** every pixel of the sprite: [x, y, colour] */
export function handPixels(kind: HandKind, palette: HandPalette = DEFAULT_HAND): [number, number, string][] {
  const palm = kind === "palm";
  const rows = palm ? PALM : BACK;
  const skin = palm ? { ...palette, ...PALM_SKIN } : palette;
  const colours: Record<string, string> = {
    o: palette.outline,
    d: skin.line,
    s: skin.shade,
    b: skin.base,
    l: skin.light,
  };
  // centred, wrists on the same row so both sprites line up
  const width = Math.max(...rows.map((row) => row.length));
  const dx = Math.floor((SPRITE_W - width) / 2);
  const dy = SPRITE_H - rows.length;
  const out: [number, number, string][] = [];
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
          ? palette.outline
          : y === 0
            ? palette.cuffShade
            : x === from
              ? palette.cuffLight
              : x === to
                ? palette.cuffShade
                : palette.cuff;
        out.push([x + dx, SPRITE_H + y, colour]);
      }
    }
  }
  // the left hand is the right hand mirrored
  return kind === "left" ? out.map(([x, y, c]) => [HAND_W - 1 - x, y, c]) : out;
}

/** crisp SVG markup for DOM use */
export function handSvg(kind: HandKind, palette: HandPalette = DEFAULT_HAND): string {
  const rects = handPixels(kind, palette)
    .map(([x, y, c]) => `<rect x="${x}" y="${y}" width="1" height="1" fill="${c}"/>`)
    .join("");
  return `<svg viewBox="0 0 ${HAND_W} ${HAND_H}" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}

/** 1px-per-pixel canvas for textures (scale with nearest-neighbour filtering) */
export function handCanvas(kind: HandKind, palette: HandPalette = DEFAULT_HAND): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = HAND_W;
  canvas.height = HAND_H;
  const ctx = canvas.getContext("2d", TEXTURE_CANVAS);
  if (ctx) {
    for (const [x, y, c] of handPixels(kind, palette)) {
      ctx.fillStyle = c;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}
