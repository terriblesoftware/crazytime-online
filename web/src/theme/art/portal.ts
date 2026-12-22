/**
 * The portal clock in the corner, after the user's concept sheets (melting clock + astrolabe):
 * an ornate dark-metal ring with purple gem studs around a starry purple face with a lightning
 * crack and Roman numerals, cream-gold hands with a blue jewel, a strong purple glow, and a tilted
 * orbit with a sphere circling it.
 *
 * The hands tick backwards, one step per tick, with a small bob. As the action timer runs out
 * (`urgency` 0..1) the clock goes through the concept's states:
 *   0 normal → 0.25 soften (the outline wobbles) → 0.5 melt (the lower half drips) →
 *   0.75 distort (the face twists) → 0.9 spin start → 1 full spin
 * while the hands tick faster and faster and finally spin freely. Even at the end it stays the
 * same clock: twisted, turning and still dripping, never replaced by an abstract swirl.
 * Painted per frame into a small pixel buffer; the scene scales it up with nearest filtering.
 */
export const PORTAL_W = 96;
export const PORTAL_H = 124;
/** the clock's centre in the canvas */
const CX = 48;
const CY = 46;
/** the clock face is painted once per frame into an 80×80 buffer, then warped */
const S = 80;
const SC = 39.5;
const RING_OUT = 37;
const RING_IN = 30;

export interface PortalState {
  /** minute-hand angle in degrees (negative = backwards) */
  readonly angle: number;
  /** radians the whole clock has turned in the final spin (0 while calm) */
  readonly swirl: number;
  /** 0 calm .. 1 out of time */
  readonly urgency: number;
  /** seconds, for pulses, orbit and sparkles */
  readonly time: number;
}

type RGB = readonly [number, number, number];

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hash = (x: number, y: number) => {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
};
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

// 3×5 pixel glyphs for the Roman numerals
const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  X: ["#.#", "#.#", ".#.", "#.#", "#.#"],
  I: ["#", "#", "#", "#", "#"],
  V: ["#.#", "#.#", "#.#", "#.#", ".#."],
};

/** the jagged lightning crack across the face, in face-buffer pixels */
const CRACK: readonly (readonly [number, number])[] = [
  [55, 14],
  [51, 21],
  [54, 26],
  [47, 33],
  [50, 37],
  [43, 44],
  [46, 49],
  [38, 57],
  [40, 62],
  [34, 68],
];

/** how far each output column sags when fully melted: a droop plus a few long drips */
const DRIP: readonly number[] = Array.from({ length: PORTAL_W }, (_, x) => {
  const droop = 4 + 2 * Math.sin(x * 0.4) + 1 * Math.sin(x * 1.1 + 1);
  let extra = 0;
  // rounded drips: wide bulbs that taper, not long strings
  for (const [cx, w, len] of [
    [31, 3.5, 11],
    [45, 3, 16],
    [58, 4, 10],
    [69, 2.5, 7],
  ] as const) {
    extra += Math.max(0, 1 - (Math.abs(x - cx) / w) ** 2) * len;
  }
  return droop + extra;
});

/** a pixel plotter with alpha blending into an S×S RGBA buffer */
function plotter(buf: Uint8ClampedArray) {
  return (x: number, y: number, c: RGB, a = 1) => {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi < 0 || yi < 0 || xi >= S || yi >= S) return;
    const i = (yi * S + xi) * 4;
    const keep = 1 - a;
    buf[i] = (buf[i] ?? 0) * keep + c[0] * a;
    buf[i + 1] = (buf[i + 1] ?? 0) * keep + c[1] * a;
    buf[i + 2] = (buf[i + 2] ?? 0) * keep + c[2] * a;
    buf[i + 3] = Math.max(buf[i + 3] ?? 0, 255 * Math.min(1, a * 1.2));
  };
}

/** the parts of the clock that never change (ring, face, numerals, gems), painted once */
function paintStaticClock(): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(S * S * 4);
  const put = plotter(buf);
  const light = (-3 * Math.PI) / 4; // from the top left

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = x - SC;
      const dy = y - SC;
      const r = Math.hypot(dx, dy);
      const theta = Math.atan2(dy, dx);
      if (r < RING_IN) {
        // a deep starry nebula
        const n =
          0.5 +
          0.22 * Math.sin(x * 0.21 + y * 0.13 + 0.4) +
          0.18 * Math.sin(x * 0.07 - y * 0.19 + 1.3) +
          0.1 * Math.sin(r * 0.45 - theta * 2);
        const dither = hash(x, y) * 0.12;
        const v = n + dither;
        const c: RGB =
          v < 0.45 ? [22, 12, 58] : v < 0.62 ? [38, 22, 98] : v < 0.78 ? [60, 34, 140] : [86, 52, 176];
        // a darker rim inside the ring
        const rim = smooth(RING_IN - 4, RING_IN, r);
        put(x, y, mix(c, [10, 6, 26], rim * 0.7));
        const star = hash(x + 11, y * 3);
        if (star > 0.988) put(x, y, star > 0.996 ? [255, 255, 255] : [200, 180, 255]);
      } else if (r < RING_OUT) {
        // ornate dark metal, lit from the top left, with an engraved groove and notches
        const lit = 0.55 + 0.45 * Math.cos(theta - light);
        const groove = Math.abs(r - (RING_IN + RING_OUT) / 2) < 0.7 ? 0.55 : 1;
        const edge = r < RING_IN + 1 || r > RING_OUT - 1 ? 0.6 : 1;
        const notch =
          Math.abs((((theta + Math.PI) / (Math.PI / 12)) % 1) - 0.5) < 0.12 && r > RING_IN + 2 ? 1.25 : 1;
        const k = lit * groove * edge * notch;
        // dark purple metal with a sharp specular highlight towards the light
        const spec = Math.cos(theta - light) > 0.9 && r > RING_IN + 1.5 && r < RING_OUT - 1.5 ? 1 : 0;
        put(x, y, spec ? [236, 220, 255] : [30 + 86 * k, 20 + 62 * k, 52 + 120 * k]);
      } else if (r < RING_OUT + 1.3) {
        put(x, y, [8, 4, 16]);
      }
    }
  }

  // hour marks and Roman numerals
  for (let h = 0; h < 12; h++) {
    const a = (h / 12) * Math.PI * 2 - Math.PI / 2;
    if (h % 3 !== 0) {
      put(SC + Math.cos(a) * 26.5, SC + Math.sin(a) * 26.5, [190, 170, 240]);
      continue;
    }
    const text = ["XII", "III", "VI", "IX"][h / 3] ?? "";
    const glyphs = Array.from(text, (ch) => GLYPHS[ch] ?? []);
    const width = glyphs.reduce((w, g) => w + (g[0]?.length ?? 0) + 1, -1);
    let gx = Math.round(SC + Math.cos(a) * 22 - width / 2);
    const gy = Math.round(SC + Math.sin(a) * 22 - 2.5);
    for (const glyph of glyphs) {
      glyph.forEach((row, ry) => {
        for (let rx = 0; rx < row.length; rx++) {
          if (row[rx] !== "#") continue;
          put(gx + rx + 1, gy + ry + 1, [14, 6, 30]);
          put(gx + rx, gy + ry, [236, 226, 255]);
        }
      });
      gx += (glyph[0]?.length ?? 0) + 1;
    }
  }

  // gem studs on the ring: four small ones, one big one at the lower left
  const gem = (angle: number, size: number) => {
    const gx = SC + Math.cos(angle) * ((RING_IN + RING_OUT) / 2);
    const gy = SC + Math.sin(angle) * ((RING_IN + RING_OUT) / 2);
    for (let oy = -size - 1; oy <= size + 1; oy++) {
      for (let ox = -size - 1; ox <= size + 1; ox++) {
        const d = Math.hypot(ox, oy);
        if (d > size + 1) continue;
        const c: RGB =
          d > size
            ? [20, 6, 30]
            : ox <= -size / 3 && oy <= -size / 3
              ? [250, 220, 255]
              : d > size * 0.6
                ? [120, 40, 180]
                : [196, 100, 245];
        put(gx + ox, gy + oy, c);
      }
    }
  };
  for (const a of [-Math.PI / 2, 0, Math.PI / 2, Math.PI]) gem(a, 2.2);
  gem((3 * Math.PI) / 4, 3.6);

  return buf;
}

let staticClock: Uint8ClampedArray | null = null;
const faceBuffer = new Uint8ClampedArray(S * S * 4);

/** the clock for this frame: the cached static part, then the crack, hands and jewel on top */
function paintClock(minute: number, hour: number, time: number): Uint8ClampedArray {
  staticClock ??= paintStaticClock();
  faceBuffer.set(staticClock);
  const put = plotter(faceBuffer);
  // the lightning crack: a soft glow, then a bright flickering core
  const flicker = 0.75 + 0.25 * Math.sin(time * 9) * Math.sin(time * 2.3);
  for (const [glow, colour, alpha] of [
    [1, [160, 110, 255], 0.35 * flicker],
    [0, [246, 236, 255], flicker],
  ] as const) {
    for (let k = 0; k + 1 < CRACK.length; k++) {
      const [ax, ay] = CRACK[k] ?? [0, 0];
      const [bx, by] = CRACK[k + 1] ?? [0, 0];
      const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
      for (let s = 0; s <= steps; s++) {
        const px = ax + ((bx - ax) * s) / steps;
        const py = ay + ((by - ay) * s) / steps;
        if (Math.hypot(px - SC, py - SC) > RING_IN - 1) continue;
        for (let oy = -glow; oy <= glow; oy++)
          for (let ox = -glow; ox <= glow; ox++) put(px + ox, py + oy, colour, alpha);
      }
    }
  }

  // ornate hands: a dark outline, a cream-gold body, a diamond tip
  const hand = (angle: number, length: number, width: number) => {
    const ux = Math.sin(angle);
    const uy = -Math.cos(angle);
    for (const [pad, colour] of [
      [1, [40, 24, 10]],
      [0, [243, 226, 184]],
    ] as const) {
      for (let k = -3; k <= length; k++) {
        const w = k > length - 4 ? (length - k) * 0.5 + 0.4 : width;
        for (let o = -w - pad; o <= w + pad; o += 0.5)
          put(SC + ux * k - uy * o, SC + uy * k + ux * o, colour);
      }
    }
    // a gold shade along one side
    for (let k = 1; k < length - 3; k++) put(SC + ux * k + uy * 0.8, SC + uy * k - ux * 0.8, [196, 156, 90]);
  };
  hand(((hour % 360) * Math.PI) / 180, 14, 1.2);
  hand(((minute % 360) * Math.PI) / 180, 22, 0.8);
  // the blue jewel at the centre, in a gold setting
  for (let oy = -3; oy <= 3; oy++) {
    for (let ox = -3; ox <= 3; ox++) {
      const d = Math.hypot(ox, oy);
      if (d > 3.2) continue;
      put(SC + ox, SC + oy, d > 2.2 ? [214, 176, 96] : ox < 0 && oy < 0 ? [200, 230, 255] : [70, 130, 255]);
    }
  }
  return faceBuffer;
}

/** the glow ring's pixels: where they are, how strong at full pulse, and their dither threshold */
const GLOW: readonly { x: number; y: number; a: number; h: number }[] = (() => {
  const pixels = [];
  for (let y = 0; y < PORTAL_H; y++) {
    for (let x = 0; x < PORTAL_W; x++) {
      const r = Math.hypot(x - CX, y - CY);
      if (r < RING_OUT || r > RING_OUT + 9) continue;
      pixels.push({ x, y, a: (1 - (r - RING_OUT) / 9) ** 2 * 0.55, h: hash(x, y) });
    }
  }
  return pixels;
})();

/** the orbit ellipse, traced once */
const ORBIT_TILT = -0.35;
const orbitPoint = (t: number) => {
  const ex = Math.cos(t) * 44;
  const ey = Math.sin(t) * 11;
  return {
    x: CX + ex * Math.cos(ORBIT_TILT) - ey * Math.sin(ORBIT_TILT),
    y: CY + 4 + ex * Math.sin(ORBIT_TILT) + ey * Math.cos(ORBIT_TILT),
    front: Math.sin(t) > 0,
  };
};
const ORBIT = Array.from({ length: 220 }, (_, k) => orbitPoint((k / 220) * Math.PI * 2));

/** beyond this distance from the centre no pixel can land on the clock, however much it wobbles */
const REACH = (RING_OUT + 2.5) * 1.12;

/** the output buffer, reused every frame */
let frameImage: ImageData | null = null;

export function paintPortal(ctx: CanvasRenderingContext2D, s: PortalState): void {
  const u = Math.max(0, Math.min(1, s.urgency));
  const soften = smooth(0.12, 0.4, u);
  // the melt keeps dripping right to the end
  const melt = smooth(0.35, 0.8, u);
  const distort = smooth(0.62, 0.95, u);
  const spin = smooth(0.85, 1, u);

  // ticking: one step per tick while calm; free spinning near the end
  const step = 6;
  const ticked = Math.round(s.angle / step) * step;
  const minute = spin > 0.5 ? s.angle : ticked + (s.angle - ticked) * spin;
  const sinceTick = Math.abs(s.angle - Math.floor(s.angle / step) * step) / step;
  const bob = spin < 0.5 && sinceTick < 0.12 ? 1 : 0;
  const face = paintClock(minute, minute / 12, s.time);

  frameImage ??= ctx.createImageData(PORTAL_W, PORTAL_H);
  const out = frameImage;
  const d = out.data;
  d.fill(0);
  const blend = (x: number, y: number, red: number, green: number, blue: number, a: number) => {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi < 0 || yi < 0 || xi >= PORTAL_W || yi >= PORTAL_H || a <= 0) return;
    const i = (yi * PORTAL_W + xi) * 4;
    const base = (d[i + 3] ?? 0) / 255;
    const outA = a + base * (1 - a);
    if (outA <= 0) return;
    const keep = base * (1 - a);
    d[i] = (red * a + (d[i] ?? 0) * keep) / outA;
    d[i + 1] = (green * a + (d[i + 1] ?? 0) * keep) / outA;
    d[i + 2] = (blue * a + (d[i + 2] ?? 0) * keep) / outA;
    d[i + 3] = outA * 255;
  };

  // a strong purple glow behind everything, pulsing faster as time runs out
  const pulse = 0.7 + 0.3 * Math.sin(s.time * (2 + u * 10));
  for (const g of GLOW) {
    const a = g.a * pulse;
    if (g.h < a * 1.6) blend(g.x, g.y, 150, 70, 240, a);
  }

  // the orbit (the astrolabe ring): back half behind the clock, front half over it
  const orbit = 1 - smooth(0.45, 0.75, u);
  const orb = s.time * 1.1;
  const drawOrbit = (front: boolean) => {
    if (orbit <= 0) return;
    for (const p of ORBIT) if (p.front === front) blend(p.x, p.y, 190, 150, 240, 0.75 * orbit);
    const o = orbitPoint(orb);
    if (o.front !== front) return;
    for (let oy = -4; oy <= 4; oy++) {
      for (let ox = -4; ox <= 4; ox++) {
        const r = Math.hypot(ox, oy);
        if (r > 4) continue;
        const c: RGB =
          r > 3.2 ? [40, 10, 70] : ox + oy < -3 ? [250, 225, 255] : r > 2 ? [110, 40, 190] : [170, 90, 240];
        blend(o.x + ox, o.y + oy, ...c, orbit);
      }
    }
  };
  drawOrbit(false);

  // the clock, warped: soften (wobble), melt (sag and drips), distort and spin (swirl)
  // a twist that is stronger towards the middle (it wobbles as it spins), and the whole clock
  // turning; bounded, so numerals, ring and hands stay recognisable
  const wobble = 1 + 0.35 * Math.sin(s.time * 7);
  const reach2 = REACH * REACH;
  const calm = soften === 0 && distort === 0 && spin === 0 && s.swirl === 0;
  for (let y = 0; y < PORTAL_H; y++) {
    for (let x = 0; x < PORTAL_W; x++) {
      const dx = x - CX;
      let dy = y - CY - bob;
      if (melt > 0) {
        const below = Math.max(0, Math.min(1, (dy + 8) / 34));
        dy -= melt * (DRIP[x] ?? 0) * below ** 1.4;
      }
      // too far out to land on the clock at all: skip the trigonometry
      if (dx * dx + dy * dy > reach2) continue;
      let sx: number;
      let sy: number;
      let inward = 0;
      if (calm) {
        // nothing warps: a straight copy (no trigonometry)
        sx = Math.round(SC + dx);
        sy = Math.round(SC + dy);
      } else {
        let r = Math.hypot(dx, dy);
        let theta = Math.atan2(dy, dx);
        if (soften > 0)
          r /=
            1 +
            soften * 0.07 * Math.sin(theta * 3 + s.time * 2.2) +
            soften * 0.04 * Math.sin(theta * 5 - s.time * 1.3);
        inward = Math.max(0, 1 - r / (RING_OUT + 2));
        theta +=
          distort * 1.5 * inward * inward + (spin > 0 ? spin * 0.9 * wobble * inward ** 1.4 : 0) - s.swirl;
        // samples fall on half pixels (SC is x.5): a tiny bias rounds them all the same way, as
        // the straight copy does, instead of jittering with floating-point error
        sx = Math.round(SC + Math.cos(theta) * r + 1e-6);
        sy = Math.round(SC + Math.sin(theta) * r + 1e-6);
      }
      if (sx < 0 || sy < 0 || sx >= S || sy >= S) continue;
      const i = (sy * S + sx) * 4;
      const a = face[i + 3] ?? 0;
      if (a === 0) continue;
      let red = face[i] ?? 0;
      let green = face[i + 1] ?? 0;
      let blue = face[i + 2] ?? 0;
      // spinning, the clock heats up: a purple glow seeping in from the middle
      if (spin > 0) {
        const heat = spin * 0.3 * inward;
        red += (190 - red) * heat;
        green += (120 - green) * heat;
        blue += (255 - blue) * heat;
      }
      if (a < 255) {
        blend(x, y, red, green, blue, a / 255);
        continue;
      }
      // nearly all of the clock is solid: nothing shows through
      const o = (y * PORTAL_W + x) * 4;
      d[o] = red;
      d[o + 1] = green;
      d[o + 2] = blue;
      d[o + 3] = 255;
    }
  }

  // droplets falling from the melted clock
  if (melt > 0.3) {
    for (let k = 0; k < 4; k++) {
      const col = [30, 45, 58, 70][k] ?? 45;
      const fall = (s.time * (16 + k * 5) + k * 9) % 22;
      const y0 = CY + 30 + (DRIP[col] ?? 0) * melt + fall;
      const a = melt * (1 - fall / 22);
      blend(col, y0, 180, 110, 250, a);
      blend(col, y0 + 1, 120, 50, 210, a);
    }
  }

  drawOrbit(true);
  ctx.putImageData(out, 0, 0);
}
