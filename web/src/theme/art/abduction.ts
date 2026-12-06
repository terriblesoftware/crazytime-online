/**
 * The arrival cutscene's first-person view, as a real (tiny) 3D scene: stars scattered around you
 * at different distances, faint nebulae far away, and the flying saucer high above. The camera
 * pitches up from the horizon to the saucer (stars and clouds move with genuine perspective), then
 * flies up into the saucer's emitter: near stars stream past as streaks, the saucer swells to fill
 * the view, its light washes everything out. Drawn every frame on a small canvas, scaled up with
 * hard pixels like the rest of the game.
 */

interface Vec {
  x: number;
  y: number;
  z: number;
}

interface Star extends Vec {
  readonly size: number;
  readonly colour: string;
  /** last frame's screen position, for the streaks while flying */
  sx: number | null;
  sy: number | null;
}

interface Cloud extends Vec {
  readonly radius: number;
  readonly colour: string;
}

/** timing of the sequence, in ms (Arrival shows the door after OUT) */
export const ABDUCTION = { lookUp: 1100, beamOn: 1050, pullFrom: 1350, pullTo: 2650, OUT: 2650 } as const;

const PITCH = (72 * Math.PI) / 180;
const SAUCER_DISTANCE = 60;
const SAUCER_WIDTH = 30;

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

export interface AbductionScene {
  readonly stars: Star[];
  readonly clouds: Cloud[];
  readonly ufo: Vec;
}

export function abductionScene(seed = 7): AbductionScene {
  const random = rng(seed);
  const direction = (): Vec => {
    // uniform on the sphere
    const z = random() * 2 - 1;
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    return { x: r * Math.cos(a), y: r * Math.sin(a), z };
  };
  const palette = ["#ffffff", "#cfd8ff", "#b9a6ff", "#9fe8ff", "#ffd9f0"];
  const stars: Star[] = Array.from({ length: 1400 }, () => {
    const d = direction();
    const r = 30 + random() * 170;
    return {
      x: d.x * r,
      y: d.y * r,
      z: d.z * r,
      size: random() < 0.08 ? 2 : 1,
      colour: palette[Math.floor(random() * palette.length)] ?? "#ffffff",
      sx: null,
      sy: null,
    };
  });
  const clouds: Cloud[] = Array.from({ length: 14 }, () => {
    const d = direction();
    return {
      x: d.x * 400,
      y: d.y * 400,
      z: d.z * 400,
      radius: 90 + random() * 140,
      colour: random() < 0.6 ? "120 60 220" : "60 90 230",
    };
  });
  const ufo = { x: 0, y: Math.sin(PITCH) * SAUCER_DISTANCE, z: Math.cos(PITCH) * SAUCER_DISTANCE };
  return { stars, clouds, ufo };
}

/** draw the view `t` ms into the sequence */
export function paintAbduction(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  scene: AbductionScene,
  saucer: CanvasImageSource & { width: number; height: number },
  emitter: { x: number; y: number },
): void {
  const pitch = PITCH * smooth(clamp01(t / ABDUCTION.lookUp));
  const pull = clamp01((t - ABDUCTION.pullFrom) / (ABDUCTION.pullTo - ABDUCTION.pullFrom));
  // flying up toward the emitter, faster and faster (stops just short of it)
  const travel = pull ** 2.2 * 0.985;
  const cam = { x: scene.ufo.x * travel, y: scene.ufo.y * travel, z: scene.ufo.z * travel };
  const sin = Math.sin(pitch);
  const cos = Math.cos(pitch);
  const f = h * 0.95;
  const cx = w / 2;
  const cy = h / 2;
  /** world point → screen (null when behind the camera) */
  const project = (p: Vec): { x: number; y: number; z: number } | null => {
    const dx = p.x - cam.x;
    const dy = p.y - cam.y;
    const dz = p.z - cam.z;
    // into camera space: forward = (0, sin, cos), up = (0, cos, -sin)
    const z = dy * sin + dz * cos;
    if (z <= 0.5) return null;
    const y = dy * cos - dz * sin;
    return { x: cx + (f * dx) / z, y: cy - (f * y) / z, z };
  };

  ctx.fillStyle = "#06040d";
  ctx.fillRect(0, 0, w, h);

  // far nebulae: soft coloured glows
  for (const cloud of scene.clouds) {
    const p = project(cloud);
    if (!p) continue;
    const r = (f * cloud.radius) / p.z;
    if (p.x + r < 0 || p.x - r > w || p.y + r < 0 || p.y - r > h) continue;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    g.addColorStop(0, `rgb(${cloud.colour} / 30%)`);
    g.addColorStop(1, `rgb(${cloud.colour} / 0%)`);
    ctx.fillStyle = g;
    ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
  }

  // stars: dots, streaking while we fly
  const flying = pull > 0.05;
  for (const star of scene.stars) {
    const p = project(star);
    if (!p || p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) {
      star.sx = null;
      star.sy = null;
      continue;
    }
    const size = star.size + (p.z < 25 ? 1 : 0);
    ctx.fillStyle = star.colour;
    if (flying && star.sx !== null && star.sy !== null) {
      ctx.strokeStyle = star.colour;
      ctx.lineWidth = size;
      ctx.beginPath();
      ctx.moveTo(star.sx, star.sy);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    } else {
      ctx.fillRect(Math.round(p.x), Math.round(p.y), size, size);
    }
    star.sx = p.x;
    star.sy = p.y;
  }

  // the saucer, at its true size for where it is
  const u = project(scene.ufo);
  if (u) {
    const width = (f * SAUCER_WIDTH) / u.z;
    const height = (width * saucer.height) / saucer.width;
    const ex = u.x - width / 2 + emitter.x * width;
    const ey = u.y - height / 2 + emitter.y * height;
    // its light, pouring down at us
    const beam = clamp01((t - ABDUCTION.beamOn) / 300);
    if (beam > 0) {
      const spread = Math.max(w, h) * (0.5 + pull);
      const g = ctx.createLinearGradient(ex, ey, ex, h);
      g.addColorStop(0, `rgb(215 245 255 / ${String(0.85 * beam)})`);
      g.addColorStop(1, `rgb(110 170 255 / ${String(0.2 * beam)})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(ex - width * 0.06, ey);
      ctx.lineTo(ex + width * 0.06, ey);
      ctx.lineTo(ex + spread, h + 10);
      ctx.lineTo(ex - spread, h + 10);
      ctx.closePath();
      ctx.fill();
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(saucer, u.x - width / 2, u.y - height / 2, width, height);
    // the emitter's glow, swelling as we are pulled in
    const glow = beam * (0.3 + pull * 1.6);
    if (glow > 0) {
      const r = width * (0.12 + pull * 0.9);
      const g = ctx.createRadialGradient(ex, ey, 0, ex, ey, r);
      g.addColorStop(0, `rgb(240 252 255 / ${String(Math.min(1, glow))})`);
      g.addColorStop(1, "rgb(160 210 255 / 0%)");
      ctx.fillStyle = g;
      ctx.fillRect(ex - r, ey - r, r * 2, r * 2);
    }
  }

  // all is light at the end
  const white = clamp01((t - (ABDUCTION.pullTo - 350)) / 350);
  if (white > 0) {
    ctx.fillStyle = `rgb(242 251 255 / ${String(white)})`;
    ctx.fillRect(0, 0, w, h);
  }
}
