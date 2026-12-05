/**
 * The portal clock in the corner: a sci-fi ring (LED ticks, glowing gems) around a swirling
 * vortex with glowing hands. As the action timer runs out (`urgency` 0..1) it heats up, the LEDs
 * blink red, and the lower half melts into drips, like the clocks floating outside.
 * Painted per frame into a small pixel buffer; the scene scales it up with nearest filtering.
 */
export const PORTAL_W = 64;
export const PORTAL_H = 84;
const SIZE = 64;
const C = 31.5;

export interface PortalState {
  /** minute-hand angle in degrees */
  readonly angle: number;
  /** vortex phase */
  readonly swirl: number;
  /** 0 calm .. 1 out of time */
  readonly urgency: number;
  /** seconds, for pulses and sparkles */
  readonly time: number;
}

type RGB = readonly [number, number, number];

const VORTEX: readonly RGB[] = [
  [10, 14, 52],
  [22, 40, 120],
  [40, 92, 196],
  [76, 156, 236],
  [150, 214, 255],
  [228, 246, 255],
];
const HOT: readonly RGB[] = [
  [40, 8, 20],
  [110, 20, 40],
  [190, 40, 50],
  [240, 90, 60],
  [255, 170, 110],
  [255, 236, 200],
];

const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

const hash = (x: number, y: number) => {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
};

/** how far each column sags when fully melted: a gentle droop plus a few long drips */
const DRIP: readonly number[] = Array.from({ length: SIZE }, (_, x) => {
  const droop = 5 + 2.5 * Math.sin(x * 0.45) + 1.5 * Math.sin(x * 1.3 + 1);
  const drips = [
    [17, 3, 15],
    [29, 2.5, 19],
    [44, 3.5, 12],
  ] as const;
  let extra = 0;
  for (const [cx, w, len] of drips) extra += Math.max(0, 1 - Math.abs(x - cx) / w) ** 0.7 * len;
  return droop + extra;
});

export function paintPortal(ctx: CanvasRenderingContext2D, s: PortalState): void {
  const u = Math.max(0, Math.min(1, s.urgency));
  const src = new Uint8ClampedArray(SIZE * SIZE * 4);
  const put = (x: number, y: number, c: RGB, a = 255) => {
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
    const i = (y * SIZE + x) * 4;
    src[i] = c[0];
    src[i + 1] = c[1];
    src[i + 2] = c[2];
    src[i + 3] = a;
  };
  const light = (-3 * Math.PI) / 4; // from the top left
  const blink = u > 0 && Math.floor(s.time * (2 + u * 6)) % 2 === 0;

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = x - C;
      const dy = y - C;
      const r = Math.hypot(dx, dy);
      const theta = Math.atan2(dy, dx);
      if (r < 19) {
        // the vortex, with a dark eye
        if (r < 3.2) {
          put(x, y, r < 2.2 ? [4, 2, 10] : [120, 70, 200]);
          continue;
        }
        const v = Math.sin(theta * 3 + r * 0.52 - s.swirl) * 0.5 + 0.5;
        const step = Math.min(5, Math.max(0, Math.floor(v * 3.2 + (19 - r) / 7)));
        const cool = VORTEX[step] ?? VORTEX[0];
        const hot = HOT[step] ?? HOT[0];
        let c = mix(cool as RGB, hot as RGB, u * 0.85);
        // sparkles drifting in
        if (hash(x, y + Math.floor(s.time * 3)) > 0.985) c = [255, 255, 255];
        put(x, y, c);
      } else if (r < 20.5) {
        put(x, y, [14, 10, 24]);
      } else if (r < 27) {
        // brushed metal ring, lit from the top left
        const shade = 0.62 + 0.38 * Math.cos(theta - light);
        const band = r < 21.4 || r > 26 ? 0.75 : 1;
        put(x, y, [120 * shade * band + 20, 112 * shade * band + 18, 150 * shade * band + 26]);
      } else if (r < 28.4) {
        put(x, y, [10, 8, 16]);
      }
    }
  }
  // twelve LED ticks around the ring; a chaser runs round, red and blinking when time runs out
  const chase = Math.floor(s.time * 4) % 12;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2 - Math.PI / 2;
    const x = Math.round(C + Math.cos(a) * 23.7);
    const y = Math.round(C + Math.sin(a) * 23.7);
    const lit: RGB =
      u > 0 ? (blink ? [255, 70, 60] : [90, 20, 24]) : k === chase ? [190, 250, 255] : [60, 170, 220];
    put(x, y, lit);
    put(x + 1, y, lit);
    put(x, y + 1, lit);
    put(x + 1, y + 1, lit);
  }
  // four gems on the diagonals, pulsing
  const pulse = 0.75 + 0.25 * Math.sin(s.time * 3);
  for (const a of [-3, -1, 1, 3]) {
    const angle = (a * Math.PI) / 4;
    const gx = Math.round(C + Math.cos(angle) * 23.6);
    const gy = Math.round(C + Math.sin(angle) * 23.6);
    for (let oy = -2; oy <= 2; oy++) {
      for (let ox = -2; ox <= 2; ox++) {
        const dd = Math.abs(ox) + Math.abs(oy);
        if (dd > 2) continue;
        const c: RGB =
          dd === 2
            ? [40, 10, 60]
            : ox === -1 && oy === -1
              ? [255, 220, 255]
              : [196 * pulse, 108 * pulse, 240 * pulse];
        put(gx + ox, gy + oy, c);
      }
    }
  }
  // glowing hands: a soft halo, then the bright core
  const hand = (angle: number, length: number, core: RGB, glow: RGB) => {
    for (const [radius, colour, alpha] of [
      [1, glow, 150],
      [0, core, 255],
    ] as const) {
      for (let k = 1; k <= length; k++) {
        const hx = Math.round(C + k * Math.sin(angle));
        const hy = Math.round(C - k * Math.cos(angle));
        for (let oy = -radius; oy <= radius; oy++)
          for (let ox = -radius; ox <= radius; ox++)
            if (Math.abs(ox) + Math.abs(oy) <= radius) put(hx + ox, hy + oy, colour, alpha);
      }
    }
  };
  const core: RGB = u > 0.5 ? [255, 236, 220] : [240, 252, 255];
  const glow: RGB = u > 0.5 ? [255, 90, 70] : [90, 200, 255];
  hand((s.angle * Math.PI) / 180, 16, core, glow);
  hand(((s.angle / 12) * Math.PI) / 180, 10, core, glow);
  put(Math.round(C), Math.round(C), [255, 255, 255]);

  // melt: the lower half sags into drips as the timer runs out
  const out = ctx.createImageData(PORTAL_W, PORTAL_H);
  const melt = u ** 1.3;
  for (let y = 0; y < PORTAL_H; y++) {
    for (let x = 0; x < PORTAL_W; x++) {
      const below = Math.max(0, Math.min(1, (y - 26) / 34));
      const sag = melt * (DRIP[x] ?? 0) * below ** 1.4;
      const sy = Math.round(y - sag);
      if (sy < 0 || sy >= SIZE) continue;
      const i = (sy * SIZE + x) * 4;
      const o = (y * PORTAL_W + x) * 4;
      out.data[o] = src[i] ?? 0;
      out.data[o + 1] = src[i + 1] ?? 0;
      out.data[o + 2] = src[i + 2] ?? 0;
      out.data[o + 3] = src[i + 3] ?? 0;
    }
  }
  ctx.putImageData(out, 0, 0);
}
