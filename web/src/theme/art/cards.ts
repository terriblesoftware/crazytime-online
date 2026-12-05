import type { Card } from "$protocol/generated/Card";
import { clockHands, formatTime } from "$protocol/counts";
import { CLOCK_COLOURS, PALETTE } from "$theme/palette";

/** Placeholder card art (original): face = analog clock in the type's colour + digital time. */

export const CARD_PX = 160;

function canvas(size = CARD_PX): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("2d canvas unavailable");
  return [c, ctx];
}

function clockLabel(clock: string): string {
  return clock === "TimeMachine" ? "TIME MACHINE" : clock.toUpperCase();
}

export function drawCardFace(card: Card): HTMLCanvasElement {
  const [c, ctx] = canvas();
  const s = CARD_PX;
  const colour = CLOCK_COLOURS[card.clock] ?? PALETTE.ink;
  ctx.fillStyle = PALETTE.cardFace;
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = PALETTE.cardEdge;
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, s - 4, s - 4);
  // corner times, like the physical cards
  const time = formatTime(card.time);
  ctx.fillStyle = PALETTE.ink;
  ctx.font = `30px VT323, monospace`;
  ctx.textBaseline = "top";
  ctx.fillText(time, 10, 6);
  ctx.save();
  ctx.translate(s - 10, s - 6);
  ctx.rotate(Math.PI);
  ctx.fillText(time, 0, 0);
  ctx.restore();
  // clock dial
  const cx = s / 2;
  const cy = s / 2 + 2;
  const r = s * 0.29;
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = PALETTE.ink;
  ctx.stroke();
  ctx.fillStyle = "#fbf8f0";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const len = i % 3 === 0 ? 9 : 4;
    ctx.lineWidth = i % 3 === 0 ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(a) * (r - 3), cy - Math.cos(a) * (r - 3));
    ctx.lineTo(cx + Math.sin(a) * (r - 3 - len), cy - Math.cos(a) * (r - 3 - len));
    ctx.stroke();
  }
  const { hours, minutes } = clockHands(card.time);
  const hand = (angle: number, length: number, width: number) => {
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.sin(angle) * length, cy - Math.cos(angle) * length);
    ctx.stroke();
  };
  hand((((hours % 12) + minutes / 60) / 12) * Math.PI * 2, r * 0.5, 7);
  hand((minutes / 60) * Math.PI * 2, r * 0.78, 4);
  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fill();
  // type label
  ctx.font = `14px Silkscreen, monospace`;
  ctx.fillStyle = colour;
  ctx.textBaseline = "bottom";
  ctx.fillText(clockLabel(card.clock), 10, s - 8);
  return c;
}

/** pixel emblem on a navy field with a gold frame */
export function drawCardBack(): HTMLCanvasElement {
  const px = 32;
  const [c, ctx] = canvas(px);
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(0, 0, px, px);
  ctx.fillStyle = PALETTE.cardBackDeep;
  ctx.fillRect(2, 2, px - 4, px - 4);
  ctx.fillStyle = PALETTE.cardBack;
  ctx.fillRect(3, 3, px - 6, px - 6);
  // dithered swirl
  for (let y = 3; y < px - 3; y++) {
    for (let x = 3; x < px - 3; x++) {
      const dx = x - px / 2 + 0.5;
      const dy = y - px / 2 + 0.5;
      const v = Math.sin(Math.atan2(dy, dx) * 2 + Math.hypot(dx, dy) * 0.7);
      if (v > 0.55 && (x + y) % 2 === 0) {
        ctx.fillStyle = "#2c3d94";
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  // clock emblem
  const ring = [
    "....XXXX....",
    "..XX....XX..",
    ".X........X.",
    ".X...X....X.",
    "X....X.....X",
    "X....XXX...X",
    "X..........X",
    ".X........X.",
    ".X........X.",
    "..XX....XX..",
    "....XXXX....",
  ];
  ctx.fillStyle = PALETTE.gold;
  ring.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row.charAt(x) === "X") ctx.fillRect(10 + x, 10 + y, 1, 1);
    }
  });
  return c;
}

/** the face of a card under the top one: blank, framed */
export function drawPlainFace(): HTMLCanvasElement {
  const [c, ctx] = canvas(32);
  ctx.fillStyle = PALETTE.cardEdge;
  ctx.fillRect(0, 0, 32, 32);
  ctx.fillStyle = PALETTE.cardFace;
  ctx.fillRect(1, 1, 30, 30);
  return c;
}
