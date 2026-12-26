import { TEXTURE_CANVAS } from "$theme/art/canvas";
import type { Segment } from "$lib/emphasis";

/**
 * The rules wall's CRT: a screen behind curved glass. Each frame samples a source picture through
 * a barrel distortion and adds scanlines, a vignette, a rolling bright band, a little flicker and
 * a glare spot on the glass. The beam switches on (a line that opens up) and off (the classic
 * shutdown: the picture squashes to a line, the line to a dot, the dot fades); switched off, the tube
 * is dark glass. `paintRuleCard` draws the effect card (the red rule card with its text, as printed) as a source.
 */
export const CRT_W = 384;
export const CRT_H = 288;

const CARD_FONT = '"Source Sans 3", "Myriad Pro", sans-serif';
const BANNER_FONT = '"Source Serif 4", Georgia, serif';
const INK = "#2a2a2e";
const HOT = "#c4261c";

interface Token {
  readonly text: string;
  readonly hot: boolean;
}

/** words (keeping which are hot) wrapped into lines that fit `width` at the current size */
function layout(
  ctx: CanvasRenderingContext2D,
  words: readonly Segment[],
  width: number,
  size: number,
  /** of the words that are not hot */
  weight: number,
): Token[][] {
  const tokens: Token[] = words.flatMap((piece) =>
    piece.text
      .split(/(\s+)/)
      .filter((w) => w !== "")
      .map((w) => ({ text: w, hot: piece.hot })),
  );
  const measure = (token: Token) => {
    ctx.font = `${token.hot ? 700 : weight} ${String(size)}px ${CARD_FONT}`;
    return ctx.measureText(token.text).width;
  };
  const lines: Token[][] = [[]];
  let used = 0;
  for (const token of tokens) {
    const line = lines[lines.length - 1] ?? [];
    const w = measure(token);
    const space = /^\s+$/.test(token.text);
    if (!space && used + w > width && line.length > 0) {
      // a new line, without the space that ended the last one
      while (line.length > 0 && /^\s+$/.test(line[line.length - 1]?.text ?? "")) line.pop();
      lines.push([token]);
      used = w;
    } else if (!(space && line.length === 0)) {
      line.push(token);
      used += w;
    }
  }
  return lines;
}

/**
 * How a rule is put on the tube: as its card, or on a sheet of paper nearly as big as the tube, for a
 * wall of text ("fine") or to have it as large as it goes ("large", ui/reading)
 */
export type RuleSheet = "card" | "fine" | "large";
/** a sheet's distance to the tube's edges, its margin, and the largest and the lightest type on it */
const SHEETS = {
  fine: { x: 20, y: 12, margin: 5, size: 24, weight: 400 },
  large: { x: 26, y: 22, margin: 7, size: 44, weight: 600 },
};
const PAPER = "#f3efe9";

/**
 * The effect card as printed: the real card's art (its German text taken out) with the English set
 * in its panel (`box`: [left, top, right, bottom] fractions of the card), the key phrase bold red
 * and an "advanced" banner where the card has one; the text as large as fits, for reading through
 * the tube.
 */
export function paintRuleCard(
  art: CanvasImageSource | null,
  box: readonly [number, number, number, number],
  words: readonly Segment[],
  banner: string | null,
  how: RuleSheet = "card",
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = CRT_W;
  canvas.height = CRT_H;
  const ctx = canvas.getContext("2d", TEXTURE_CANVAS);
  if (!ctx) return canvas;
  ctx.fillStyle = "#07060a";
  ctx.fillRect(0, 0, CRT_W, CRT_H);
  const size = 272;
  const x0 = (CRT_W - size) / 2;
  const y0 = (CRT_H - size) / 2;
  const sheet = how === "card" ? null : SHEETS[how];
  if (sheet) {
    ctx.fillStyle = PAPER;
    ctx.beginPath();
    ctx.roundRect(sheet.x, sheet.y, CRT_W - sheet.x * 2, CRT_H - sheet.y * 2, how === "large" ? 8 : 0);
    ctx.fill();
  } else if (art) ctx.drawImage(art, x0, y0, size, size);
  const left = sheet ? sheet.x + sheet.margin : x0 + size * box[0];
  const width = sheet ? CRT_W - left * 2 : size * (box[2] - box[0]);
  const top = sheet ? sheet.y : y0 + size * box[1];
  const height = sheet ? CRT_H - top * 2 : size * (box[3] - box[1]);
  const weight = sheet?.weight ?? 400;
  // the banner grows with the words, but over large type it is no larger than it has to be
  const bannerPx = (px: number) => Math.min(px, 24);
  const contentHeight = (n: number, px: number) => n * px * 1.18 + (banner ? bannerPx(px) * 1.5 : 0);
  let fontSize = sheet?.size ?? 24;
  let lines: Token[][] = [];
  const bannerSize = (px: number) => Math.round(bannerPx(px) * 0.92);
  const bannerWidth = (px: number) => {
    if (!banner) return 0;
    ctx.font = `700 ${String(bannerSize(px))}px ${BANNER_FONT}`;
    return ctx.measureText(banner).width + bannerPx(px) * 0.9;
  };
  // the largest size at which the words fit the panel's height and the banner its width
  for (; fontSize > 9; fontSize--) {
    lines = layout(ctx, words, width - 6, fontSize, weight);
    if (contentHeight(lines.length, fontSize) <= height - 4 && bannerWidth(fontSize) <= width - 6) break;
  }
  let y = top + (height - contentHeight(lines.length, fontSize)) / 2;
  ctx.textBaseline = "top";
  if (banner) {
    const bw = bannerWidth(fontSize);
    ctx.font = `700 ${String(bannerSize(fontSize))}px ${BANNER_FONT}`;
    ctx.fillStyle = "#b71c1c";
    ctx.fillRect(left + width / 2 - bw / 2, y, bw, bannerPx(fontSize) * 1.22);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.fillText(banner, left + width / 2, y + bannerPx(fontSize) * 0.1);
    y += bannerPx(fontSize) * 1.5;
  }
  ctx.textAlign = "left";
  for (const line of lines) {
    const widths = line.map((token) => {
      ctx.font = `${token.hot ? 700 : weight} ${String(fontSize)}px ${CARD_FONT}`;
      return ctx.measureText(token.text).width;
    });
    let x = left + width / 2 - widths.reduce((a, b) => a + b, 0) / 2;
    line.forEach((token, k) => {
      ctx.font = `${token.hot ? 700 : weight} ${String(fontSize)}px ${CARD_FONT}`;
      ctx.fillStyle = token.hot ? HOT : INK;
      ctx.fillText(token.text, x, y);
      x += widths[k] ?? 0;
    });
    y += fontSize * 1.18;
  }
  return canvas;
}

export function readSource(canvas: HTMLCanvasElement): ImageData | null {
  return canvas.getContext("2d", TEXTURE_CANVAS)?.getImageData(0, 0, CRT_W, CRT_H) ?? null;
}

/** where the electron beam is: how much of the picture shows, and how bright the beam glows */
export interface Beam {
  /** 0 = dark tube … 1 = full brightness */
  readonly level: number;
  /** the visible picture's width and height as fractions of the tube */
  readonly scaleX: number;
  readonly scaleY: number;
  /** 0..1: the picture washed out to white (a beam squeezed into a line or a dot is bright) */
  readonly flash: number;
}

export const BEAM_ON: Beam = { level: 1, scaleX: 1, scaleY: 1, flash: 0 };
export const BEAM_OFF: Beam = { level: 0, scaleX: 0, scaleY: 0, flash: 0 };
/** seconds for switching on and off */
export const BEAM_ON_S = 0.32;
export const BEAM_OFF_S = 0.55;

const clamp = (x: number) => Math.max(0, Math.min(1, x));

/** the beam `s` seconds after switching on (true) or off (false) */
export function beamAt(on: boolean, s: number): Beam {
  if (on) {
    // a bright line draws out sideways, then opens up into the picture
    if (s >= BEAM_ON_S) return BEAM_ON;
    const a = clamp(s / 0.1);
    const b = clamp((s - 0.1) / 0.22);
    return { level: 1, scaleX: Math.max(0.02, a), scaleY: Math.max(0.012, b), flash: 1 - b * b };
  }
  // the picture squashes to a line, the line shrinks to a dot, the dot fades
  if (s >= BEAM_OFF_S) return BEAM_OFF;
  const squash = clamp(s / 0.12);
  const shrink = clamp((s - 0.12) / 0.16);
  const fade = clamp((s - 0.28) / 0.27);
  return {
    level: 1 - fade,
    scaleX: Math.max(0.012, 1 - shrink * 0.985),
    scaleY: Math.max(0.012, 1 - squash),
    flash: Math.min(1, squash * 1.4),
  };
}

export interface CrtFrame {
  /** the picture; null shows black where the beam is */
  readonly source: ImageData | null;
  readonly beam: Beam;
  /** seconds, for the flicker and the rolling band */
  readonly time: number;
}

const BARREL = 0.09;

/**
 * Everything about a tube pixel that never changes, computed once: where on the curved glass it
 * samples (-1..1 before the beam's scaling), how much the vignette and scanlines darken it, the
 * glare added on top, and whether it is on the glass at all.
 */
interface Geometry {
  readonly glass: Uint8Array;
  readonly su: Float32Array;
  readonly sv: Float32Array;
  readonly vignette: Float32Array;
  /** vignette × scanline */
  readonly shade: Float32Array;
  readonly glare: Uint8Array;
  /** each row's v (-1 top .. 1 bottom), for the rolling band */
  readonly rowV: Float32Array;
}

let geometry: Geometry | null = null;

function tube(): Geometry {
  if (geometry) return geometry;
  const n = CRT_W * CRT_H;
  const g = {
    glass: new Uint8Array(n),
    su: new Float32Array(n),
    sv: new Float32Array(n),
    vignette: new Float32Array(n),
    shade: new Float32Array(n),
    glare: new Uint8Array(n),
    rowV: new Float32Array(CRT_H),
  };
  for (let y = 0; y < CRT_H; y++) {
    const v = (y / (CRT_H - 1)) * 2 - 1;
    g.rowV[y] = v;
    for (let x = 0; x < CRT_W; x++) {
      const u = (x / (CRT_W - 1)) * 2 - 1;
      const r2 = u * u + v * v;
      const i = y * CRT_W + x;
      const su = u * (1 + BARREL * r2);
      const sv = v * (1 + BARREL * r2);
      g.su[i] = su;
      g.sv[i] = sv;
      g.glass[i] = Math.abs(su) <= 1 && Math.abs(sv) <= 1 ? 1 : 0;
      const vignette = 1 - 0.5 * r2 ** 1.4;
      g.vignette[i] = vignette;
      g.shade[i] = vignette * (y % 3 === 2 ? 0.8 : 1);
      // glare on the glass, top left, in hard steps (there even when the tube is off)
      const gx = (u + 0.52) / 0.36;
      const gy = (v + 0.62) / 0.12;
      const glare = gx * gx + gy * gy;
      g.glare[i] = glare < 0.35 ? 26 : glare < 1 ? 13 : 0;
    }
  }
  geometry = g;
  return g;
}

const flickerAt = (t: number) => 0.96 + 0.04 * Math.sin(t * 47) * Math.sin(t * 13);
const bandAt = (t: number) => ((t * 0.35) % 1.5) * 2 - 1.5;
/** how much the rolling band brightens a row */
const bandGain = (v: number, band: number) => 0.07 * Math.max(0, 1 - Math.abs(v - band) * 4);

/** where a tube pixel looks in the opened-up picture: the byte of the spot's upper left neighbour, the
 * steps to the ones right and below, and how far it lies towards them */
interface Lookup {
  readonly at: Uint32Array;
  readonly right: Uint8Array;
  readonly below: Uint16Array;
  readonly fx: Float64Array;
  readonly fy: Float64Array;
}
let lookup: Lookup | null = null;

/** the lookups for the whole picture (the beam fully open), worked out once */
function openLookup(): Lookup {
  if (lookup) return lookup;
  const g = tube();
  const n = CRT_W * CRT_H;
  const l = {
    at: new Uint32Array(n),
    right: new Uint8Array(n),
    below: new Uint16Array(n),
    fx: new Float64Array(n),
    fy: new Float64Array(n),
  };
  for (let p = 0; p < n; p++) {
    if (!g.glass[p]) continue;
    const x = (((g.su[p] ?? 0) + 1) / 2) * (CRT_W - 1);
    const y = (((g.sv[p] ?? 0) + 1) / 2) * (CRT_H - 1);
    const [x0, y0] = [Math.floor(x), Math.floor(y)];
    l.at[p] = (y0 * CRT_W + x0) * 4;
    l.right[p] = x0 < CRT_W - 1 ? 4 : 0;
    l.below[p] = y0 < CRT_H - 1 ? CRT_W * 4 : 0;
    l.fx[p] = x - x0;
    l.fy[p] = y - y0;
  }
  lookup = l;
  return l;
}

/** the opened-up picture: what `renderTube` paints for it, without its sums for a squeezed beam */
function renderOpen(d: Uint8ClampedArray, src: Uint8ClampedArray, rowGain: (y: number) => number): void {
  const { glass, vignette, shade, glare } = tube();
  const { at, right, below, fx, fy } = openLookup();
  let p = 0;
  for (let y = 0; y < CRT_H; y++) {
    const gain = rowGain(y);
    for (let x = 0; x < CRT_W; x++, p++) {
      const i = p * 4;
      d[i + 3] = 255;
      if (!glass[p]) {
        d[i] = d[i + 1] = d[i + 2] = 0;
        continue;
      }
      const dark = vignette[p] ?? 1;
      const k = (shade[p] ?? 1) * gain;
      const shine = glare[p] ?? 0;
      const u = fx[p] ?? 0;
      const v = fy[p] ?? 0;
      const a = at[p] ?? 0;
      const b = a + (right[p] ?? 0);
      const c = a + (below[p] ?? 0);
      const e = b + (below[p] ?? 0);
      const wa = (1 - u) * (1 - v);
      const wb = u * (1 - v);
      const wc = (1 - u) * v;
      const we = u * v;
      const red = (src[a] ?? 0) * wa + (src[b] ?? 0) * wb + (src[c] ?? 0) * wc + (src[e] ?? 0) * we;
      const green =
        (src[a + 1] ?? 0) * wa + (src[b + 1] ?? 0) * wb + (src[c + 1] ?? 0) * wc + (src[e + 1] ?? 0) * we;
      const blue =
        (src[a + 2] ?? 0) * wa + (src[b + 2] ?? 0) * wb + (src[c + 2] ?? 0) * wc + (src[e + 2] ?? 0) * we;
      d[i] = Math.max(15 * dark, red * k) + shine;
      d[i + 1] = Math.max(18 * dark, green * k * 1.01) + shine;
      d[i + 2] = Math.max(17 * dark, blue * k * 1.03) + shine;
    }
  }
}

function bilinear(src: Uint8ClampedArray, x: number, y: number, c: number): number {
  const x0 = Math.max(0, Math.min(CRT_W - 1, Math.floor(x)));
  const y0 = Math.max(0, Math.min(CRT_H - 1, Math.floor(y)));
  const x1 = Math.min(CRT_W - 1, x0 + 1);
  const y1 = Math.min(CRT_H - 1, y0 + 1);
  const fx = Math.max(0, Math.min(1, x - x0));
  const fy = Math.max(0, Math.min(1, y - y0));
  const a = src[(y0 * CRT_W + x0) * 4 + c] ?? 0;
  const b = src[(y0 * CRT_W + x1) * 4 + c] ?? 0;
  const d = src[(y1 * CRT_W + x0) * 4 + c] ?? 0;
  const e = src[(y1 * CRT_W + x1) * 4 + c] ?? 0;
  return (a + (b - a) * fx) * (1 - fy) + (d + (e - d) * fx) * fy;
}

/** the output buffer, reused every frame */
let frameImage: ImageData | null = null;

/** one frame of the tube, pixel by pixel: used while the beam switches on or off */
export function paintCrt(ctx: CanvasRenderingContext2D, frame: CrtFrame): void {
  ctx.putImageData(renderTube(ctx, frame, flickerAt(frame.time), bandAt(frame.time)), 0, 0);
}

function renderTube(
  ctx: CanvasRenderingContext2D,
  frame: CrtFrame,
  flicker: number,
  band: number | null,
): ImageData {
  const g = tube();
  frameImage ??= ctx.createImageData(CRT_W, CRT_H);
  const out = frameImage;
  const d = out.data;
  const src = frame.source?.data;
  const { level, scaleX, scaleY, flash } = frame.beam;
  const gainAt = (y: number) => (1 + (band === null ? 0 : bandGain(g.rowV[y] ?? 0, band))) * flicker * level;
  if (src && scaleX === 1 && scaleY === 1 && flash === 0) {
    renderOpen(d, src, gainAt);
    return out;
  }
  for (let y = 0; y < CRT_H; y++) {
    const rowGain = gainAt(y);
    for (let x = 0; x < CRT_W; x++) {
      const p = y * CRT_W + x;
      const i = p * 4;
      d[i + 3] = 255;
      // outside the curved glass: the black of the bezel's throat
      if (!g.glass[p]) {
        d[i] = 0;
        d[i + 1] = 0;
        d[i + 2] = 0;
        continue;
      }
      const vignette = g.vignette[p] ?? 1;
      // the dead tube: dark grey-green glass
      let r = 15 * vignette;
      let gg = 18 * vignette;
      let b = 17 * vignette;
      const pu = (g.su[p] ?? 0) / scaleX;
      const pv = (g.sv[p] ?? 0) / scaleY;
      if (level > 0 && Math.abs(pu) <= 1 && Math.abs(pv) <= 1) {
        let cr = 0;
        let cg = 0;
        let cb = 0;
        if (src) {
          const sx = ((pu + 1) / 2) * (CRT_W - 1);
          const sy = ((pv + 1) / 2) * (CRT_H - 1);
          cr = bilinear(src, sx, sy, 0);
          cg = bilinear(src, sx, sy, 1);
          cb = bilinear(src, sx, sy, 2);
        }
        cr += (235 - cr) * flash;
        cg += (240 - cg) * flash;
        cb += (255 - cb) * flash;
        const k = (g.shade[p] ?? 1) * rowGain;
        r = Math.max(r, cr * k);
        gg = Math.max(gg, cg * k * 1.01);
        b = Math.max(b, cb * k * 1.03);
      }
      const glare = g.glare[p] ?? 0;
      d[i] = r + glare;
      d[i + 1] = gg + glare;
      d[i + 2] = b + glare;
    }
  }
  return out;
}

/**
 * The switched-on picture without flicker or the rolling band, rendered once per card: in steady
 * state those two are laid over it by `paintSteady`, so no pixel loop runs per frame.
 */
export function bakeSteady(source: ImageData): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = CRT_W;
  canvas.height = CRT_H;
  const ctx = canvas.getContext("2d");
  if (ctx) ctx.putImageData(renderTube(ctx, { source, beam: BEAM_ON, time: 0 }, 1, null), 0, 0);
  return canvas;
}

/** a steady frame: the baked picture, brightened along the rolling band, dimmed by the flicker */
export function paintSteady(ctx: CanvasRenderingContext2D, steady: HTMLCanvasElement, time: number): void {
  const g = tube();
  const band = bandAt(time);
  ctx.save();
  ctx.globalCompositeOperation = "copy";
  ctx.drawImage(steady, 0, 0);
  // the band adds a few percent of the picture to itself, a few rows at a time
  ctx.globalCompositeOperation = "lighter";
  const STRIP = 3;
  for (let y = 0; y < CRT_H; y += STRIP) {
    const gain = bandGain(g.rowV[Math.min(CRT_H - 1, y + 1)] ?? 0, band);
    if (gain <= 0) continue;
    ctx.globalAlpha = gain;
    ctx.drawImage(steady, 0, y, CRT_W, STRIP, 0, y, CRT_W, STRIP);
  }
  // the flicker scales everything a little
  const f = Math.round(flickerAt(time) * 255);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = `rgb(${String(f)} ${String(f)} ${String(f)})`;
  ctx.fillRect(0, 0, CRT_W, CRT_H);
  ctx.restore();
}
