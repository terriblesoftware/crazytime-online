import type { Card } from "$protocol/generated/Card";
import type { ClockType } from "$protocol/generated/ClockType";
import type { Time } from "$protocol/generated/Time";
import { formatCount } from "$protocol/counts";
import { TEXTURE_CANVAS } from "$theme/art/canvas";

/**
 * Card art from the scans of the physical deck (tools/crop_cards.py → public/art/cards): whole
 * cards, white border included, exactly straightened, with transparent rounded corners
 * (CARD_CORNER). Each time card is its own image because the painting shows that card's time; the
 * corner number plates are blank in the images and drawn here, crisp at any size.
 */

/** the physical deck (asset list only; the server owns the actual deck) */
const DECK: Readonly<Record<ClockType, readonly Time[]>> = {
  Sun: ["One", "Three", "Four", "Five", "Six", "SevenThirty", "Eleven", "Twelve"],
  Hourglass: ["One", "Two", "Three", "Four", "Five", "Six", "Ten", "Eleven"],
  Chinese: ["One", "Two", "Four", "Five", "Six", "Seven", "EightThirty", "Twelve"],
  Yellow: ["One", "Two", "Three", "Four", "Five", "Nine", "Ten", "Eleven"],
  Purple: ["Two", "Three", "Six", "Seven", "Eight", "Nine", "TenThirty", "Twelve"],
  Watch: ["One", "Two", "Seven", "Eight", "Nine", "Ten", "ElevenThirty", "Twelve"],
  Atomic: ["Two", "Three", "Eight", "Nine", "Ten", "Eleven", "TwelveThirty"],
  TimeMachine: ["One", "Three", "Four", "Five", "Six", "Seven", "Eight", "NineThirty"],
};

export type ExtraArt = "back" | "criteria-back" | "effect-back" | "criteria-front" | "effect-front" | "stop";

/** the cards' corner radius as a fraction of their side (measured off the scans) */
export const CARD_CORNER = 0.0671;

/** pixel size of the drawn card canvases (the art files are 320 px) */
export const SCAN_PX = 320;

const url = (name: string) => `${import.meta.env.BASE_URL}art/cards/${name}.webp`;
export const extraArtUrl = (name: ExtraArt): string => url(name);

/** one painting per clock type, for rule cards that name a type (hands at a neutral time) */
const TYPE_PICTURE: Readonly<Record<ClockType, Time>> = {
  Sun: "Twelve",
  Hourglass: "Two",
  Chinese: "Five",
  Yellow: "Ten",
  Purple: "Twelve",
  Watch: "Ten",
  Atomic: "TwelveThirty",
  TimeMachine: "Five",
};
export const clockArtUrl = (clock: ClockType): string => url(`${clock}-${TYPE_PICTURE[clock]}`);

/** a printed rule card's art (tools/rule_cards.py): rule-criteria, rule-effect, rule-<ClockType>, … */
export const ruleArtUrl = (name: string): string => url(name);

/** a rule card's art as an image, for drawing it on a canvas (the CRT); null if it fails */
export function loadRuleArt(name: string): Promise<HTMLImageElement | null> {
  const image = new Image();
  image.src = url(name);
  return image.decode().then(
    () => image,
    () => null,
  );
}

/** rule card art as CSS variables (--art-criteria-front, --art-effect-back, …) on the page root */
export function installRuleArt(root: HTMLElement = document.documentElement): void {
  for (const name of ["criteria-front", "effect-front", "criteria-back", "effect-back"] as const) {
    root.style.setProperty(`--art-${name}`, `url("${extraArtUrl(name)}")`);
  }
}

const images = new Map<string, HTMLImageElement>();
let loading: Promise<void> | null = null;
const listeners = new Set<(name: string) => void>();
/** a picture that fails is asked for again after these waits (ms), then left to the drawn art */
const RETRY_MS = [1500, 5000, 15000] as const;

/** the art of a time card, as onCardArt names it */
export const cardArtName = (card: Card): string => `${card.clock}-${card.time}`;

/**
 * Tells of each card picture as it arrives. Nothing on the table waits for the pictures (on a slow
 * connection one of them can take ages): it is drawn without them, and again once they are here.
 */
export function onCardArt(listener: (name: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function load(name: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    const image = new Image();
    image.decoding = "async";
    image.src = url(name);
    try {
      await image.decode();
      images.set(name, image);
      for (const listener of [...listeners]) listener(name);
      return;
    } catch {
      const wait = RETRY_MS[attempt];
      if (wait === undefined) return; // the drawn placeholder art stays
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}

/** loads every card image once; resolves when all are here or given up on (may take long) */
export function preloadCardArt(): Promise<void> {
  loading ??= Promise.all([
    ...Object.entries(DECK).flatMap(([clock, times]) => times.map((time) => load(`${clock}-${time}`))),
    load("back"),
    load("stop"),
  ]).then(() => undefined);
  return loading;
}

function blank(size = SCAN_PX): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d", TEXTURE_CANVAS);
  return ctx ? [c, ctx] : null;
}

/**
 * where the four plates sit (centre as a fraction of the whole card, white border included, and
 * rotation), like the real cards; measured by tools/crop_cards.py
 */
const PLATES: readonly { x: number; y: number; turn: number }[] = [
  { x: 0.1876, y: 0.0919, turn: 0 },
  { x: 0.907, y: 0.1849, turn: Math.PI / 2 },
  { x: 0.0908, y: 0.8114, turn: -Math.PI / 2 },
  { x: 0.8152, y: 0.9054, turn: Math.PI },
];
const PLATE_LENGTH = 0.2784;
const PLATE_THICKNESS = 0.093;

/**
 * A 5×7 pixel digit font made to stay apart when tiny: the 3 has a flat top and is open on the
 * left, the 2 has a straight base, the 8 has two closed loops, so none of them blur into an 8.
 */
const DIGITS: Readonly<Record<string, readonly string[]>> = {
  "0": [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  "3": ["#####", "...#.", "..#..", "...#.", "....#", "#...#", ".###."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": ["..##.", ".#...", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "...#.", ".##.."],
};

/** one digit, stretched to fill a w×h box whose top left is (x, y) */
function glyph(
  ctx: CanvasRenderingContext2D,
  digit: string,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const rows = DIGITS[digit];
  if (!rows) return;
  const cw = w / 5;
  const ch = h / 7;
  rows.forEach((row, r) => {
    for (let c = 0; c < 5; c++) {
      if (row.charAt(c) !== "#") continue;
      // cells snap to whole canvas pixels so strokes stay crisp and even
      const x0 = Math.round(x + c * cw);
      const y0 = Math.round(y + r * ch);
      ctx.fillRect(x0, y0, Math.round(x + (c + 1) * cw) - x0, Math.round(y + (r + 1) * ch) - y0);
    }
  });
}

/** four dark digit tiles "HH MM", centred on (0, 0) in a horizontal frame */
function plate(ctx: CanvasRenderingContext2D, digits: string, s: number): void {
  const length = PLATE_LENGTH * s;
  const height = PLATE_THICKNESS * s;
  const tile = length * 0.232;
  const gap = length * 0.012;
  const middle = length * 0.048;
  let x = -length / 2;
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = "#16151a";
    ctx.beginPath();
    ctx.roundRect(x, -height / 2, tile, height, height * 0.14);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    const padX = tile * 0.16;
    const padY = height * 0.12;
    glyph(ctx, digits.charAt(i), x + padX, -height / 2 + padY, tile - padX * 2, height - padY * 2);
    x += tile + (i === 1 ? middle : gap);
  }
}

/** the scanned face with drawn number plates, or null if its image is not loaded */
export function drawScannedFace(card: Card): HTMLCanvasElement | null {
  const image = images.get(cardArtName(card));
  const made = image && blank();
  if (!image || !made) return null;
  const [c, ctx] = made;
  const s = SCAN_PX;
  ctx.drawImage(image, 0, 0, s, s);
  const digits = formatCount(card.time).replace(":", "");
  for (const { x, y, turn } of PLATES) {
    ctx.save();
    ctx.translate(x * s, y * s);
    ctx.rotate(turn);
    plate(ctx, digits, s);
    ctx.restore();
  }
  return c;
}

/** one of the other scanned pieces (card back, stop card), or null if not loaded */
export function drawScannedExtra(name: ExtraArt): HTMLCanvasElement | null {
  const image = images.get(name);
  const made = image && blank();
  if (!image || !made) return null;
  const [c, ctx] = made;
  ctx.drawImage(image, 0, 0, SCAN_PX, SCAN_PX);
  return c;
}

const faceUrls = new Map<string, string>();
/**
 * A time card's face (with its plates) as an image URL, for DOM use (the minimal look). Painted
 * once per card; null until the art is loaded (preloadCardArt).
 */
export function scannedFaceUrl(card: Card): string | null {
  const key = cardArtName(card);
  const known = faceUrls.get(key);
  if (known) return known;
  const canvas = drawScannedFace(card);
  if (!canvas) return null;
  const made = canvas.toDataURL("image/webp", 0.92);
  faceUrls.set(key, made);
  return made;
}
