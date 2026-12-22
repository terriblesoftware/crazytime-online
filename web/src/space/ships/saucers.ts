import { Piece, assemble, turn, type Rgb, type Ship } from "$space/ships/kit";
import { AMBER, CYAN, INK, RED, around, glass, lamp, skin } from "$space/ships/paint";

/**
 * The saucers: the classic disc, one curve down to a knife edge (the blue one is the one that
 * abducts you), and the bell, three shells floating apart over a column of light. Both come in a
 * few paints. In units of SAUCER_RADIUS; +y is up.
 */
export interface SaucerPaint {
  readonly hull: Rgb;
  readonly belly: Rgb;
  /** its seams, edge and windows */
  readonly light: Rgb;
  /** the drive underneath */
  readonly drive: Rgb;
  /** some of its small lights */
  readonly accent: Rgb;
}

export const SAUCER_PAINTS = {
  classic: {
    hull: [0.27, 0.3, 0.46],
    belly: [0.15, 0.16, 0.26],
    light: CYAN,
    drive: [0.3, 0.55, 1.0],
    accent: AMBER,
  },
  gunmetal: {
    hull: [0.33, 0.34, 0.39],
    belly: [0.15, 0.15, 0.19],
    light: [1.0, 0.64, 0.28],
    drive: [0.95, 0.45, 0.16],
    accent: RED,
  },
  emerald: {
    hull: [0.17, 0.35, 0.32],
    belly: [0.08, 0.17, 0.17],
    light: [0.55, 1.0, 0.72],
    drive: [0.2, 0.75, 0.45],
    accent: AMBER,
  },
  copper: {
    hull: [0.4, 0.27, 0.24],
    belly: [0.18, 0.12, 0.145],
    light: [1.0, 0.55, 0.22],
    drive: [1.0, 0.55, 0.22],
    accent: RED,
  },
  silver: {
    hull: [0.48, 0.5, 0.6],
    belly: [0.2, 0.21, 0.29],
    light: [0.62, 0.92, 1.0],
    drive: [0.3, 0.5, 0.95],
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
      [0.9, 0.05],
      [1.06, 0.008],
    ],
    skin(hull, light, 12, 1),
  );
  p.lathe(
    [
      [1.06, 0.008],
      [1.068, 0],
      [1.06, -0.008],
    ],
    lamp(light, 0.9),
  );
  // underneath: plating in terraces, each a step lower, with a ring of light cells let into it
  p.lathe(
    [
      [1.06, -0.008],
      [0.91, -0.04],
      [0.905, -0.056],
      [0.76, -0.08],
    ],
    { tint: belly, detail: "panels", across: 24, along: 3, metal: 0 },
    {},
    72,
  );
  p.lathe(
    [
      [0.76, -0.08],
      [0.75, -0.062],
      [0.705, -0.066],
      [0.695, -0.092],
    ],
    { tint: INK, light: drive, detail: "cells", across: 60 },
    {},
    60,
  );
  p.lathe(
    [
      [0.695, -0.092],
      [0.58, -0.118],
      [0.575, -0.136],
      [0.46, -0.154],
    ],
    skin(belly, light, 24, 3),
    {},
    72,
  );
  // the drive: a deep well with a collar, light burning at the bottom of it
  p.lathe(
    [
      [0.46, -0.154],
      [0.45, -0.18],
      [0.415, -0.188],
      [0.4, -0.17],
    ],
    { tint: hull, metal: 0 },
    {},
    60,
  );
  p.lathe(
    [
      [0.4, -0.17],
      [0.4, -0.03],
    ],
    { tint: INK, metal: 0 },
    {},
    60,
  );
  p.disc(0.4, { tint: INK, light: drive, detail: "throat" }, { at: [0, -0.035, 0], turn: [Math.PI, 0, 0] });
  // its light spilling over the plating around it
  p.disc(1.0, { tint: dim(drive, 0.34), detail: "lamp" }, { at: [0, -0.2, 0], turn: [Math.PI, 0, 0] });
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
  // small lights: a slow chase round the rim, markers under it, and one on top
  around(12, 0.965, (at, _, i) => {
    p.beacon(at(0.036), i % 3 ? light : paint.accent, i * (turn / 12), 0.017);
  });
  around(6, 0.86, (at, _, i) => {
    p.beacon(at(-0.056), i % 2 ? paint.accent : light, i * 1.9, 0.016);
  });
  p.beacon([0, 0.42, 0], paint.accent, 1, 0.02);
  // two sets of blades turning against each other in front of it, both ends out of sight: under
  // the collar, the hub's rim and the light in the middle
  const steel = { tint: [0.13, 0.15, 0.29], light, metal: 0, detail: "blade" } as const;
  const fan = new Piece();
  fan.blades(15, [0.2, 0.41], { sweep: 0.85, rise: 0.05, gap: 0.34 }, steel, { at: [0, -0.135, 0] });
  fan.lathe(
    [
      [0.225, -0.1],
      [0.222, -0.155],
      [0.205, -0.166],
      [0.188, -0.155],
      [0.186, -0.1],
    ],
    { tint: hull, metal: 0 },
  );
  const core = new Piece();
  core.blades(9, [0.06, 0.2], { sweep: -1.0, rise: 0.035, gap: 0.42 }, steel, { at: [0, -0.125, 0] });
  core.lathe(
    [
      [0.088, -0.1],
      [0.085, -0.14],
      [0.072, -0.15],
    ],
    { tint: hull, metal: 0 },
    {},
    32,
  );
  core.disc(0.076, { tint: light, light, detail: "nozzle" }, { at: [0, -0.147, 0], turn: [Math.PI, 0, 0] });
  const [body, outer, inner] = [p.build(), fan.build(), core.build()];
  return assemble([body, outer, inner], (t) => {
    body.rotation.y = t * 0.4;
    outer.rotation.y = -t * 0.9;
    inner.rotation.y = t * 1.5;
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
