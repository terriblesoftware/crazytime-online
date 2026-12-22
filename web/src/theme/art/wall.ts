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

/** a service bay: pipes, looms of cable, a fan and small lights, let into the panel (110 × 128) */
export const BAY_W = 110;
export const BAY_H = 128;
export function paintBay(g: CanvasRenderingContext2D, t: number): void {
  const box = (x: number, y: number, w: number, h: number, c: string) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  const random = randomFrom(31);
  // the back wall, deep in shadow under the top edge
  box(0, 0, BAY_W, BAY_H, "#120d1e");
  for (let y = 0; y < BAY_H; y += 26) box(0, y, BAY_W, 1, "#0b0813");
  for (const x of [38, 76]) box(x, 0, 1, BAY_H, "#0b0813");
  for (let i = 0; i < 260; i++)
    box(
      Math.floor(random() * BAY_W),
      Math.floor(random() * BAY_H),
      1 + Math.floor(random() * 3),
      1,
      random() < 0.5 ? "#181228" : "#0e0a18",
    );

  /** a pipe standing up, round by its shading, with a shadow on what is behind */
  const upright = (x: number, w: number, y0: number, y1: number, [dark, base, light, shine]: Tones) => {
    g.fillStyle = "rgb(0 0 0 / 45%)";
    g.fillRect(x + 3, y0, w + 1, y1 - y0);
    box(x - 1, y0, w + 2, y1 - y0, "#07050c");
    box(x, y0, w, y1 - y0, dark);
    box(x, y0, Math.ceil(w * 0.72), y1 - y0, base);
    box(x + 1, y0, Math.ceil(w * 0.38), y1 - y0, light);
    box(x + Math.max(1, Math.floor(w * 0.22)), y0, 1, y1 - y0, shine);
  };
  const lying = (y: number, h: number, x0: number, x1: number, [dark, base, light, shine]: Tones) => {
    g.fillStyle = "rgb(0 0 0 / 45%)";
    g.fillRect(x0, y + 3, x1 - x0, h + 1);
    box(x0, y - 1, x1 - x0, h + 2, "#07050c");
    box(x0, y, x1 - x0, h, dark);
    box(x0, y, x1 - x0, Math.ceil(h * 0.72), base);
    box(x0, y + 1, x1 - x0, Math.ceil(h * 0.38), light);
    box(x0, y + Math.max(1, Math.floor(h * 0.22)), x1 - x0, 1, shine);
  };
  const flange = (x: number, y: number, w: number, h: number, [dark, base, light]: Tones) => {
    box(x - 1, y - 1, w + 2, h + 2, "#07050c");
    box(x, y, w, h, base);
    box(x, y, w, 1, light);
    box(x, y + h - 1, w, 1, dark);
    box(x + w - 2, y, 2, h, dark);
    for (let i = x + 1; i < x + w - 1; i += 4) box(i, y + Math.floor(h / 2), 1, 1, "#07050c");
  };

  // far back: thin steel lines
  upright(20, 4, 0, BAY_H, STEEL);
  upright(27, 3, 0, BAY_H, STEEL);
  lying(98, 4, 0, BAY_W, STEEL);
  flange(18, 40, 15, 4, STEEL);

  // the fan behind its guard, turning slowly
  const [cx, cy, R] = [80, 76, 20];
  const disc = (r: number, c: string) => {
    g.fillStyle = c;
    for (let y = -r; y <= r; y++) {
      const w = Math.floor(Math.sqrt(r * r - y * y));
      g.fillRect(cx - w, cy + y, w * 2 + 1, 1);
    }
  };
  box(cx - 25, cy - 25, 51, 51, "#07050c");
  box(cx - 24, cy - 24, 49, 49, "#3a3352");
  box(cx - 24, cy - 24, 49, 1, "#5f5680");
  box(cx - 24, cy - 24, 1, 49, "#5f5680");
  disc(R + 1, "#07050c");
  for (let y = -R; y <= R; y++)
    for (let x = -R; x <= R; x++) {
      const r = Math.hypot(x, y);
      if (r > R || r < 4) continue;
      const a = Math.atan2(y, x) + r * 0.035 - t * 1.1;
      const blade = ((((a / (Math.PI * 2)) * 5) % 1) + 1) % 1;
      if (blade > 0.62) continue;
      box(cx + x, cy + y, 1, 1, blade < 0.08 ? "#7e76a0" : blade < 0.34 ? "#453d63" : "#2c2643");
    }
  disc(4, "#5a5278");
  // the guard: rings and a cross of wire
  g.fillStyle = "#0a0712";
  for (const r of [8, 14, R])
    for (let i = 0; i < 160; i++) {
      const a = (i / 160) * Math.PI * 2;
      g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1);
    }
  box(cx - R, cy, R * 2 + 1, 1, "#0a0712");
  box(cx, cy - R, 1, R * 2 + 1, "#0a0712");
  for (const [x, y] of [
    [-22, -22],
    [21, -22],
    [-22, 21],
    [21, 21],
  ] as const) {
    box(cx + x, cy + y, 2, 2, "#8e87a6");
    box(cx + x + 1, cy + y + 1, 1, 1, "#07050c");
  }

  // the big copper pipe comes down, turns and leaves to the right under the fan
  upright(38, 11, 0, 104, COPPER);
  lying(106, 11, 49, BAY_W, COPPER);
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 14; j++) {
      // the bend: rings round its inner corner
      const r = Math.hypot(50 - (38 + i), j);
      if (r > 12.5) continue;
      const k = clamp(1 - Math.abs(r - 8) / 7);
      box(
        38 + i,
        104 + j,
        1,
        1,
        r > 11.5 ? "#07050c" : k > 0.85 ? COPPER[3] : k > 0.55 ? COPPER[2] : k > 0.25 ? COPPER[1] : COPPER[0],
      );
    }
  flange(35, 22, 17, 6, STEEL);
  flange(35, 88, 17, 6, STEEL);
  flange(66, 103, 6, 17, STEEL);
  // it has leaked once
  for (const [x, y, h] of [
    [40, 28, 17],
    [44, 28, 9],
    [47, 94, 9],
  ] as const) {
    g.fillStyle = "rgb(64 140 118 / 45%)";
    g.fillRect(x, y, 1, h);
    g.fillRect(x + 1, y, 1, h - 5);
  }

  // a loom of cables sagging from the top left, clamped to the wall
  const cable = (
    from: readonly [number, number],
    to: readonly [number, number],
    sag: number,
    dark: string,
    light: string,
  ) => {
    for (const [dy, c, h] of [
      [2, "rgb(0 0 0 / 40%)", 3],
      [0, "#07050c", 4],
      [1, dark, 2],
      [1, light, 1],
    ] as const)
      for (let i = 0; i <= 120; i++) {
        const k = i / 120;
        const x = from[0] + (to[0] - from[0]) * k;
        const y = from[1] + (to[1] - from[1]) * k + Math.sin(k * Math.PI) * sag;
        g.fillStyle = c;
        g.fillRect(Math.round(x), Math.round(y) + dy, 1, h);
      }
  };

  // a green box they run into
  box(57, 14, 40, 26, "#07050c");
  box(58, 15, 38, 24, GREEN[1]);
  box(58, 15, 38, 1, GREEN[3]);
  box(58, 15, 1, 24, GREEN[2]);
  box(58, 37, 38, 2, GREEN[0]);
  for (let i = 0; i < 40; i++)
    box(
      59 + Math.floor(random() * 36),
      17 + Math.floor(random() * 19),
      1 + Math.floor(random() * 2),
      1,
      random() < 0.6 ? GREEN[0] : GREEN[2],
    );
  for (let i = 0; i < 4; i++) box(63, 26 + i * 3, 14, 1, "#0d1c1e");
  // the cables come up into it from below, each through its own gland
  cable([0, 48], [64, 42], 17, "#7a2f3c", "#b85563");
  cable([0, 53], [71, 42], 21, "#2c6a6c", "#4fa3a0");
  cable([0, 58], [78, 42], 26, "#7b6432", "#b89a55");
  cable([0, 63], [85, 42], 25, "#3b3560", "#6a60a0");
  for (const x of [62, 69, 76, 83]) flange(x, 39, 5, 5, STEEL);
  flange(8, 58, 5, 21, STEEL);
  // small lights, each with its own habit
  (
    [
      ["#8fe69e", 0.9, 0],
      ["#8ce8ff", 2.3, 1],
      ["#ffb35c", 0.45, 2],
    ] as const
  ).forEach(([c, speed, i]) => {
    const on = Math.sin(t * speed * 3 + i * 2) > (i === 1 ? 0.4 : -0.3);
    box(82 + i * 4, 28, 3, 3, "#07050c");
    box(83 + i * 4, 29, 1, 1, on ? c : "#26343a");
    if (on) {
      g.fillStyle = `${c}22`;
      g.fillRect(81 + i * 4, 27, 5, 5);
    }
  });
  g.font = "8px Silkscreen";
  g.fillStyle = "#b9d0c4";
  g.fillText("13-B", 62, 23);

  // the recess is deep: its top and left edges throw a shadow over everything
  for (let i = 0; i < 9; i++) {
    g.fillStyle = `rgb(4 2 8 / ${62 - i * 7}%)`;
    g.fillRect(0, i, BAY_W, 1);
    if (i < 5) g.fillRect(i, 0, 1, BAY_H);
  }
}
