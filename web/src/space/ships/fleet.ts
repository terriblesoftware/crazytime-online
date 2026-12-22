import { Group } from "three";
import { Piece, assemble, turn, type Rgb, type Ship, type Vec } from "$space/ships/kit";
import {
  STEEL,
  PALE,
  DARK,
  BRASS,
  BRASS_DARK,
  IVORY,
  VIOLET,
  CYAN,
  AMBER,
  RED,
  GREEN,
  PINK,
  plated,
  windows,
  lamp,
  glass,
  around,
} from "$space/ships/paint";
import { makeArk, makeSlab } from "$space/ships/motherships";
import { SAUCER_PAINTS, makeBell, makeClassic } from "$space/ships/saucers";

/**
 * All the traffic: the saucers in their paints, thirteen ships each its own model, and two
 * motherships (picked by the user from two rounds of concepts, D103, D104). In units of
 * SAUCER_RADIUS; +y is up, +z is where a ship is heading.
 */

function lens(): Ship {
  const p = new Piece();
  p.lathe(
    [
      [0, 0.1],
      [0.3, 0.1],
      [0.55, 0.085],
      [0.85, 0.045],
      [1.05, 0.012],
    ],
    plated(PALE, 30, 3, 0.95),
  );
  p.lathe(
    [
      [1.05, -0.012],
      [0.85, -0.04],
      [0.5, -0.09],
      [0, -0.12],
    ],
    plated([0.32, 0.33, 0.45], 18, 4, 0.7),
  );
  // a thin line of light all the way round its edge
  p.band(1.0, 1.052, 0.024, lamp(CYAN, 0.9));
  // the bridge: a low blister, and long intakes cut in the top
  p.lathe(
    [
      [0.25, 0.1],
      [0.22, 0.16],
      [0.12, 0.2],
      [0, 0.21],
    ],
    { tint: [0.1, 0.16, 0.3], metal: 1 },
  );
  p.ring(0.26, 0.018, { tint: STEEL, metal: 1 }, { at: [0, 0.1, 0] });
  around(3, 0.6, (at, a) => {
    p.plate(
      [
        [-0.16, 0.2],
        [0.16, 0.2],
        [0.09, -0.2],
        [-0.09, -0.2],
      ],
      0.035,
      { tint: DARK, detail: "vents", along: 14 },
      { at: at(0.083), turn: [0.1, a, 0] },
    );
    p.box([0.025, 0.03, 0.4], lamp(CYAN, 0.6), {
      at: [Math.sin(a + turn / 6) * 0.62, 0.082, Math.cos(a + turn / 6) * 0.62],
      turn: [0.11, a + turn / 6, 0],
    });
  });
  p.ring(0.45, 0.016, lamp([0.55, 0.45, 1], 0.9), { at: [0, -0.1, 0] });
  p.disc(
    0.2,
    { tint: [0.6, 0.5, 1], light: [0.6, 0.5, 1], detail: "nozzle" },
    { at: [0, -0.125, 0], turn: [Math.PI, 0, 0] },
  );
  const b = p.build();
  return assemble([b], (t) => (b.rotation.y = t * 0.5));
}

function pocketWatch(): Ship {
  const p = new Piece();
  // a gold watch case: knurled edge, glass over a lit dial, and a dial below for those underneath
  p.lathe(
    [
      [0.78, 0.1],
      [0.86, 0.12],
      [0.94, 0.09],
      [0.98, 0.03],
      [0.98, -0.03],
      [0.94, -0.09],
      [0.86, -0.12],
      [0.72, -0.13],
    ],
    { tint: BRASS, metal: 1 },
  );
  p.band(0.97, 1.0, 0.045, { tint: [0.86, 0.7, 0.42], detail: "stripes", across: 90, metal: 1 });
  p.disc(
    0.8,
    { tint: [0.12, 0.1, 0.34], light: [0.85, 0.88, 1], detail: "dial", across: 0.5 },
    { at: [0, 0.085, 0] },
    48,
  );
  p.disc(
    0.74,
    { tint: [0.08, 0.22, 0.34], light: [0.7, 0.97, 1], detail: "dial", across: -0.5 },
    { at: [0, -0.125, 0], turn: [Math.PI, 0, 0] },
    48,
  );
  p.ring(0.8, 0.025, { tint: [0.86, 0.7, 0.42], metal: 1 }, { at: [0, 0.11, 0] });
  p.ring(0.74, 0.022, { tint: [0.86, 0.7, 0.42], metal: 1 }, { at: [0, -0.13, 0] });
  // the winding crown and its bow
  p.barrel(0.05, 0.06, 0.12, { tint: BRASS_DARK, metal: 0.8 }, [0, 0, 1.03]);
  p.barrel(0.1, 0.1, 0.1, { tint: [0.86, 0.7, 0.42], detail: "stripes", across: 14, metal: 1 }, [0, 0, 1.12]);
  p.ring(0.14, 0.025, { tint: [0.86, 0.7, 0.42], metal: 1 }, { at: [0, 0, 1.28] }, 32);
  p.lathe(
    [
      [0.79, 0.1],
      [0.68, 0.19],
      [0.42, 0.26],
      [0, 0.29],
    ],
    glass([0.45, 0.55, 1]),
    {},
    40,
  );
  around(12, 0.985, (at, a, i) => {
    if (Math.abs(Math.sin(a)) > 0.2 || Math.cos(a) < 0)
      p.beacon(at(0), i % 3 ? AMBER : CYAN, -i * 0.52, 0.03);
  });
  const b = p.build();
  return assemble([b], (t) => (b.rotation.y = t * 0.22));
}

function halo(): Ship {
  const core = new Piece();
  core.lathe(
    [
      [0, -0.28],
      [0.1, -0.27],
      [0.2, -0.16],
      [0.36, -0.06],
      [0.42, 0],
      [0.36, 0.07],
      [0.22, 0.12],
    ],
    plated([0.2, 0.19, 0.3], 12, 5, 0.8),
  );
  core.lathe(
    [
      [0.22, 0.12],
      [0.2, 0.22],
      [0.1, 0.29],
      [0, 0.31],
    ],
    { tint: [0.45, 0.2, 0.7], glow: 0.25, metal: 1 },
  );
  core.band(0.4, 0.43, 0.03, lamp(PINK, 0.9));
  core.disc(
    0.09,
    { tint: PINK, light: PINK, detail: "nozzle" },
    { at: [0, -0.285, 0], turn: [Math.PI, 0, 0] },
  );
  // the ring floats free, tied to the core by light
  const ring = new Piece();
  ring.lathe(
    [
      [0.82, -0.05],
      [0.95, -0.075],
      [1.04, 0],
      [0.95, 0.075],
      [0.82, 0.05],
      [0.79, 0],
      [0.82, -0.05],
    ],
    plated([0.26, 0.24, 0.4], 32, 5, 0.9),
    {},
    72,
  );
  ring.band(0.785, 0.8, 0.03, lamp(PINK, 1));
  around(6, 0.93, (at, a, i) => {
    ring.box([0.2, 0.19, 0.17], plated([0.42, 0.38, 0.6], 2, 2, 0.8), { at: at(0), turn: [0, a, 0] });
    ring.box([0.11, 0.2, 0.04], lamp(PINK, 0.75), { at: at(0), turn: [0, a, 0] });
    ring.beacon([Math.sin(a) * 1.06, 0, Math.cos(a) * 1.06], CYAN, i, 0.03);
  });
  const ties = new Piece();
  around(3, 0.61, (at, a) => {
    ties.plate(
      [
        [-0.19, 0.07],
        [0.19, 0.07],
        [0.19, -0.07],
        [-0.19, -0.07],
      ],
      0.004,
      { tint: [0.6, 0.2, 0.9], light: [1, 0.8, 1], detail: "lamp" },
      { at: at(0), turn: [0, a + Math.PI / 2, 0], scale: 1.4 },
    );
  });
  const [c, r, l] = [core.build(), ring.build(), ties.build()];
  return assemble([c, r, l], (t) => {
    c.rotation.y = -t * 0.5;
    r.rotation.y = t * 0.6;
    r.rotation.x = Math.sin(t * 0.8) * 0.07;
    l.rotation.y = t * 0.6;
  });
}

function lantern(): Ship {
  const p = new Piece();
  // alive, or nearly: a glass bell round a glowing heart, ribs, and long trailing arms
  p.lathe(
    [
      [0.5, -0.02],
      [0.56, 0.05],
      [0.55, 0.2],
      [0.46, 0.38],
      [0.28, 0.5],
      [0, 0.55],
    ],
    glass([0.35, 0.65, 1]),
    {},
    40,
  );
  p.lathe(
    [
      [0.3, 0.0],
      [0.26, 0.16],
      [0.14, 0.28],
      [0, 0.31],
    ],
    { tint: [0.75, 0.3, 0.9], glow: 0.55 },
    {},
    24,
  );
  p.ball(0.13, lamp([1, 0.75, 1], 0.9), { at: [0, 0.12, 0] }, 16);
  around(10, 0.0, (_at, a) => {
    const g: [number, number][] = [
      [0.545, 0.06],
      [0.54, 0.2],
      [0.455, 0.37],
      [0.28, 0.49],
      [0.06, 0.55],
    ];
    for (let i = 1; i < g.length; i++) {
      const [r0, y0] = g[i - 1] ?? [0, 0];
      const [r1, y1] = g[i] ?? [0, 0];
      const r = (r0 + r1) / 2;
      p.box([0.014, 0.014, Math.hypot(r1 - r0, y1 - y0)], lamp([0.4, 0.7, 1], 0.7), {
        at: [Math.sin(a) * r, (y0 + y1) / 2, Math.cos(a) * r],
        turn: [Math.atan2(y1 - y0, r0 - r1), a, 0],
      });
    }
  });
  p.ring(0.52, 0.03, { tint: [0.45, 0.65, 1], glow: 0.4, metal: 0.8 }, { at: [0, 0, 0] });
  around(20, 0.53, (at, _a, i) => p.beacon(at(0.01), i % 2 ? PINK : CYAN, i * 0.32, 0.026));
  around(10, 0.42, (at, a, i) => {
    const length = i % 2 ? 1.15 : 0.8;
    for (let k = 0; k < 7; k++) {
      const y = -0.08 - ((k + 0.5) / 7) * length;
      const s = 1 - k / 8;
      const sway = 0.012 + (k / 7) ** 1.4 * 0.13;
      p.tube(
        0.026 * s,
        0.02 * s,
        length / 7 + 0.02,
        { tint: i % 2 ? [0.5, 0.3, 0.85] : [0.3, 0.55, 0.95], glow: 0.35, sway },
        { at: [Math.sin(a) * 0.42 * (1 - k * 0.05), y, Math.cos(a) * 0.42 * (1 - k * 0.05)] },
        6,
      );
    }
    p.ball(
      0.028,
      { ...lamp(i % 2 ? PINK : CYAN, 1), sway: 0.142 },
      { at: [at(0)[0] * 0.68, -0.09 - length, at(0)[2] * 0.68] },
      8,
    );
  });
  const b = p.build();
  return assemble([b], (t) => {
    // it swims: the bell squeezes, then drifts
    const beat = Math.sin(t * 1.8);
    b.scale.set(1 + beat * 0.045, 1 - beat * 0.055, 1 + beat * 0.045);
    b.position.y = 6 + beat * 0.8;
    b.rotation.y = t * 0.15;
  });
}

function hourglass(): Ship {
  const frame = new Piece();
  for (const y of [-1, 1]) {
    frame.lathe(
      [
        [0, 0.76],
        [0.48, 0.76],
        [0.52, 0.8],
        [0.52, 0.86],
        [0.44, 0.9],
        [0.3, 0.92],
        [0.24, 1.0],
        [0, 1.01],
      ].map(([a, b]) => [a ?? 0, (b ?? 0) * y] as const),
      { tint: BRASS, metal: 1 },
    );
    frame.band(0.51, 0.54, 0.03, lamp([0.6, 0.45, 1], 0.9), { at: [0, y * 0.83, 0] });
    frame.disc(
      0.17,
      { tint: [0.6, 0.5, 1], light: [0.6, 0.5, 1], detail: "nozzle" },
      { at: [0, y * 1.02, 0], turn: [y > 0 ? 0 : Math.PI, 0, 0] },
    );
  }
  around(4, 0.45, (at, a) => {
    frame.tube(0.028, 0.028, 1.54, { tint: BRASS, metal: 1 }, { at: at(0) }, 10);
    for (const y of [-0.5, 0, 0.5])
      frame.ball(
        y ? 0.05 : 0.07,
        { tint: [0.86, 0.7, 0.42], metal: 1 },
        { at: at(y), scale: [1, 0.7, 1] },
        12,
      );
    frame.box(
      [0.02, 0.02, 0.32],
      { tint: BRASS_DARK, metal: 0.8 },
      { at: [Math.sin(a) * 0.29, 0, Math.cos(a) * 0.29], turn: [0, a, 0] },
    );
  });
  frame.ring(0.11, 0.035, { tint: [0.86, 0.7, 0.42], metal: 1 });
  frame.lathe(
    [
      [0.36, 0.76],
      [0.39, 0.6],
      [0.35, 0.36],
      [0.19, 0.14],
      [0.07, 0.02],
      [0.07, -0.02],
      [0.19, -0.14],
      [0.35, -0.36],
      [0.39, -0.6],
      [0.36, -0.76],
    ],
    glass([0.5, 0.55, 1]),
    {},
    32,
  );
  // the sand is light; it runs from one bulb to the other, then the whole ship turns over
  const sand: Rgb = [1, 0.62, 0.85];
  const upper = new Piece()
    .lathe(
      [
        [0, 0],
        [0.18, 0.17],
        [0.3, 0.35],
        [0, 0.35],
      ],
      lamp(sand, 0.55),
      {},
      24,
    )
    .build();
  const lower = new Piece()
    .lathe(
      [
        [0.36, 0],
        [0.345, 0.12],
        [0, 0.42],
      ],
      lamp(sand, 0.55),
      {},
      24,
    )
    .build();
  const stream = new Piece()
    .tube(0.014, 0.018, 0.7, lamp([1, 0.85, 0.95], 1), { at: [0, -0.36, 0] }, 6)
    .build();
  lower.position.y = -0.74 * 16;
  upper.position.y = 0.03 * 16;
  const ship = new Group();
  ship.add(frame.build(), upper, lower, stream);
  const PERIOD = 11;
  return assemble([ship], (t) => {
    const k = (t % PERIOD) / PERIOD;
    const run = Math.min(1, k / 0.86);
    const flip = Math.max(0, (k - 0.86) / 0.14);
    const full = Math.cbrt(Math.max(0.001, 1 - run));
    const heap = Math.cbrt(Math.max(0.001, run));
    upper.scale.set(full, full, full);
    lower.scale.set(0.35 + 0.65 * heap, heap, 0.35 + 0.65 * heap);
    stream.visible = run < 1;
    ship.rotation.set(0, t * 0.25, flip * flip * (3 - 2 * flip) * Math.PI);
  });
}

function orrery(): Ship {
  const core = new Piece();
  core.ball(0.2, lamp([1, 0.72, 0.4], 0.95), {}, 24);
  core.disc(0.62, { tint: [1, 0.5, 0.22], detail: "lamp", glow: 0.8 }, {});
  core.disc(0.62, { tint: [1, 0.5, 0.22], detail: "lamp", glow: 0.8 }, { turn: [Math.PI / 2, 0, 0] });
  const rings: Group[] = [];
  for (const [i, r] of [0.42, 0.66, 0.92].entries()) {
    const p = new Piece();
    p.band(
      r - 0.025,
      r + 0.025,
      0.09 - i * 0.012,
      { tint: i === 1 ? [0.36, 0.3, 0.6] : BRASS, detail: "panels", across: 24 + i * 12, along: 4, metal: 1 },
      {},
      72,
    );
    // graduated like an astrolabe
    around(24, r + 0.03, (at, a, k) =>
      p.box([0.012, k % 6 ? 0.03 : 0.08, 0.02], lamp(k % 6 ? [0.95, 0.75, 0.4] : CYAN, k % 6 ? 0.25 : 0.9), {
        at: at(0),
        turn: [0, a, 0],
      }),
    );
    const planet = [
      [0.5, 0.75, 1],
      [0.95, 0.55, 0.4],
      [0.6, 0.45, 0.95],
    ][i] as unknown as Rgb;
    p.ball(0.06 + i * 0.018, { tint: planet, metal: 0.6, glow: 0.12 }, { at: [r, 0, 0] }, 16);
    p.ball(0.045, { tint: [0.86, 0.7, 0.42], metal: 1 }, { at: [-r, 0, 0] }, 12);
    if (i === 2) p.ring(0.16, 0.012, { tint: IVORY, glow: 0.2 }, { at: [r, 0, 0], turn: [0.4, 0, 0.3] }, 24);
    rings.push(p.build());
  }
  return assemble([core.build(), ...rings], (t) => {
    rings.forEach((g, i) => {
      g.rotation.set(0.5 + t * ([0.5, -0.32, 0.2][i] ?? 0), t * ([0.3, 0.45, -0.24][i] ?? 0), 0.3 * i);
    });
  });
}

function clockTower(): Ship {
  const p = new Piece();
  const stone: Rgb = [0.33, 0.3, 0.46];
  // a clock tower that left its town: four lit faces, a spire, docks all round
  p.box([0.42, 1.0, 0.42], windows([0.27, 0.25, 0.39], [1, 0.8, 0.5], 6, 9), { at: [0, -0.18, 0] });
  for (const [x, z] of [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ] as const) {
    p.box([0.07, 1.1, 0.07], plated(stone, 1, 12), { at: [x * 0.21, -0.16, z * 0.21] });
    p.tube(0.002, 0.045, 0.24, { tint: BRASS, metal: 1 }, { at: [x * 0.26, 0.98, z * 0.26] }, 8);
    p.beacon([x * 0.26, 1.11, z * 0.26], CYAN, x + z, 0.014);
  }
  p.box([0.6, 0.56, 0.6], plated(stone, 4, 4, 0.3), { at: [0, 0.56, 0] });
  for (const y of [0.27, 0.85]) p.box([0.68, 0.05, 0.68], { tint: BRASS, metal: 1 }, { at: [0, y, 0] });
  around(4, 0.305, (at, a) => {
    p.disc(
      0.235,
      { tint: [0.5, 0.42, 0.24], light: [1, 0.95, 0.78], detail: "dial", across: 0.3 },
      { at: at(0.56), turn: [Math.PI / 2, a, 0] },
      36,
    );
    p.ring(
      0.245,
      0.02,
      { tint: [0.86, 0.7, 0.42], metal: 1 },
      { at: at(0.56), turn: [Math.PI / 2, a, 0] },
      36,
    );
  });
  p.lathe(
    [
      [0.42, 0.87],
      [0.2, 1.12],
      [0.1, 1.32],
      [0.02, 1.62],
      [0, 1.65],
    ],
    plated([0.32, 0.24, 0.55], 4, 8, 0.6),
    { turn: [0, Math.PI / 4, 0] },
    4,
  );
  p.beacon([0, 1.68, 0], RED, 0, 0.03);
  // the rock it stands on
  p.lathe(
    [
      [0.5, -0.66],
      [0.62, -0.74],
      [0.5, -0.9],
      [0.3, -1.08],
      [0.16, -1.35],
      [0, -1.5],
    ],
    { tint: [0.2, 0.17, 0.3], metal: 0 },
    {},
    9,
  );
  p.lathe(
    [
      [0, -0.65],
      [0.52, -0.66],
    ],
    { tint: [0.26, 0.23, 0.36] },
    {},
    9,
  );
  p.lathe(
    [
      [0.1, -1.35],
      [0.13, -1.42],
      [0, -1.62],
    ],
    lamp([0.65, 0.45, 1], 0.9),
    {},
    9,
  );
  const ring = new Piece();
  ring.band(0.88, 0.95, 0.07, windows(stone, CYAN, 60, 4), {}, 64);
  around(8, 0.92, (at, a, i) => {
    ring.box([0.11, 0.12, 0.2], plated([0.42, 0.38, 0.58], 2, 2), { at: at(0), turn: [0, a, 0] });
    ring.beacon([Math.sin(a) * 1.04, 0, Math.cos(a) * 1.04], i % 2 ? AMBER : CYAN, i, 0.024);
    if (i % 2 === 0)
      ring.box(
        [0.03, 0.03, 0.68],
        { tint: STEEL, metal: 0.8 },
        { at: [Math.sin(a) * 0.56, 0, Math.cos(a) * 0.56], turn: [0, a, 0] },
      );
  });
  const [b, r] = [p.build(), ring.build()];
  r.position.y = -0.1 * 16;
  return assemble([b, r], (t) => {
    b.rotation.y = t * 0.1;
    r.rotation.y = -t * 0.18;
  });
}

function courier(): Ship {
  const p = new Piece();
  const white: Rgb = [0.8, 0.79, 0.87];
  // a long needle of a hull, forward-swept wings, two engines out on them
  p.lathe(
    [
      [0, 1.25],
      [0.05, 1.08],
      [0.11, 0.75],
      [0.165, 0.3],
      [0.175, -0.2],
      [0.14, -0.62],
      [0.1, -0.72],
    ],
    plated(white, 8, 9, 0.7),
    { turn: [Math.PI / 2, 0, 0], scale: [1.35, 1, 0.62] },
    24,
  );
  p.ball(0.12, { tint: [0.1, 0.13, 0.32], metal: 1 }, { at: [0, 0.05, 0.4], scale: [0.95, 0.72, 2.3] }, 20);
  p.box([0.02, 0.012, 0.9], lamp(CYAN, 0.8), { at: [0, 0.112, -0.3] });
  p.plate(
    [
      [-0.12, 0.42],
      [0.12, 0.42],
      [0.8, 0.2],
      [1.12, 0.62],
      [1.16, 0.6],
      [0.98, -0.14],
      [0.12, -0.5],
      [-0.12, -0.5],
      [-0.98, -0.14],
      [-1.16, 0.6],
      [-1.12, 0.62],
      [-0.8, 0.2],
    ],
    0.055,
    plated([0.5, 0.36, 0.85], 5, 5, 0.6),
    { at: [0, -0.01, -0.2] },
  );
  for (const x of [-1, 1]) {
    p.lathe(
      [
        [0, 0.42],
        [0.05, 0.38],
        [0.09, 0.22],
        [0.095, -0.2],
        [0.075, -0.34],
      ],
      plated(white, 6, 5, 0.8),
      { at: [x * 0.6, 0, 0.06], turn: [Math.PI / 2, 0, 0] },
      16,
    );
    p.ring(0.096, 0.012, lamp(CYAN, 0.8), { at: [x * 0.6, 0, 0.18], turn: [Math.PI / 2, 0, 0] }, 24);
    p.engine(0.078, [x * 0.6, 0, -0.3], CYAN, 0.75);
    p.beacon([x * 1.14, 0, 0.42], x < 0 ? RED : GREEN, x, 0.022);
    p.box(
      [0.16, 0.05, 0.3],
      { tint: DARK, detail: "vents", along: 7 },
      { at: [x * 0.2, 0.01, 0.12], turn: [0, x * 0.12, 0] },
    );
    p.plate(
      [
        [0, 0.2],
        [0.05, 0.2],
        [0.24, -0.16],
        [0.2, -0.2],
        [0, -0.14],
      ],
      0.03,
      plated(VIOLET, 5, 5),
      { at: [x * 0.08, 0.09, -0.52], turn: [0, 0, x > 0 ? 1.05 : Math.PI - 1.05] },
    );
  }
  p.engine(0.11, [0, 0, -0.76], CYAN, 1.1);
  const b = p.build();
  return assemble([b], (t) => {
    b.rotation.z = Math.sin(t * 0.7) * 0.16;
    b.rotation.x = Math.sin(t * 0.5) * 0.04;
  });
}

function manta(): Ship {
  const skin: Rgb = [0.15, 0.17, 0.4];
  const body = new Piece();
  body.ball(0.3, plated(skin, 14, 10, 0.5), { scale: [0.85, 0.42, 2.1] }, 28);
  body.plate(
    [
      [-0.05, 0.4],
      [0.05, 0.4],
      [0.02, -1.1],
      [-0.02, -1.1],
    ],
    0.05,
    { tint: skin, metal: 0.6 },
    { at: [0, 0, -0.5] },
  );
  body.beacon([0, 0, -1.62], PINK, 0, 0.035);
  for (const x of [-1, 1]) {
    body.ball(0.035, lamp(CYAN, 1), { at: [x * 0.2, 0.05, 0.42] }, 10);
    body.plate(
      [
        [0, 0],
        [0.09, 0.04],
        [0.1, 0.32],
        [0.05, 0.34],
      ],
      0.04,
      { tint: [0.22, 0.24, 0.55] },
      { at: [x * 0.08, -0.01, 0.4], scale: [x, 1, 1] },
    );
    for (let i = 0; i < 5; i++)
      body.box([0.1 - i * 0.008, 0.012, 0.016], lamp(PINK, 0.8), {
        at: [x * 0.14, 0.112 - i * 0.006, 0.12 - i * 0.075],
        turn: [0, x * 0.35, 0],
      });
  }
  body.exhaust(0.09, [0, 0.0, -0.6], [0.6, 0.35, 1], 0.55);
  const wing = (x: number) => {
    const p = new Piece();
    p.plate(
      [
        [0, 0.42],
        [0.3, 0.4],
        [0.62, 0.16],
        [0.98, -0.32],
        [0.94, -0.36],
        [0.62, -0.22],
        [0.34, -0.3],
        [0.16, -0.5],
        [0, -0.52],
      ],
      0.045,
      plated([0.18, 0.21, 0.48], 5, 5, 0.6),
      { scale: [x, 1, 1] },
    );
    // lights grow along the leading edge like a deep-sea fish's
    const edge = [
      [0.3, 0.42],
      [0.46, 0.31],
      [0.62, 0.17],
      [0.74, 0.02],
      [0.86, -0.15],
      [0.97, -0.31],
    ] as const;
    edge.forEach(([a, b], i) => p.beacon([x * a, 0.012, b], i % 2 ? PINK : CYAN, -i * 0.7, 0.028));
    for (let i = 0; i < 4; i++)
      p.box([0.3 - i * 0.05, 0.012, 0.014], lamp([0.45, 0.6, 1], 0.7), {
        at: [x * (0.3 + i * 0.07), 0.026, 0.14 - i * 0.12],
        turn: [0, x * 0.55, 0],
      });
    const g = p.build();
    g.position.x = x * 0.18 * 16;
    return g;
  };
  const [l, r, b] = [wing(-1), wing(1), body.build()];
  return assemble([b, l, r], (t) => {
    const beat = Math.sin(t * 1.4);
    l.rotation.z = -beat * 0.26 - 0.05;
    r.rotation.z = beat * 0.26 + 0.05;
    for (const g of [b, l, r]) g.position.y = -beat * 0.7;
  });
}

function hauler(): Ship {
  const p = new Piece();
  // the cab
  p.box([0.42, 0.3, 0.34], plated([0.76, 0.42, 0.2], 4, 3, 0.4), { at: [0, 0.03, 1.02] });
  p.plate(
    [
      [-0.2, 0],
      [0.2, 0],
      [0.15, 0.2],
      [-0.15, 0.2],
    ],
    0.2,
    plated([0.76, 0.42, 0.2], 5, 5),
    { at: [0, -0.02, 1.18] },
  );
  p.box(
    [0.36, 0.09, 0.02],
    { tint: [0.08, 0.12, 0.2], light: CYAN, detail: "windows", across: 5, along: 1, metal: 1 },
    { at: [0, 0.13, 1.2] },
  );
  p.box([0.44, 0.05, 0.35], { tint: AMBER, detail: "stripes", across: 9 }, { at: [0, -0.11, 1.02] });
  p.tube(0.008, 0.01, 0.2, { tint: PALE }, { at: [0.14, 0.27, 0.95] }, 6).beacon(
    [0.14, 0.38, 0.95],
    RED,
    0,
    0.022,
  );
  p.lathe(
    [
      [0, 0.02],
      [0.08, 0.035],
      [0.1, 0.07],
    ],
    { tint: PALE, metal: 0.6 },
    { at: [-0.12, 0.2, 0.95], turn: [0.5, 0, 0] },
    16,
  );
  for (const x of [-1, 1]) p.ball(0.032, lamp([1, 0.95, 0.8], 1), { at: [x * 0.13, -0.05, 1.385] }, 8);
  // the spine: a lattice, and the containers clamped to it, no two loads alike
  for (const [x, y] of [
    [-0.06, -0.06],
    [0.06, -0.06],
    [-0.06, 0.06],
    [0.06, 0.06],
  ] as const)
    p.box([0.026, 0.026, 1.75], { tint: STEEL, metal: 0.8 }, { at: [x, y, 0] });
  const cargo: Rgb[] = [
    [0.34, 0.27, 0.62],
    [0.2, 0.44, 0.5],
    [0.62, 0.26, 0.28],
    [0.6, 0.52, 0.3],
    [0.28, 0.36, 0.64],
  ];
  for (let i = 0; i < 5; i++) {
    const z = 0.66 - i * 0.33;
    p.box([0.17, 0.17, 0.03], { tint: DARK, metal: 0.6 }, { at: [0, 0, z + 0.165] });
    (
      [
        [-1, 0],
        [1, 0],
        [0, 1],
        [0, -1],
      ] as const
    ).forEach(([x, y], k) => {
      if ((i * 3 + k) % 7 === 5) return; // an empty berth
      const at: Vec = [x * 0.24, y * 0.24, z];
      if ((i + k) % 5 === 4) {
        p.barrel(0.115, 0.115, 0.22, { tint: PALE, detail: "vents", along: 4, metal: 0.9 }, at, 16);
        for (const e of [-1, 1])
          p.ball(
            0.115,
            { tint: PALE, metal: 0.9 },
            { at: [at[0], at[1], z + e * 0.11], scale: [1, 1, 0.35] },
            16,
          );
      } else {
        p.box(
          [0.26, 0.26, 0.28],
          { tint: cargo[(i * 2 + k) % 5] ?? STEEL, detail: "panels", across: 5, along: 1, metal: 0.25 },
          { at },
        );
        p.beacon([at[0] + x * 0.13, at[1] + y * 0.13, z + 0.12], AMBER, i + k, 0.013);
      }
    });
  }
  // the engine block
  p.box([0.46, 0.38, 0.24], plated(STEEL, 4, 3, 0.6), { at: [0, 0, -1.02] });
  for (const x of [-1, 1]) {
    p.box(
      [0.03, 0.42, 0.34],
      { tint: [0.55, 0.25, 0.18], glow: 0.12, detail: "vents", along: 9 },
      { at: [x * 0.27, 0.05, -0.95], turn: [0, 0, -x * 0.3] },
    );
    for (const y of [-1, 1]) p.engine(0.095, [x * 0.12, y * 0.1, -1.17], [1, 0.55, 0.25], 0.6);
  }
  const b = p.build();
  return assemble([b], (t) => (b.rotation.z = Math.sin(t * 0.35) * 0.05));
}

function liner(): Ship {
  const p = new Piece();
  const cream: Rgb = [0.78, 0.74, 0.8];
  p.lathe(
    [
      [0, 1.25],
      [0.08, 1.2],
      [0.15, 1.05],
      [0.17, 0.85],
      [0.17, 0.5],
    ],
    plated(cream, 10, 5, 0.6),
    { turn: [Math.PI / 2, 0, 0] },
    24,
  );
  p.barrel(0.172, 0.172, 0.12, windows([0.2, 0.2, 0.34], [1, 0.82, 0.5], 20, 2), [0, 0, 0.94], 24);
  p.barrel(0.11, 0.11, 1.5, windows([0.32, 0.3, 0.46], [1, 0.82, 0.5], 12, 16), [0, 0, 0], 16);
  for (const z of [0.36, -0.36]) p.barrel(0.17, 0.17, 0.07, { tint: BRASS, metal: 1 }, [0, 0, z], 24);
  // the engine section with its long radiators
  p.lathe(
    [
      [0.12, 0.3],
      [0.21, 0.2],
      [0.22, -0.1],
      [0.16, -0.25],
    ],
    plated(cream, 10, 4, 0.6),
    { at: [0, 0, -0.85], turn: [Math.PI / 2, 0, 0] },
    24,
  );
  for (const a of [0, 1, 2]) {
    const angle = (a / 3) * turn;
    p.box(
      [0.02, 0.46, 0.42],
      { tint: [0.5, 0.2, 0.32], glow: 0.14, detail: "vents", along: 12 },
      { at: [-Math.sin(angle) * 0.42, Math.cos(angle) * 0.42, -0.86], turn: [0, 0, angle] },
    );
    p.engine(0.075, [Math.sin(angle) * 0.1, -Math.cos(angle) * 0.1, -1.14], [0.65, 0.5, 1], 0.7);
  }
  // the ring everyone lives on, turning for gravity
  const ring = new Piece();
  ring.band(0.68, 0.84, 0.2, windows([0.36, 0.33, 0.5], [1, 0.84, 0.55], 70, 9), {}, 72);
  for (const y of [-0.1, 0.1]) ring.ring(0.84, 0.02, { tint: BRASS, metal: 1 }, { at: [0, y, 0] }, 72);
  ring.band(0.845, 0.853, 0.05, lamp([0.6, 0.5, 1], 0.9), {}, 72);
  around(4, 0.43, (at, a) => {
    ring.box([0.07, 0.07, 0.55], plated(cream, 2, 6), { at: at(0), turn: [0, a, 0] });
    ring.box([0.18, 0.24, 0.1], plated(cream, 3, 3, 0.6), {
      at: [Math.sin(a) * 0.76, 0, Math.cos(a) * 0.76],
      turn: [0, a, 0],
    });
    ring.beacon([Math.sin(a) * 0.87, 0, Math.cos(a) * 0.87], CYAN, a, 0.028);
  });
  ring.tube(0.2, 0.2, 0.2, plated(DARK, 12, 2, 0.8), {}, 24);
  const r = ring.build();
  r.rotation.x = Math.PI / 2;
  const b = p.build();
  return assemble([b, r], (t) => {
    r.rotation.y = 0;
    r.rotation.set(Math.PI / 2, t * 0.45, 0, "XYZ");
  });
}

function shard(): Ship {
  const p = new Piece();
  const obsidian: Rgb = [0.3, 0.24, 0.46];
  // cut from one black crystal, light leaking from its cracks
  p.gem(0.36, { tint: obsidian, metal: 1 }, { scale: [0.8, 0.62, 2.9] });
  p.gem(0.3, lamp([0.75, 0.3, 1], 0.95), { scale: [0.93, 0.7, 2.6], turn: [0, 0, 0.4] });
  for (const x of [-1, 1]) {
    p.gem(
      0.24,
      { tint: [0.38, 0.3, 0.58], metal: 1 },
      { at: [x * 0.33, 0.02, -0.32], turn: [0, x * 0.3, x * 0.4], scale: [0.55, 0.4, 2.6] },
    );
    p.gem(0.13, lamp([0.75, 0.3, 1], 0.8), {
      at: [x * 0.22, 0, -0.18],
      turn: [0, x * 0.3, 0],
      scale: [0.7, 0.4, 2.4],
    });
  }
  p.gem(
    0.2,
    { tint: [0.42, 0.32, 0.62], metal: 1 },
    { at: [0, 0.2, -0.45], turn: [0.35, 0, 0], scale: [0.4, 0.6, 2.4] },
  );
  p.exhaust(0.12, [0, 0, -0.85], [0.7, 0.3, 1], 0.6);
  // splinters keep it company
  const swarm = new Piece();
  around(9, 0.72, (at, a, i) => {
    const [x, , z] = at(0);
    swarm.gem(
      0.07 + (i % 3) * 0.03,
      { tint: [0.5, 0.4, 0.72], metal: 1 },
      { at: [x, Math.sin(i * 2.4) * 0.12, z], turn: [i, a, 0], scale: [0.7, 0.7, 2.1] },
    );
    swarm.gem(0.018, lamp(PINK, 1), { at: [x * 1.16, Math.sin(i * 2.4) * 0.16, z * 1.16] });
  });
  const [b, s] = [p.build(), swarm.build()];
  return assemble([b, s], (t) => {
    b.rotation.z = t * 0.3;
    s.rotation.set(0.35 + Math.sin(t * 0.3) * 0.15, t * 0.5, 0.2);
  });
}

function fork(): Ship {
  const p = new Piece();
  const slate: Rgb = [0.3, 0.31, 0.44];
  // two long prongs that hum, and the field they drive caught between them
  for (const x of [-1, 1]) {
    p.plate(
      [
        [-0.08, -0.5],
        [0.08, -0.5],
        [0.075, 0.9],
        [0.0, 1.2],
        [-0.06, 0.9],
      ].map(([a, b]) => [(a ?? 0) * x, b ?? 0] as const),
      0.15,
      plated(slate, 5, 4, 0.8),
      { at: [x * 0.34, 0, 0] },
    );
    p.box([0.012, 0.05, 1.2], lamp([0.45, 0.75, 1], 1), { at: [x * 0.255, 0, 0.25] });
    for (let i = 0; i < 6; i++)
      p.box([0.05, 0.19, 0.045], { tint: BRASS, metal: 1 }, { at: [x * 0.385, 0, 0.72 - i * 0.2] });
    p.beacon([x * 0.36, 0, 1.2], CYAN, x, 0.026);
    p.engine(0.085, [x * 0.34, 0, -0.55], [0.5, 0.75, 1], 0.7);
    p.plate(
      [
        [0, 0.12],
        [0.34, -0.12],
        [0.34, -0.24],
        [0, -0.2],
      ].map(([a, b]) => [(a ?? 0) * x, b ?? 0] as const),
      0.035,
      plated([0.5, 0.3, 0.75], 5, 5),
      { at: [x * 0.42, 0, -0.28] },
    );
  }
  p.box([0.7, 0.17, 0.24], plated(slate, 5, 2, 0.8), { at: [0, 0, -0.45] });
  p.ball(0.15, { tint: [0.1, 0.14, 0.34], metal: 1 }, { at: [0, 0.09, -0.42], scale: [1, 0.7, 1.3] }, 20);
  p.lathe(
    [
      [0.1, 0.3],
      [0.13, 0.1],
      [0.11, -0.2],
      [0.05, -0.36],
    ],
    plated(slate, 8, 4, 0.8),
    { at: [0, 0, -0.78], turn: [Math.PI / 2, 0, 0] },
    16,
  );
  p.beacon([0, 0, -1.16], RED, 2, 0.03);
  for (const [i, z] of [0.05, 0.42, 0.78].entries())
    p.plate(
      [
        [-0.25, 0.12],
        [0.25, 0.12],
        [0.25, -0.12],
        [-0.25, -0.12],
      ],
      0.002,
      { tint: [0.35, 0.6, 1], light: [1, 1, 1], detail: "lamp", across: i },
      { at: [0, 0, z] },
    );
  const arcs = [0.12, 0.45, 0.8].map((z, i) => {
    // (plates have no 0..1 uv: a thin box does)
    const g = new Piece()
      .box(
        [0.5, 0.004, 0.2],
        { tint: [0.35, 0.55, 1], light: [0.9, 1, 1], detail: "arc", across: i },
        { at: [0, 0, 0] },
      )
      .build();
    g.position.z = z * 16;
    return g;
  });
  const b = p.build();
  return assemble([b, ...arcs], (t) => {
    arcs.forEach((g, i) => {
      g.position.z = (0.02 + ((t * 0.35 + i / 3) % 1) * 0.95) * 16;
      g.rotation.z = Math.sin(t * 9 + i * 2) * 0.12;
    });
  });
}

export interface FleetShip {
  readonly make: () => Ship;
  /** "ahead" flies nose first; "drift" floats upright whichever way it goes */
  readonly flight: "ahead" | "drift";
  /** seldom seen, and big: how much bigger than its model */
  readonly rare?: number;
}

export const FLEET: Readonly<Record<string, FleetShip>> = {
  classic: { make: () => makeClassic(), flight: "drift" },
  classicGunmetal: { make: () => makeClassic(SAUCER_PAINTS.gunmetal), flight: "drift" },
  classicEmerald: { make: () => makeClassic(SAUCER_PAINTS.emerald), flight: "drift" },
  bell: { make: () => makeBell(), flight: "drift" },
  bellSilver: { make: () => makeBell(SAUCER_PAINTS.silver), flight: "drift" },
  ark: { make: makeArk, flight: "ahead", rare: 1.9 },
  slab: { make: makeSlab, flight: "ahead", rare: 1.9 },
  lens: { make: lens, flight: "drift" },
  pocketWatch: { make: pocketWatch, flight: "drift" },
  halo: { make: halo, flight: "drift" },
  lantern: { make: lantern, flight: "drift" },
  hourglass: { make: hourglass, flight: "drift" },
  orrery: { make: orrery, flight: "drift" },
  clockTower: { make: clockTower, flight: "drift", rare: 1.8 },
  courier: { make: courier, flight: "ahead" },
  manta: { make: manta, flight: "ahead" },
  hauler: { make: hauler, flight: "ahead" },
  liner: { make: liner, flight: "ahead" },
  shard: { make: shard, flight: "ahead" },
  fork: { make: fork, flight: "ahead" },
};
