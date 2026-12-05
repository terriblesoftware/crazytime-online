import { TEXTURE_CANVAS } from "$theme/art/canvas";
/**
 * Procedural pixel-art hands (original art). One 22×40 mask, shaded per pixel; the left hand and
 * the palm-up hand are mirrors with different shading. Hand skins (docs/PLAN.md D12) can later
 * swap the palette per player.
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

const PALM_SKIN = { base: "#eab48e", light: "#f6cfaf", shade: "#c4825f", line: "#b8714f" };

export const HAND_W = 22;
export const HAND_H = 40;
/** the fingertip row, where a hit lands */
export const HAND_TIP_Y = 2;

const MASK: readonly (readonly boolean[])[] = (() => {
  const m = Array.from({ length: HAND_H }, () => Array<boolean>(HAND_W).fill(false));
  const fill = (x0: number, x1: number, y0: number, y1: number) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) (m[y] as boolean[])[x] = true;
  };
  fill(4, 6, 5, 17);
  fill(8, 10, 2, 17);
  fill(12, 14, 4, 17);
  fill(16, 18, 8, 18);
  for (const [x, y] of [
    [4, 5],
    [6, 5],
    [8, 2],
    [10, 2],
    [12, 4],
    [14, 4],
    [16, 8],
    [18, 8],
  ] as const) {
    (m[y] as boolean[])[x] = false;
  }
  fill(4, 18, 16, 27);
  (m[27] as boolean[])[4] = false;
  (m[27] as boolean[])[18] = false;
  fill(6, 16, 27, 39);
  for (const [y, a, b] of [
    [14, 1, 2],
    [15, 1, 3],
    [16, 1, 3],
    [17, 2, 3],
    [18, 2, 3],
    [19, 2, 3],
    [20, 3, 3],
    [21, 3, 3],
  ] as const) {
    fill(a, b, y, y);
  }
  return m;
})();

const FINGERS = [
  [4, 5],
  [8, 2],
  [12, 4],
  [16, 8],
] as const;

/** every pixel of the sprite: [x, y, colour] */
export function handPixels(kind: HandKind, palette: HandPalette = DEFAULT_HAND): [number, number, string][] {
  const palm = kind === "palm";
  const mirror = kind !== "right";
  const skin = palm ? { ...palette, ...PALM_SKIN } : palette;
  const at = (x: number, y: number) => MASK[y]?.[x] ?? false;
  const out: [number, number, string][] = [];
  for (let y = 0; y < HAND_H; y++) {
    for (let x = 0; x < HAND_W; x++) {
      let colour: string | null = null;
      if (at(x, y)) {
        const cuff = y >= 33;
        const light = cuff ? palette.cuffLight : skin.light;
        const shade = cuff ? palette.cuffShade : skin.shade;
        const base = cuff ? palette.cuff : skin.base;
        colour = !at(x - 1, y) ? light : !at(x + 1, y) ? shade : base;
        if (y === 33) colour = palette.cuffShade;
        if (!palm && !cuff) {
          for (const [fx, top] of FINGERS)
            if (x === fx + 1 && y >= top + 1 && y <= top + 2) colour = palette.nail;
          if (y === 17 && [5, 9, 13, 17].includes(x)) colour = skin.line;
        }
        if (
          palm &&
          ((y === 20 && x >= 6 && x <= 13) ||
            (y === 23 && x >= 9 && x <= 16) ||
            (y === 18 && x >= 12 && x <= 17))
        ) {
          colour = skin.line;
        }
      } else if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) {
        colour = palette.outline;
      }
      if (colour) out.push([mirror ? HAND_W - 1 - x : x, y, colour]);
    }
  }
  return out;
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
