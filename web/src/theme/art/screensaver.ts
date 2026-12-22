import { CRT_H, CRT_W } from "$theme/art/crt";

/** its way across and down: crossings from wall to wall per second, and where it starts */
const ACROSS = { speed: 0.16, phase: 0.4 };
const DOWN = { speed: 0.11, phase: 0.1 };
type Way = typeof ACROSS;
/** crossings so far: a whole number each time it is at a wall */
const crossed = (way: Way, t: number) => t * way.speed + way.phase;

/** how often it has bounced off any of the four walls after `t` seconds: it changes colour each time */
export function bounces(t: number): number {
  return Math.floor(crossed(ACROSS, t)) + Math.floor(crossed(DOWN, t));
}

/** the picture on the idle tube: a clock melting as it bounces about, over a sparse starfield */
export function paintScreensaver(g: CanvasRenderingContext2D, t: number, words: string): void {
  g.globalAlpha = 1;
  g.fillStyle = "#06040f";
  g.fillRect(0, 0, CRT_W, CRT_H);
  for (let i = 0; i < 60; i++) {
    const z = 1 - ((i * 0.137 + t * 0.09) % 1);
    const a = i * 2.39996;
    const x = CRT_W / 2 + (Math.cos(a) * 60) / z;
    const y = CRT_H / 2 + (Math.sin(a) * 60) / z;
    g.fillStyle = z < 0.35 ? "#b9a9ff" : "#7f6fc4";
    g.fillRect(Math.round(x / 3) * 3, Math.round(y / 3) * 3, z < 0.3 ? 6 : 3, 3);
  }
  const between = (way: Way, from: number, to: number) =>
    from + (to - from) * Math.abs((crossed(way, t) % 2) - 1);
  const x = between(ACROSS, 78, CRT_W - 78);
  const y = between(DOWN, 74, CRT_H - 104);
  const tint = ["#a98be8", "#8ce8ff", "#ff9ad5", "#8fe69e"][bounces(t) % 4] ?? "#a98be8";
  const P = 3;
  const R = 48;
  // drawn in square pixels; below the middle it runs downwards like wax
  for (let j = -R; j <= R * 1.9; j += P)
    for (let i = -R; i <= R; i += P) {
      const sag =
        1 +
        (0.32 + 0.1 * Math.sin(t * 1.3)) * Math.max(0, Math.sin((i / R) * 2.2 + 0.9)) * (j > 0 ? 1 : 0) * 1.5;
      const v = j > 0 ? j / sag : j;
      const r = Math.hypot(i, v);
      if (r > R) continue;
      const a = Math.atan2(i, -v);
      const hour = Math.abs((((a / (Math.PI * 2)) * 12 + 12.5) % 1) - 0.5);
      const hand = (turn: number, len: number) => {
        const s = Math.sin(turn);
        const c = -Math.cos(turn);
        const along = i * s + v * c;
        return along > 0 && along < len && Math.abs(i * c - v * s) < 2.2;
      };
      const lit =
        r > R - 5 ||
        (r > R - 14 && r < R - 8 && hour < 0.09) ||
        hand(t * 0.8, 32) ||
        hand(t * 0.0667 + 1, 21) ||
        r < 4;
      g.fillStyle = lit ? tint : "#241a52";
      g.fillRect(Math.round(x + i), Math.round(y + j), P, P);
    }
  if (t % 1.6 < 1.1) {
    g.font = "28px VT323";
    g.textAlign = "center";
    g.fillStyle = "#cfc6e4";
    g.fillText(words, CRT_W / 2, CRT_H - 24);
  }
}
