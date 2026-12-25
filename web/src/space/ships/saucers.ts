import { Piece, assemble, turn, type Rgb, type Ship } from "$space/ships/kit";
import { AMBER, CYAN, INK, RED, around, glass, lamp, skin } from "$space/ships/paint";

/**
 * The saucers: the classic disc, one curve down to a thin edge, a ring of lamps and one big light
 * underneath (the blue one is the one that abducts you), and the bell, three shells floating apart over a column of light. Both come in a
 * few paints. In units of SAUCER_RADIUS; +y is up.
 */
export interface SaucerPaint {
  readonly hull: Rgb;
  readonly belly: Rgb;
  /** its seams, edge and windows */
  readonly light: Rgb;
  /** the drive underneath */
  readonly drive: Rgb;
  /** the line of light round its edge */
  readonly edge: Rgb;
  /** some of its small lights */
  readonly accent: Rgb;
}

export const SAUCER_PAINTS = {
  classic: {
    hull: [0.27, 0.3, 0.46],
    belly: [0.15, 0.16, 0.3],
    light: CYAN,
    drive: [0.3, 0.55, 1.0],
    edge: [0.4, 0.4, 1.0],
    accent: AMBER,
  },
  gunmetal: {
    hull: [0.33, 0.34, 0.39],
    belly: [0.15, 0.15, 0.19],
    light: [1.0, 0.64, 0.28],
    drive: [0.95, 0.45, 0.16],
    edge: [0.9, 0.5, 0.22],
    accent: RED,
  },
  emerald: {
    hull: [0.17, 0.35, 0.32],
    belly: [0.08, 0.17, 0.17],
    light: [0.55, 1.0, 0.72],
    drive: [0.2, 0.75, 0.45],
    edge: [0.3, 0.8, 0.55],
    accent: AMBER,
  },
  copper: {
    hull: [0.4, 0.27, 0.24],
    belly: [0.18, 0.12, 0.145],
    light: [1.0, 0.55, 0.22],
    drive: [1.0, 0.55, 0.22],
    edge: [0.95, 0.5, 0.25],
    accent: RED,
  },
  silver: {
    hull: [0.48, 0.5, 0.6],
    belly: [0.2, 0.21, 0.29],
    light: [0.62, 0.92, 1.0],
    drive: [0.3, 0.5, 0.95],
    edge: [0.5, 0.7, 1.0],
    accent: AMBER,
  },
} as const satisfies Record<string, SaucerPaint>;

const dim = ([r, g, b]: Rgb, k: number): Rgb => [r * k, g * k, b * k];

export function makeClassic(paint: SaucerPaint = SAUCER_PAINTS.classic): Ship {
  const { hull, belly, light, drive } = paint;
  const p = new Piece();
  // one long curve from the canopy to a knife edge
  p.lathe(
    [
      [0.3, 0.2],
      [0.38, 0.17],
      [0.55, 0.125],
      [0.72, 0.09],
    ],
    skin(hull, light, 24, 1),
  );
  p.lathe(
    [
      [0.72, 0.09],
      [0.722, 0.078],
      [0.745, 0.078],
      [0.75, 0.085],
    ],
    lamp(light, 0.85),
  );
  p.lathe(
    [
      [0.75, 0.085],
      [0.88, 0.05],
      [1.0, 0.012],
    ],
    skin(hull, light, 12, 1),
  );
  // the edge: a line of light all the way round, wide enough to be one from below too
  p.lathe(
    [
      [1.0, 0.012],
      [1.012, 0],
      [0.984, -0.014],
    ],
    lamp(paint.edge, 0.45),
    {},
    96,
  );
  // underneath: plating in terraces, each a step lower, light and dark in turn
  const terrace = (from: number, to: number, y: number, tint: Rgb, hatches: boolean) => {
    p.lathe(
      [
        [from + 0.011, y + 0.016],
        [from - 0.012, y],
      ],
      { tint: INK, metal: 0 },
      {},
      72,
    );
    p.lathe(
      [
        [from - 0.012, y],
        [to, y - 0.025],
      ],
      { tint, detail: "belly", across: 16, along: hatches ? 1 : 0, metal: 0 },
      {},
      96,
    );
  };
  const pale = dim(belly, 1.45);
  terrace(0.975, 0.86, -0.03, belly, false);
  terrace(0.85, 0.72, -0.07, pale, true);
  terrace(0.71, 0.58, -0.11, belly, false);
  terrace(0.57, 0.46, -0.15, pale, true);
  terrace(0.45, 0.35, -0.178, belly, false);
  // twenty lamps let into the third one
  p.lathe(
    [
      [0.672, -0.119],
      [0.612, -0.13],
    ],
    {
      tint: dim(belly, 0.8),
      light: [0.45 + light[0] * 0.4, 0.45 + light[1] * 0.5, 1 * light[2]],
      detail: "lamps",
      across: 20,
      metal: 0,
    },
    {},
    100,
  );
  // (the halo of each: half a lamp's turn on, where the ring's own begin)
  for (let i = 0; i < 20; i++) {
    const a = ((i + 0.5) / 20) * turn;
    p.disc(
      0.075,
      { tint: dim(drive, 0.45), detail: "lamp" },
      { at: [Math.sin(a) * 0.642, -0.14, Math.cos(a) * 0.642], turn: [Math.PI, 0, 0] },
      12,
    );
  }
  // the drive: a collar round a shallow well full of light, and one big soft lens in the middle
  p.lathe(
    [
      [0.351, -0.202],
      [0.345, -0.214],
      [0.325, -0.214],
      [0.318, -0.2],
    ],
    { tint: hull, metal: 0 },
    {},
    72,
  );
  p.lathe(
    [
      [0.318, -0.2],
      [0.225, -0.14],
    ],
    { tint: INK, light: drive, detail: "well", across: 18, metal: 0 },
    {},
    72,
  );
  p.lathe(
    [
      [0.225, -0.14],
      [0.218, -0.17],
      [0.208, -0.17],
    ],
    { tint: dim(hull, 0.6), metal: 0 },
    {},
    64,
  );
  p.lathe(
    [
      [0.208, -0.17],
      [0.166, -0.19],
      [0.125, -0.203],
      [0.083, -0.211],
      [0.042, -0.216],
      [0, -0.218],
    ],
    { tint: INK, light: [drive[0] * 1.35, 0.3 + drive[1] * 0.85, drive[2]], detail: "lens", metal: 0 },
    {},
    64,
  );
  // its light spilling over the plating around it
  p.disc(0.85, { tint: dim(drive, 0.36), detail: "lamp" }, { at: [0, -0.225, 0], turn: [Math.PI, 0, 0] });
  // a dark, low canopy with a lit bridge behind it
  p.lathe(
    [
      [0.3, 0.2],
      [0.27, 0.27],
      [0.18, 0.325],
      [0, 0.345],
    ],
    { tint: [0.05, 0.055, 0.14], metal: 1 },
    {},
    32,
  );
  p.lathe(
    [
      [0.292, 0.222],
      [0.278, 0.255],
    ],
    lamp(light, 0.8),
    {},
    40,
  );
  p.lathe(
    [
      [0.34, 0.19],
      [0.33, 0.3],
      [0.2, 0.39],
      [0, 0.41],
    ],
    glass(dim(drive, 0.7)),
    {},
    32,
  );
  // small lights: a slow chase round the rim, and one on top
  around(12, 0.92, (at, _, i) => {
    p.beacon(at(0.04), i % 3 ? light : paint.accent, i * (turn / 12), 0.017);
  });
  p.beacon([0, 0.42, 0], paint.accent, 1, 0.02);
  const body = p.build();
  return assemble([body], (t) => {
    body.rotation.y = t * 0.4;
  });
}

export function makeBell(paint: SaucerPaint = SAUCER_PAINTS.copper): Ship {
  const { hull, belly, light, drive } = paint;
  // three shells, one over the other, floating apart over a column of light
  const shells: [number, number, number, number][] = [
    [0.96, -0.02, 0.13, 18],
    [0.7, 0.2, 0.14, 15],
    [0.46, 0.42, 0.14, 12],
  ];
  const core = new Piece();
  core.tube(0.16, 0.26, 0.8, lamp(light, 0.5), { at: [0, 0.26, 0] }, 24);
  const pieces = shells.map(([r, y, h, seams]) => {
    const p = new Piece();
    p.lathe(
      [
        [r * 0.42, y + h],
        [r * 0.72, y + h * 0.72],
        [r * 0.95, y + h * 0.2],
        [r, y],
      ],
      skin(hull, light, seams, 1),
    );
    p.lathe(
      [
        [r, y],
        [r * 0.985, y - 0.016],
        [r * 0.965, y - 0.016],
      ],
      lamp(light, 0.6),
    );
    p.lathe(
      [
        [r * 0.965, y - 0.016],
        [r * 0.6, y + h * 0.2],
        [r * 0.3, y + h * 0.32],
      ],
      skin(belly, light, seams, 1),
    );
    around(6, r * 0.9, (at, _, i) => {
      p.beacon(at(y + h * 0.33), i % 2 ? paint.accent : light, i * 1.05 + r * 4, 0.016);
    });
    return p.build();
  });
  const cap = new Piece();
  cap.lathe(
    [
      [0.26, 0.6],
      [0.25, 0.7],
      [0.17, 0.79],
      [0, 0.83],
    ],
    { tint: [0.1, 0.07, 0.09], metal: 1 },
    {},
    32,
  );
  cap.lathe(
    [
      [0.262, 0.62],
      [0.258, 0.67],
    ],
    lamp(light, 0.8),
    {},
    40,
  );
  cap.beacon([0, 0.85, 0], paint.accent, 1, 0.024);
  // below: the drive in three rings, brighter inwards
  const under = new Piece();
  under.lathe(
    [
      [0.86, -0.045],
      [0.6, -0.12],
      [0.44, -0.14],
    ],
    skin(belly, light, 18, 1),
  );
  under.lathe(
    [
      [0.44, -0.14],
      [0.42, -0.09],
      [0.3, -0.09],
      [0.28, -0.17],
    ],
    lamp(light, 0.22),
  );
  under.lathe(
    [
      [0.28, -0.17],
      [0.2, -0.2],
      [0.18, -0.17],
    ],
    { tint: hull, metal: 1 },
  );
  under.disc(0.19, { tint: drive, light, detail: "nozzle" }, { at: [0, -0.175, 0], turn: [Math.PI, 0, 0] });
  under.disc(0.55, { tint: dim(drive, 0.3), detail: "lamp" }, { at: [0, -0.22, 0], turn: [Math.PI, 0, 0] });
  return assemble([core.build(), cap.build(), under.build(), ...pieces], (t) => {
    pieces.forEach((g, i) => {
      g.rotation.y = t * ([0.4, -0.3, 0.55][i] ?? 0);
      g.position.y = Math.sin(t * 0.9 - i * 0.9) * 0.35;
    });
  });
}
