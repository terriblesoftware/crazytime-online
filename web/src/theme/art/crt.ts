import { TEXTURE_CANVAS } from "$theme/art/canvas";

/**
 * The rules wall's CRT: a screen behind curved glass. Each frame samples a source picture through
 * a barrel distortion and adds scanlines, a vignette, a rolling bright band, a little flicker and
 * a glare spot on the glass. The beam switches on (a line that opens up) and off (the classic
 * shutdown: the picture squashes to a line, the line to a dot, the dot fades); switched off, the tube
 * is dark glass. `paintRuleCard` draws the effect card (the red rule card with its text) as a source.
 */
export const CRT_W = 384;
export const CRT_H = 288;

/** the blank white text panel on the rule card art, as fractions of the card (tools/crop_cards.py) */
const PANEL = { left: 0.12, top: 0.28, right: 0.88, bottom: 0.68 } as const;
const INK: readonly [number, number, number] = [29, 24, 38];

/** the effect card, centred on a dark screen, with crisp text in its white panel */
export function paintRuleCard(art: HTMLCanvasElement | null, text: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = CRT_W;
  canvas.height = CRT_H;
  const ctx = canvas.getContext("2d", TEXTURE_CANVAS);
  if (!ctx) return canvas;
  ctx.fillStyle = "#07060a";
  ctx.fillRect(0, 0, CRT_W, CRT_H);
  const size = 262;
  const x0 = Math.round((CRT_W - size) / 2);
  const y0 = Math.round((CRT_H - size) / 2);
  if (art) ctx.drawImage(art, x0, y0, size, size);
  else {
    ctx.fillStyle = "#c4693a";
    ctx.fillRect(x0, y0, size, size);
  }
  const left = Math.round(x0 + size * PANEL.left);
  const top = Math.round(y0 + size * PANEL.top);
  const width = Math.round(size * (PANEL.right - PANEL.left));
  const height = Math.round(size * (PANEL.bottom - PANEL.top));
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(left, top, width, height);
  ctx.fillStyle = `rgb(${INK.join(" ")})`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  // the largest size (in whole pixel steps of the font) that fits the panel
  let fontSize = 25;
  let lines: string[] = [];
  for (; fontSize >= 12; fontSize--) {
    ctx.font = `${String(fontSize)}px Tiny5`;
    lines = wrap(ctx, text, width - 14);
    if (lines.length * (fontSize + 3) <= height - 8) break;
  }
  const lineH = fontSize + 3;
  let y = Math.round(top + (height - lines.length * lineH) / 2 + 2);
  for (const line of lines) {
    ctx.fillText(line, Math.round(left + width / 2), y);
    y += lineH;
  }
  // snap the lettering to solid pixels: every pixel of the panel is either ink or paper
  const panel = ctx.getImageData(left, top, width, height);
  const p = panel.data;
  for (let i = 0; i < p.length; i += 4) {
    const ink = (p[i] ?? 255) + (p[i + 1] ?? 255) + (p[i + 2] ?? 255) < 3 * 150;
    p[i] = ink ? INK[0] : 255;
    p[i + 1] = ink ? INK[1] : 255;
    p[i + 2] = ink ? INK[2] : 255;
  }
  ctx.putImageData(panel, left, top);
  return canvas;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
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

export function paintCrt(ctx: CanvasRenderingContext2D, frame: CrtFrame): void {
  const out = ctx.createImageData(CRT_W, CRT_H);
  const d = out.data;
  const src = frame.source?.data;
  const { level, scaleX, scaleY, flash } = frame.beam;
  const t = frame.time;
  const flicker = 0.96 + 0.04 * Math.sin(t * 47) * Math.sin(t * 13);
  const band = ((t * 0.35) % 1.5) * 2 - 1.5;
  for (let y = 0; y < CRT_H; y++) {
    const v = (y / (CRT_H - 1)) * 2 - 1;
    for (let x = 0; x < CRT_W; x++) {
      const u = (x / (CRT_W - 1)) * 2 - 1;
      const r2 = u * u + v * v;
      const su = u * (1 + BARREL * r2);
      const sv = v * (1 + BARREL * r2);
      const i = (y * CRT_W + x) * 4;
      d[i + 3] = 255;
      // outside the curved glass: the black of the bezel's throat
      if (Math.abs(su) > 1 || Math.abs(sv) > 1) continue;
      const vignette = 1 - 0.5 * r2 ** 1.4;
      // the dead tube: dark grey-green glass
      let r = 15 * vignette;
      let g = 18 * vignette;
      let b = 17 * vignette;
      const pu = su / scaleX;
      const pv = sv / scaleY;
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
        // scanlines (every third row), vignette, the rolling band, flicker
        let k = y % 3 === 2 ? 0.8 : 1;
        k *= vignette;
        k *= 1 + 0.07 * Math.max(0, 1 - Math.abs(v - band) * 4);
        k *= flicker * level;
        r = Math.max(r, cr * k);
        g = Math.max(g, cg * k * 1.01);
        b = Math.max(b, cb * k * 1.03);
      }
      // glare on the glass, top left, in hard steps (there even when the tube is off)
      const gx = (u + 0.52) / 0.36;
      const gy = (v + 0.62) / 0.12;
      const glare = gx * gx + gy * gy;
      if (glare < 1) {
        const add = glare < 0.35 ? 26 : 13;
        r += add;
        g += add;
        b += add;
      }
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
    }
  }
  ctx.putImageData(out, 0, 0);
}
