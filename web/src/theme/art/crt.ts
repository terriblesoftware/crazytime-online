import { TEXTURE_CANVAS } from "$theme/art/canvas";

/**
 * The rules wall's CRT: a small pixel screen (CRT_W×CRT_H, scaled up with hard pixels) behind
 * curved glass. Each frame samples a source picture through a barrel distortion and adds
 * scanlines, a vignette, a rolling bright band, a little flicker and a glare spot on the glass.
 * With no source it shows static. `paintRuleCard` draws the effect card (the red rule card with its
 * text) as such a source.
 */
export const CRT_W = 256;
export const CRT_H = 192;

/** the blank white text panel on the rule card art, as fractions of the card (tools/crop_cards.py) */
const PANEL = { left: 0.12, top: 0.28, right: 0.88, bottom: 0.68 } as const;

/** the effect card, centred on a dark screen, with its text in the white panel */
export function paintRuleCard(art: HTMLCanvasElement | null, text: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = CRT_W;
  canvas.height = CRT_H;
  const ctx = canvas.getContext("2d", TEXTURE_CANVAS);
  if (!ctx) return canvas;
  ctx.fillStyle = "#07060a";
  ctx.fillRect(0, 0, CRT_W, CRT_H);
  const size = 172;
  const x0 = Math.round((CRT_W - size) / 2);
  const y0 = Math.round((CRT_H - size) / 2);
  if (art) ctx.drawImage(art, x0, y0, size, size);
  else {
    ctx.fillStyle = "#c4693a";
    ctx.fillRect(x0, y0, size, size);
  }
  // the text, wrapped into the panel and centred
  const px = x0 + size * PANEL.left + 5;
  const pw = size * (PANEL.right - PANEL.left) - 10;
  const top = y0 + size * PANEL.top;
  const height = size * (PANEL.bottom - PANEL.top);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(px - 5, top, pw + 10, height);
  ctx.fillStyle = "#1d1826";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  let fontSize = 15;
  let lines: string[] = [];
  for (; fontSize >= 10; fontSize--) {
    ctx.font = `${String(fontSize)}px Tiny5`;
    lines = wrap(ctx, text, pw);
    if (lines.length * (fontSize + 1) <= height - 4) break;
  }
  const lineH = fontSize + 1;
  let y = top + (height - lines.length * lineH) / 2 + 1;
  for (const line of lines) {
    ctx.fillText(line, px + pw / 2, Math.round(y));
    y += lineH;
  }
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

export interface CrtFrame {
  /** what the tube shows; null = static */
  readonly source: ImageData | null;
  /** seconds, for the flicker, the rolling band and the static */
  readonly time: number;
  /** 0..1: the picture opening out of a bright line after a card goes in (1 = fully on) */
  readonly open: number;
}

export function readSource(canvas: HTMLCanvasElement): ImageData | null {
  return canvas.getContext("2d", TEXTURE_CANVAS)?.getImageData(0, 0, CRT_W, CRT_H) ?? null;
}

const BARREL = 0.11;

export function paintCrt(ctx: CanvasRenderingContext2D, frame: CrtFrame): void {
  const out = ctx.createImageData(CRT_W, CRT_H);
  const d = out.data;
  const src = frame.source?.data;
  const t = frame.time;
  const flicker = 0.95 + 0.05 * Math.sin(t * 47) * Math.sin(t * 13);
  const band = ((t * 0.35) % 1.5) * 2 - 1.5; // a bright band rolling down the tube
  const open = Math.max(0.015, Math.min(1, frame.open));
  let seed = Math.floor(t * 30) * 7919 + 1;
  const noise = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let y = 0; y < CRT_H; y++) {
    const v = (y / (CRT_H - 1)) * 2 - 1;
    // static tears: rows of the noise slide sideways now and then
    const tear = src ? 0 : Math.sin(y * 0.7 + t * 9) > 0.96 ? 0.25 : 0;
    for (let x = 0; x < CRT_W; x++) {
      const u = (x / (CRT_W - 1)) * 2 - 1;
      const r2 = u * u + v * v;
      // curved glass: the picture bulges out towards the edges; beyond it the tube is black
      const su = u * (1 + BARREL * r2);
      const sv = (v * (1 + BARREL * r2)) / open;
      const i = (y * CRT_W + x) * 4;
      d[i + 3] = 255;
      if (Math.abs(su) > 1 || Math.abs(sv) > 1) continue;
      let r: number;
      let g: number;
      let b: number;
      if (src) {
        const sx = Math.min(CRT_W - 1, Math.max(0, Math.round(((su + 1) / 2) * (CRT_W - 1))));
        const sy = Math.min(CRT_H - 1, Math.max(0, Math.round(((sv + 1) / 2) * (CRT_H - 1))));
        const j = (sy * CRT_W + sx) * 4;
        // a slight colour fringe sideways, like a misaligned shadow mask
        const jr = (sy * CRT_W + Math.min(CRT_W - 1, sx + 1)) * 4;
        r = ((src[jr] ?? 0) + (src[j] ?? 0)) / 2;
        g = src[j + 1] ?? 0;
        b = src[j + 2] ?? 0;
      } else {
        const n = noise() * 0.85 + (tear ? noise() * tear : 0);
        r = 150 * n + 20;
        g = 155 * n + 20;
        b = 175 * n + 30;
      }
      // the bright line a picture opens from
      if (open < 1) {
        const k = 1 - open;
        r += 200 * k;
        g += 200 * k;
        b += 220 * k;
      }
      // scanlines, aperture grille columns, vignette, the rolling band, flicker
      let k = y % 2 === 0 ? 1 : 0.74;
      k *= x % 3 === 2 ? 0.88 : 1;
      k *= 1 - 0.5 * r2 ** 1.4;
      k *= 1 + 0.1 * Math.max(0, 1 - Math.abs(v - band) * 4);
      k *= flicker;
      // phosphor: whites glow a touch blue-green
      r = r * k * 0.97;
      g = g * k * 1.02;
      b = b * k * 1.04;
      // glare on the glass, top left, in hard steps
      const gx = (u + 0.52) / 0.36;
      const gy = (v + 0.62) / 0.12;
      const glare = gx * gx + gy * gy;
      if (glare < 1) {
        const add = glare < 0.35 ? 34 : 18;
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
