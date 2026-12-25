/** What the side panel's wall hides (classic look): the dirt on the window, and the service bay. */

function randomFrom(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** smooth noise over a unit square, 0..1 */
function noise(seed: number, cells: number): (x: number, y: number) => number {
  const random = randomFrom(seed);
  const grid = Array.from({ length: (cells + 1) ** 2 }, random);
  return (x, y) => {
    const [fx, fy] = [clamp(x) * (cells - 0.001), clamp(y) * (cells - 0.001)];
    const [ix, iy] = [Math.floor(fx), Math.floor(fy)];
    const ease = (v: number) => v * v * (3 - 2 * v);
    const [ax, ay] = [ease(fx - ix), ease(fy - iy)];
    const at = (a: number, b: number) => grid[b * (cells + 1) + a] ?? 0;
    return (
      (at(ix, iy) * (1 - ax) + at(ix + 1, iy) * ax) * (1 - ay) +
      (at(ix, iy + 1) * (1 - ax) + at(ix + 1, iy + 1) * ax) * ay
    );
  };
}

/** the dirt on an old pane: settled at its lower edge, run down in streaks, wiped once long ago */
export function paintGrime(g: CanvasRenderingContext2D, size: number): void {
  const [big, fine, streaks] = [noise(5, 5), noise(9, 22), noise(23, 34)];
  const random = randomFrom(77);
  const out = g.createImageData(size, size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const [u, v] = [(x / (size - 1)) * 2 - 1, (y / (size - 1)) * 2 - 1];
      const r = Math.hypot(u, v);
      const [nx, ny] = [x / size, y / size];
      let grime = big(nx, ny) * 0.45 + fine(nx, ny) * 0.3 + streaks(nx, ny * 0.12) * 0.3;
      grime += Math.max(0, r - 0.62) * 1.5 + Math.max(0, v) * 0.2;
      const arc = Math.abs(Math.hypot(u + 0.55, v - 0.9) - 1.12);
      grime -= Math.max(0, 1 - arc / 0.36) * 0.3;
      const dirt = clamp((grime - 0.5) * 1.1);
      const speck = random() < 0.005 ? 0.35 : 0;
      // a few flat steps, like everything else here
      const alpha = Math.round(clamp(dirt * 0.75 + speck) * 7) / 7;
      out.data.set([50, 42, 52, alpha * 255], (y * size + x) * 4);
    }
  g.putImageData(out, 0, 0);
}

type Tones = readonly [dark: string, base: string, light: string, shine: string];
const COPPER: Tones = ["#3b1d1c", "#7a4030", "#a8603f", "#dc9a68"];
const STEEL: Tones = ["#262136", "#4c4663", "#756e90", "#aaa3c2"];
const GREEN: Tones = ["#152a2c", "#27504e", "#3c7470", "#6fa89c"];

const SHADOW = "#07050c";
/**
 * a service bay (120 × 76): a fan, pipes and a loom of cables into a green box. On the copper pipe that
 * runs along the bottom there is room for some words, on both sides of a collar (ui/ServicePanel.svelte)
 */
export const BAY_W = 120;
export const BAY_H = 76;
/** the lying part of the copper pipe, and where its collar sits */
export const PIPE = { y: 50, h: 13, collar: 50 } as const;
export function paintBay(g: CanvasRenderingContext2D, t: number): void {
  const box = (x: number, y: number, w: number, h: number, c: string) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  const random = randomFrom(31);
  box(0, 0, BAY_W, BAY_H, "#120d1e");
  box(0, 28, BAY_W, 1, "#0b0813");
  for (const x of [38, 80]) box(x, 0, 1, BAY_H, "#0b0813");
  for (let i = 0; i < 150; i++)
    box(
      Math.floor(random() * BAY_W),
      Math.floor(random() * BAY_H),
      1 + Math.floor(random() * 3),
      1,
      random() < 0.5 ? "#181228" : "#0e0a18",
    );
  /** the colour across a round thing, 0 its lit side */
  const round = (k: number, [dark, base, light, shine]: Tones) =>
    k < 0.1
      ? base
      : k < 0.2
        ? light
        : k < 0.3
          ? shine
          : k < 0.5
            ? light
            : k < 0.82
              ? base
              : k < 0.95
                ? dark
                : base;
  const upright = (x: number, w: number, y0: number, y1: number, tones: Tones) => {
    box(x + 3, y0, w + 1, y1 - y0, "rgb(0 0 0 / 45%)");
    box(x - 1, y0, w + 2, y1 - y0, SHADOW);
    for (let i = 0; i < w; i++) box(x + i, y0, 1, y1 - y0, round((i + 0.5) / w, tones));
  };
  const lying = (y: number, h: number, x0: number, x1: number, tones: Tones) => {
    box(x0, y + 3, x1 - x0, h + 1, "rgb(0 0 0 / 45%)");
    box(x0, y - 1, x1 - x0, h + 2, SHADOW);
    for (let i = 0; i < h; i++) box(x0, y + i, x1 - x0, 1, round((i + 0.5) / h, tones));
  };
  /** scratches and tarnish along a lying pipe */
  const worn = (x0: number, x1: number, y: number, h: number) => {
    for (let i = 0; i < (x1 - x0) / 3; i++)
      box(
        x0 + Math.floor(random() * (x1 - x0 - 5)),
        y + 1 + Math.floor(random() * (h - 2)),
        2 + Math.floor(random() * 4),
        1,
        random() < 0.5 ? "rgb(40 14 14 / 22%)" : "rgb(255 200 150 / 14%)",
      );
  };
  const flange = (x: number, y: number, w: number, h: number, [dark, base, light]: Tones) => {
    box(x + 1, y + 2, w + 2, h + 1, "rgb(0 0 0 / 40%)");
    box(x - 1, y - 1, w + 2, h + 2, SHADOW);
    box(x, y, w, h, base);
    box(x, y, w, 1, light);
    box(x, y + h - 1, w, 1, dark);
    box(x + w - 1, y, 1, h, dark);
    if (w > h) for (let i = x + 1; i < x + w - 1; i += 4) box(i, y + Math.floor(h / 2), 1, 1, SHADOW);
    else for (let i = y + 1; i < y + h - 1; i += 4) box(x + Math.floor(w / 2), i, 1, 1, SHADOW);
  };
  /** a pipe of width w, coming down at x, turns to the right: its bend's box starts at (x, y) */
  const bend = (x: number, y: number, w: number, r0: number, tones: Tones) => {
    for (let i = -1; i < w + r0; i++)
      for (let j = 0; j <= w + r0; j++) {
        const r = Math.hypot(w + r0 - i - 0.5, j + 0.5);
        if (r < r0 - 1 || r > w + r0 + 1) continue;
        // the light goes over from the outside (left) of the upright to the inside (top) of the lying one
        const out = (w + r0 - r) / w;
        const a = Math.atan2(j + 0.5, w + r0 - i - 0.5) / (Math.PI / 2);
        const k = out < 0 || out > 1 ? -1 : a < 0.5 ? out : 1 - out;
        const mixed =
          out < 0 || out > 1
            ? SHADOW
            : a > 0.34 && a < 0.66
              ? Math.abs(out - 0.5) < 0.22
                ? tones[2]
                : tones[1]
              : round(k, tones);
        box(x + i, y + j, 1, 1, mixed);
      }
  };
  const fan = (cx: number, cy: number, R: number, speed: number) => {
    const disc = (r: number, c: string) => {
      g.fillStyle = c;
      for (let y = -r; y <= r; y++) {
        const w = Math.floor(Math.sqrt(r * r - y * y));
        g.fillRect(cx - w, cy + y, w * 2 + 1, 1);
      }
    };
    const b = R + 4;
    box(cx - b, cy - b + 2, b * 2 + 4, b * 2 + 2, "rgb(0 0 0 / 40%)");
    box(cx - b - 1, cy - b - 1, b * 2 + 3, b * 2 + 3, SHADOW);
    box(cx - b, cy - b, b * 2 + 1, b * 2 + 1, "#3a3352");
    box(cx - b, cy - b, b * 2 + 1, 1, "#5f5680");
    box(cx - b, cy - b, 1, b * 2 + 1, "#5f5680");
    disc(R + 1, SHADOW);
    for (let y = -R; y <= R; y++)
      for (let x = -R; x <= R; x++) {
        const r = Math.hypot(x, y);
        if (r > R || r < 4) continue;
        const a = Math.atan2(y, x) + r * 0.035 - t * speed;
        const blade = ((((a / (Math.PI * 2)) * 5) % 1) + 1) % 1;
        if (blade <= 0.62)
          box(cx + x, cy + y, 1, 1, blade < 0.08 ? "#7e76a0" : blade < 0.34 ? "#453d63" : "#2c2643");
      }
    disc(Math.max(3, Math.round(R / 5)), "#5a5278");
    g.fillStyle = "#0a0712";
    for (const r of [Math.round(R * 0.42), Math.round(R * 0.72), R])
      for (let i = 0; i < 160; i++) {
        const a = (i / 160) * Math.PI * 2;
        g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1);
      }
    box(cx - R, cy, R * 2 + 1, 1, "#0a0712");
    box(cx, cy - R, 1, R * 2 + 1, "#0a0712");
    for (const x of [-b + 2, b - 3])
      for (const y of [-b + 2, b - 3]) {
        box(cx + x, cy + y, 2, 2, "#8e87a6");
        box(cx + x + 1, cy + y + 1, 1, 1, SHADOW);
      }
  };
  type P = readonly [number, number];
  const cable = (from: P, to: P, sag: number, [dark, light]: readonly [string, string]) => {
    for (const [dy, c, h] of [
      [2, "rgb(0 0 0 / 40%)", 3],
      [0, SHADOW, 4],
      [1, dark, 2],
      [1, light, 1],
    ] as const)
      for (let i = 0; i <= 160; i++) {
        const k = i / 160;
        box(
          Math.round(from[0] + (to[0] - from[0]) * k),
          Math.round(from[1] + (to[1] - from[1]) * k + Math.sin(k * Math.PI) * sag) + dy,
          1,
          h,
          c,
        );
      }
  };
  const RED = ["#7a2f3c", "#b85563"] as const,
    TEAL = ["#2c6a6c", "#4fa3a0"] as const,
    SAND = ["#7b6432", "#b89a55"] as const,
    VIOLET = ["#3b3560", "#6a60a0"] as const;
  /** the green box: its name, lines, lights, and a gland for each cable below */
  const greenBox = (x: number, y: number, w: number, h: number, glands: readonly number[]) => {
    box(x + 2, y + 2, w + 1, h + 1, "rgb(0 0 0 / 40%)");
    box(x - 1, y - 1, w + 2, h + 2, SHADOW);
    box(x, y, w, h, GREEN[1]);
    box(x, y, w, 1, GREEN[3]);
    box(x, y, 1, h, GREEN[2]);
    box(x, y + h - 2, w, 2, GREEN[0]);
    for (let i = 0; i < 30; i++)
      box(
        x + 1 + Math.floor(random() * (w - 3)),
        y + 2 + Math.floor(random() * (h - 5)),
        1 + Math.floor(random() * 2),
        1,
        random() < 0.6 ? GREEN[0] : GREEN[2],
      );
    g.font = "8px Silkscreen";
    g.fillStyle = "#b9d0c4";
    g.fillText("13-B", x + 3, y + 8);
    for (let i = 0; y + 11 + i * 2 < y + h - 3; i++) box(x + 3, y + 11 + i * 2, w - 20, 1, "#0d1c1e");
    (
      [
        ["#8fe69e", 0.9],
        ["#8ce8ff", 2.3],
        ["#ffb35c", 0.45],
      ] as const
    ).forEach(([c, speed], i) => {
      const lx = x + w - 14 + i * 4,
        ly = y + h - 7;
      const on = Math.sin(t * speed * 3 + i * 2) > (i === 1 ? 0.4 : -0.3);
      box(lx, ly, 3, 3, SHADOW);
      box(lx + 1, ly + 1, 1, 1, on ? c : "#26343a");
      if (on) box(lx - 1, ly - 1, 5, 5, `${c}22`);
    });
    for (const gx of glands) flange(gx - 2, y + h, 4, 3, STEEL);
  };
  upright(3, 3, 0, BAY_H, STEEL);
  upright(28, 3, 0, 60, STEEL);
  flange(26, 44, 7, 3, STEEL);
  fan(95, 25, 20, 1.1);
  /** green where water has run down the copper */
  const patina = (x: number, y: number, h: number) => {
    box(x, y, 1, h, "rgb(64 140 118 / 50%)");
    box(x + 1, y, 1, h - 4, "rgb(64 140 118 / 50%)");
  };
  // the copper pipe comes down on the left, turns, and leaves under all the rest
  lying(PIPE.y, PIPE.h, 25, BAY_W, COPPER);
  upright(11, PIPE.h, 0, PIPE.y - 2, COPPER);
  bend(11, PIPE.y - 2, PIPE.h, 2, COPPER);
  worn(27, BAY_W, PIPE.y, PIPE.h);
  patina(13, 12, 17);
  patina(18, 12, 10);
  flange(8, 6, 19, 4, STEEL);
  flange(PIPE.collar, PIPE.y - 2, 4, PIPE.h + 4, STEEL);
  greenBox(33, 4, 34, 22, [38, 45, 52, 59]);
  cable([0, 24], [38, 29], 9, RED);
  cable([0, 28], [45, 29], 10, TEAL);
  cable([0, 32], [52, 29], 10, SAND);
  cable([0, 36], [59, 29], 9, VIOLET);
  lying(69, 4, 0, BAY_W, STEEL);
  flange(20, 67, 4, 8, STEEL);
  flange(92, 67, 4, 8, STEEL);
  // shadow under the opening's edge
  for (let i = 0; i < 6; i++) {
    box(0, i, BAY_W, 1, `rgb(4 2 8 / ${String(56 - i * 9)}%)`);
    if (i < 4) box(i, 0, 1, BAY_H, `rgb(4 2 8 / ${String(40 - i * 9)}%)`);
  }
}
