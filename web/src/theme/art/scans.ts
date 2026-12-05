import type { Card } from "$protocol/generated/Card";
import type { ClockType } from "$protocol/generated/ClockType";
import type { Time } from "$protocol/generated/Time";
import { formatTime } from "$protocol/counts";
import { TEXTURE_CANVAS } from "$theme/art/canvas";

/**
 * Card art from the scans of the physical deck (tools/crop_cards.py → public/art/cards).
 * Each time card is its own image because the painting shows that card's time; the corner number
 * plates are blank in the images and drawn here, crisp at any size.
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

/** pixel size of the drawn card canvases (the art files are 320 px) */
export const SCAN_PX = 320;

const url = (name: string) => `${import.meta.env.BASE_URL}art/cards/${name}.webp`;
export const extraArtUrl = (name: ExtraArt): string => url(name);

/** rule card art as CSS variables (--art-criteria-front, --art-effect-back, …) on the page root */
export function installRuleArt(root: HTMLElement = document.documentElement): void {
  for (const name of ["criteria-front", "effect-front", "criteria-back", "effect-back"] as const) {
    root.style.setProperty(`--art-${name}`, `url("${extraArtUrl(name)}")`);
  }
}

const images = new Map<string, HTMLImageElement>();
let loading: Promise<void> | null = null;

function load(name: string): Promise<void> {
  const image = new Image();
  image.decoding = "async";
  image.src = url(name);
  return image.decode().then(
    () => {
      images.set(name, image);
    },
    () => undefined, // a missing file falls back to the drawn placeholder art
  );
}

/** loads every card image once; resolves even if some fail */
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

/** where the four plates sit (centre as a fraction of the card, rotation), like the real cards */
const PLATES: readonly { x: number; y: number; turn: number }[] = [
  { x: 0.162, y: 0.064, turn: 0 },
  { x: 0.936, y: 0.162, turn: Math.PI / 2 },
  { x: 0.064, y: 0.838, turn: -Math.PI / 2 },
  { x: 0.838, y: 0.936, turn: Math.PI },
];
const PLATE_LENGTH = 0.31;
const PLATE_THICKNESS = 0.118;

/** four dark digit tiles "HH MM", centred on (0, 0) in a horizontal frame */
function plate(ctx: CanvasRenderingContext2D, digits: string, s: number): void {
  const length = PLATE_LENGTH * s;
  const height = PLATE_THICKNESS * s;
  const tile = length * 0.215;
  const gap = length * 0.02;
  const middle = length * 0.09;
  let x = -length / 2;
  ctx.font = `700 ${Math.round(height * 0.98)}px "Pixelify Sans", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = "#1b1a1f";
    ctx.beginPath();
    ctx.roundRect(x, -height / 2, tile, height, height * 0.16);
    ctx.fill();
    // the split-flap line
    ctx.fillStyle = "rgb(255 255 255 / 14%)";
    ctx.fillRect(x, -0.5, tile, 1);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(digits.charAt(i), x + tile / 2, height * 0.04);
    x += tile + (i === 1 ? middle : gap);
  }
}

/** the scanned face with drawn number plates, or null if its image is not loaded */
export function drawScannedFace(card: Card): HTMLCanvasElement | null {
  const image = images.get(`${card.clock}-${card.time}`);
  const made = image && blank();
  if (!image || !made) return null;
  const [c, ctx] = made;
  const s = SCAN_PX;
  ctx.drawImage(image, 0, 0, s, s);
  const digits = formatTime(card.time).replace(":", "");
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
