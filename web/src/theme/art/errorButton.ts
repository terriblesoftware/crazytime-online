import { TEXTURE_CANVAS } from "$theme/art/canvas";

/**
 * The ERROR button as pixel art (after the user's Please, Don't Touch Anything reference): a red
 * cylinder seen slightly from above, sitting in a chrome ring on a worn hazard-striped plate with
 * Phillips screws and an engraved ERROR label. Pressed, the cylinder sinks into the ring. A
 * separate glass layer is the hinged safety cover. Painted at 1 px per art pixel; the UI scales
 * it up with nearest-neighbour filtering.
 */
export const BUTTON_PX = 54;

type RGB = readonly [number, number, number];
const hex = (c: string): RGB => [
  parseInt(c.slice(1, 3), 16),
  parseInt(c.slice(3, 5), 16),
  parseInt(c.slice(5, 7), 16),
];

const OUTLINE = hex("#0c0a0e");
const YELLOW = [hex("#f4d75a"), hex("#e2b922"), hex("#a8820e")] as const; // light, base, shade
const BLACK = [hex("#45414e"), hex("#232028"), hex("#141217")] as const;
const CHROME = [hex("#ffffff"), hex("#d4d4de"), hex("#9a9aaa"), hex("#5c5c6c"), hex("#34343e")] as const;
const RED_TOP = [hex("#ff8a7c"), hex("#f04436"), hex("#d42a22"), hex("#a81a16")] as const;
const RED_SIDE = [
  hex("#5c0a0c"),
  hex("#8c1214"),
  hex("#b81c1a"),
  hex("#e0463c"),
  hex("#a01616"),
  hex("#6e0e10"),
] as const;
const HOLE = hex("#0d0809");

// 3×5 pixel glyphs for the label
const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  E: ["###", "#..", "##.", "#..", "###"],
  R: ["##.", "#.#", "##.", "#.#", "#.#"],
  O: [".#.", "#.#", "#.#", "#.#", ".#."],
};

const CX = 27;
/** a little below the middle: seen in 3D, the raised cap then looks centred above the label */
const CY = 25.5;
const RING_RX = 19;
const RING_RY = 15.5;
const HOLE_RX = 14.5;
const HOLE_RY = 11.5;
const CAP_RX = 12.5;
const CAP_RY = 9.8;

export function paintErrorButton(ctx: CanvasRenderingContext2D, pressed: boolean): void {
  const S = BUTTON_PX;
  const image = ctx.createImageData(S, S);
  const d = image.data;
  const put = (x: number, y: number, c: RGB, a = 255) => {
    if (x < 0 || y < 0 || x >= S || y >= S) return;
    const i = (y * S + x) * 4;
    const k = a / 255;
    d[i] = (d[i] ?? 0) * (1 - k) + c[0] * k;
    d[i + 1] = (d[i + 1] ?? 0) * (1 - k) + c[1] * k;
    d[i + 2] = (d[i + 2] ?? 0) * (1 - k) + c[2] * k;
    d[i + 3] = 255;
  };
  const inEllipse = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) =>
    ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1;
  const hash = (x: number, y: number) => {
    const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    return h - Math.floor(h);
  };

  // the plate: diagonal hazard stripes with a lit top/left edge, a shaded bottom/right edge,
  // stepped corners, and a little wear
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const corner =
        (x < 2 && y < 2) || (x > S - 3 && y < 2) || (x < 2 && y > S - 3) || (x > S - 3 && y > S - 3);
      if (corner && (x === 0 || y === 0 || x === S - 1 || y === S - 1)) continue;
      const edge = x === 0 || y === 0 || x === S - 1 || y === S - 1;
      if (edge) {
        put(x, y, OUTLINE);
        continue;
      }
      const stripe = Math.floor((x + y) / 6) % 2 === 0;
      const tones = stripe ? YELLOW : BLACK;
      const lit = x === 1 || y === 1;
      const shade = x === S - 2 || y === S - 2;
      let c: RGB = lit ? tones[0] : shade ? tones[2] : tones[1];
      // scuffs: a few lighter and darker pixels
      const wear = hash(x, y);
      if (!lit && !shade && wear > 0.965) c = tones[2];
      else if (!lit && !shade && wear < 0.02) c = tones[0];
      put(x, y, c);
    }
  }

  // Phillips screws in the corners
  for (const [sx, sy] of [
    [4, 4],
    [S - 8, 4],
    [4, S - 8],
    [S - 8, S - 8],
  ] as const) {
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const rim = x === 0 || y === 0 || x === 3 || y === 3;
        const cornerPx = (x === 0 || x === 3) && (y === 0 || y === 3);
        if (cornerPx) continue;
        put(sx + x, sy + y, rim ? OUTLINE : x + y < 3 ? CHROME[1] : CHROME[3]);
      }
    }
    put(sx + 1, sy + 1, CHROME[0]);
    put(sx + 2, sy + 2, CHROME[4]);
  }

  // the engraved label plate under the button
  const labelW = 25;
  const lx = Math.round(CX - labelW / 2);
  const ly = S - 11;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < labelW; x++) {
      const rim = x === 0 || y === 0 || x === labelW - 1 || y === 7;
      put(lx + x, ly + y, rim ? OUTLINE : y === 1 ? hex("#3a3644") : hex("#1a1720"));
    }
  }
  let gx = lx + 3;
  for (const ch of "ERROR") {
    const glyph = GLYPHS[ch] ?? [];
    glyph.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) if (row[rx] === "#") put(gx + rx, ly + 2 + ry, hex("#ece6da"));
    });
    gx += 4;
  }

  // the chrome ring, lit from the top left, with a dark outline and a soft shadow on the plate
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      if (
        inEllipse(x - 1, y - 2, CX, CY, RING_RX + 1, RING_RY + 1) &&
        !inEllipse(x, y, CX, CY, RING_RX + 1, RING_RY + 1)
      )
        put(x, y, OUTLINE, 110);
    }
  }
  const ringPixel = (x: number, y: number): RGB | null => {
    if (!inEllipse(x, y, CX, CY, RING_RX + 1, RING_RY + 1)) return null;
    if (!inEllipse(x, y, CX, CY, RING_RX, RING_RY)) return OUTLINE;
    if (inEllipse(x, y, CX, CY, HOLE_RX, HOLE_RY)) return null;
    const angle = Math.atan2(y + 0.5 - CY, x + 0.5 - CX);
    const lit = Math.cos(angle - (-3 * Math.PI) / 4); // 1 facing the light
    const band = lit > 0.75 ? 0 : lit > 0.3 ? 1 : lit > -0.25 ? 2 : lit > -0.7 ? 3 : 4;
    return CHROME[band];
  };
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const c = ringPixel(x, y);
      if (c) put(x, y, c);
    }
  // the hole
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      if (inEllipse(x, y, CX, CY, HOLE_RX, HOLE_RY)) put(x, y, HOLE);
    }

  // the cylinder: side wall from the hole floor up to the top face
  const lift = pressed ? 2 : 7;
  const top = CY - lift;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x + 0.5 - CX) / CAP_RX;
      if (Math.abs(dx) > 1) continue;
      const ySpan = CAP_RY * Math.sqrt(Math.max(0, 1 - dx * dx));
      const from = top + 0.5;
      const to = CY + 3 + ySpan;
      if (y + 0.5 < from || y + 0.5 > to) continue;
      // vertical shading columns: dark edges, a highlight column left of centre
      const band = dx < -0.85 ? 0 : dx < -0.6 ? 1 : dx < -0.35 ? 3 : dx < 0.2 ? 2 : dx < 0.7 ? 4 : 5;
      put(x, y, RED_SIDE[band]);
    }
  }
  // the top face: an ellipse with a darker rim, a diagonal highlight streak and a specular glint
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      if (!inEllipse(x, y, CX, top, CAP_RX, CAP_RY)) continue;
      const rim = !inEllipse(x, y, CX, top, CAP_RX - 1, CAP_RY - 1);
      const u = (x + 0.5 - CX) / CAP_RX;
      const v = (y + 0.5 - top) / CAP_RY;
      const streak = Math.abs(u * 0.55 + v + 0.35) < 0.16;
      let c: RGB = rim ? RED_TOP[3] : v < -0.25 && u < 0.2 ? RED_TOP[1] : RED_TOP[2];
      if (streak && !rim) c = RED_TOP[0];
      put(x, y, c);
    }
  }
  put(CX - 6, top - 5, hex("#ffffff"));
  put(CX - 5, top - 5, hex("#ffffff"));
  put(CX - 6, top - 4, hex("#ffd8d2"));
  // the outline round the cylinder's silhouette
  const isCap = (x: number, y: number) => {
    const dx = (x + 0.5 - CX) / CAP_RX;
    if (Math.abs(dx) > 1) return false;
    const ySpan = CAP_RY * Math.sqrt(Math.max(0, 1 - dx * dx));
    return y + 0.5 >= top - ySpan && y + 0.5 <= CY + 3 + ySpan;
  };
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      if (isCap(x, y)) continue;
      if (isCap(x + 1, y) || isCap(x - 1, y) || isCap(x, y + 1) || isCap(x, y - 1)) {
        if (inEllipse(x, y, CX, CY, HOLE_RX + 0.5, HOLE_RY + 0.5) || y < CY) put(x, y, hex("#2a0606"));
      }
    }

  // the front lip of the ring covers the lower part of the cylinder: it sits inside the ring
  for (let y = Math.floor(CY); y < S; y++) {
    for (let x = 0; x < S; x++) {
      const c = ringPixel(x, y);
      if (c) put(x, y, c);
    }
  }
  ctx.putImageData(image, 0, 0);
}

/**
 * The hinged safety cover: a clear acrylic case seen from the same angle as the button. Its lid
 * (the top face) is raised by the case's height, the front pane shows as a more reflective strip
 * down to the plate, the near corner edges catch the light and the far ones show faintly through
 * the plastic. The hinge runs along the back edge of the lid.
 */
export function paintGlass(ctx: CanvasRenderingContext2D): void {
  const S = BUTTON_PX;
  ctx.clearRect(0, 0, S, S);
  const fill = (x: number, y: number, w: number, h: number, c: string) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  };
  const L = 3; // left
  const R = S - 4; // right
  const LID_TOP = 2; // back edge of the lid
  const LID_FRONT = 40; // front edge of the lid
  const BASE = S - 3; // where the front pane meets the plate

  // the case's shadow on the plate, to the lower right (light comes from the top left)
  fill(R + 1, LID_TOP + 3, 2, BASE - LID_TOP - 2, "rgba(8, 6, 12, 0.32)");
  fill(L + 3, BASE + 1, R - L - 1, 1, "rgba(8, 6, 12, 0.32)");
  // faint far (back) edges, seen through the case
  fill(L, LID_TOP, 1, 10, "rgba(210, 228, 255, 0.28)");
  fill(R, LID_TOP, 1, 10, "rgba(210, 228, 255, 0.28)");
  // the front pane: steeper to the eye, so more reflective
  fill(L, LID_FRONT, R - L + 1, BASE - LID_FRONT, "rgba(190, 215, 250, 0.24)");
  // the lid
  fill(L, LID_TOP, R - L + 1, LID_FRONT - LID_TOP, "rgba(205, 228, 255, 0.12)");
  // lid outline: bright front edge (the near corner), lighter back and sides
  fill(L, LID_TOP, R - L + 1, 1, "rgba(235, 245, 255, 0.7)");
  fill(L, LID_TOP, 1, LID_FRONT - LID_TOP, "rgba(235, 245, 255, 0.75)");
  fill(R, LID_TOP, 1, LID_FRONT - LID_TOP, "rgba(200, 220, 250, 0.55)");
  fill(L, LID_FRONT - 1, R - L + 1, 2, "rgba(255, 255, 255, 0.92)");
  // a thin inner bevel just inside the lid edges
  fill(L + 2, LID_TOP + 2, R - L - 3, 1, "rgba(255, 255, 255, 0.22)");
  fill(L + 2, LID_TOP + 2, 1, LID_FRONT - LID_TOP - 5, "rgba(255, 255, 255, 0.18)");
  // the near vertical edges of the case, down to the plate
  fill(L, LID_FRONT + 1, 1, BASE - LID_FRONT - 1, "rgba(235, 245, 255, 0.8)");
  fill(R, LID_FRONT + 1, 1, BASE - LID_FRONT - 1, "rgba(200, 220, 250, 0.6)");
  // where the pane stands on the plate: a light edge and a dark contact line
  fill(L, BASE - 1, R - L + 1, 1, "rgba(170, 190, 225, 0.7)");
  fill(L, BASE, R - L + 1, 1, "rgba(8, 6, 12, 0.55)");
  // glare: two diagonal streaks across the lid, one across the front pane
  for (let k = 0; k < 22; k++) {
    fill(7 + k, 26 - k, 1, 1, "rgba(255, 255, 255, 0.5)");
    fill(8 + k, 26 - k, 1, 1, "rgba(255, 255, 255, 0.26)");
  }
  for (let k = 0; k < 12; k++) fill(12 + k, 34 - k, 1, 1, "rgba(255, 255, 255, 0.3)");
  for (let k = 0; k < 6; k++) fill(R - 12 + k, BASE - 2 - k, 1, 1, "rgba(255, 255, 255, 0.42)");
  // the hinge along the back edge of the lid
  for (let x = 14; x < S - 14; x++) {
    fill(x, 0, 1, 1, "#0c0a0e");
    fill(x, 1, 1, 1, x % 4 === 0 ? "#5c5c6c" : "#d4d4de");
    fill(x, 2, 1, 1, "#6a6a7a");
  }
  fill(13, 0, 1, 3, "#0c0a0e");
  fill(S - 14, 0, 1, 3, "#0c0a0e");
}

/** a canvas of the button's size for the component to paint into */
export function buttonContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  canvas.width = BUTTON_PX;
  canvas.height = BUTTON_PX;
  return canvas.getContext("2d", TEXTURE_CANVAS);
}
