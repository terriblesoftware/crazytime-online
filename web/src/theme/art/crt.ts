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

/** the effect card's printed panel (tools/crop_cards.py EFF_PANEL), as fractions of the card */
const PANEL = { left: 0.164, top: 0.365, right: 0.835, bottom: 0.6265 } as const;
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
): Token[][] {
  const tokens: Token[] = words.flatMap((piece) =>
    piece.text
      .split(/(\s+)/)
      .filter((w) => w !== "")
      .map((w) => ({ text: w, hot: piece.hot })),
  );
  const measure = (token: Token) => {
    ctx.font = `${token.hot ? 700 : 400} ${String(size)}px ${CARD_FONT}`;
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
 * The effect card as printed: the card art (its own panel painted over), and the English panel on
 * it like the cards' (white, rounded, soft shadow, the key phrase bold red, an "advanced" banner),
 * the text as large as fits for reading through the tube.
 */
export function paintRuleCard(
  art: HTMLCanvasElement | null,
  words: readonly Segment[],
  banner: string | null,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = CRT_W;
  canvas.height = CRT_H;
  const ctx = canvas.getContext("2d", TEXTURE_CANVAS);
  if (!ctx) return canvas;
  ctx.fillStyle = "#07060a";
  ctx.fillRect(0, 0, CRT_W, CRT_H);
  const size = 268;
  const x0 = Math.round((CRT_W - size) / 2);
  const y0 = Math.round((CRT_H - size) / 2);
  if (art) ctx.drawImage(art, x0, y0, size, size);
  else {
    ctx.fillStyle = "#c4693a";
    ctx.fillRect(x0, y0, size, size);
  }
  const left = x0 + size * PANEL.left;
  const width = size * (PANEL.right - PANEL.left);
  const minHeight = size * (PANEL.bottom - PANEL.top);
  const middle = y0 + (size * (PANEL.top + PANEL.bottom)) / 2;
  const padX = width * 0.06;
  const padY = width * 0.05;
  // the largest size that fits the printed panel; failing that, the panel grows (like the cards)
  let fontSize = 22;
  let lines: Token[][] = [];
  const contentHeight = (n: number, px: number) => n * px * 1.2 + (banner ? px * 1.5 : 0);
  for (; fontSize > 11; fontSize--) {
    lines = layout(ctx, words, width - padX * 2, fontSize);
    if (contentHeight(lines.length, fontSize) + padY * 2 <= minHeight) break;
  }
  const height = Math.max(minHeight, contentHeight(lines.length, fontSize) + padY * 2);
  const top = middle - height / 2;
  ctx.save();
  ctx.shadowColor = "rgb(0 0 0 / 45%)";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.roundRect(left, top, width, height, size * 0.022);
  ctx.fill();
  ctx.restore();
  let y = middle - contentHeight(lines.length, fontSize) / 2;
  ctx.textBaseline = "top";
  if (banner) {
    ctx.font = `700 ${String(Math.round(fontSize * 1.02))}px ${BANNER_FONT}`;
    const bw = ctx.measureText(banner).width + fontSize * 0.9;
    ctx.fillStyle = "#b71c1c";
    ctx.fillRect(left + width / 2 - bw / 2, y, bw, fontSize * 1.22);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.fillText(banner, left + width / 2, y + fontSize * 0.1);
    y += fontSize * 1.5;
  }
  ctx.textAlign = "left";
  for (const line of lines) {
    const widths = line.map((token) => {
      ctx.font = `${token.hot ? 700 : 400} ${String(fontSize)}px ${CARD_FONT}`;
      return ctx.measureText(token.text).width;
    });
    let x = left + width / 2 - widths.reduce((a, b) => a + b, 0) / 2;
    line.forEach((token, k) => {
      ctx.font = `${token.hot ? 700 : 400} ${String(fontSize)}px ${CARD_FONT}`;
      ctx.fillStyle = token.hot ? HOT : INK;
      ctx.fillText(token.text, x, y);
      x += widths[k] ?? 0;
    });
    y += fontSize * 1.2;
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
  for (let y = 0; y < CRT_H; y++) {
    const rowGain = (1 + (band === null ? 0 : bandGain(g.rowV[y] ?? 0, band))) * flicker * level;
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
