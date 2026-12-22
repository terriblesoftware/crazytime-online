import { Piece, assemble, type Rgb, type Ship } from "$space/ships/kit";
import {
  AMBER,
  CYAN,
  DARK,
  INK,
  PALE,
  PINK,
  RED,
  STEEL,
  around,
  lamp,
  skin,
  windows,
} from "$space/ships/paint";

/** The two motherships, rare and drawn much bigger than the rest: the ark and the slab. */

/** a long tube with two lit rings turning against each other */
export function makeArk(): Ship {
  const HULL: Rgb = [0.4, 0.41, 0.52];
  const WARM: Rgb = [1.0, 0.8, 0.5];
  const p = new Piece();
  // the bow: a heavy block, wider than the hull, with the bridge across its brow and docks in its face
  p.barrel(0.4, 0.45, 0.22, { tint: DARK, detail: "vents", along: 4, metal: 0.8 }, [0, 0, 1.9], 32);
  p.box([1.24, 0.52, 0.62], skin(HULL, CYAN, 3, 3), { at: [0, 0, 2.28] });
  p.box([1.0, 0.2, 0.5], skin([0.46, 0.47, 0.58], CYAN, 3, 1), { at: [0, 0.34, 2.2] });
  p.box([1.02, 0.07, 0.44], windows(INK, WARM, 26, 1), { at: [0, 0.37, 2.24] });
  p.box([1.26, 0.06, 0.6], windows(INK, WARM, 34, 1), { at: [0, 0.08, 2.28] });
  for (const x of [-0.36, 0, 0.36]) {
    p.box([0.26, 0.17, 0.04], { tint: INK, metal: 0.8 }, { at: [x, -0.12, 2.6] });
    p.box([0.2, 0.11, 0.02], lamp(CYAN, 0.7), { at: [x, -0.12, 2.625] });
  }
  for (const x of [-1, 1]) {
    p.box(
      [0.16, 0.34, 0.4],
      { tint: STEEL, detail: "vents", along: 6, metal: 0.8 },
      { at: [x * 0.68, -0.04, 2.2] },
    );
    p.tube(0.008, 0.014, 0.5, { tint: PALE }, { at: [x * 0.4, 0, 2.82], turn: [Math.PI / 2, 0, 0] }, 6);
  }
  p.barrel(0.445, 0.445, 0.09, windows(DARK, WARM, 44, 1), [0, 0, 1.76], 40);
  // the hull in sections, with dark necks between
  for (const [z, long] of [
    [1.42, 0.56],
    [-0.62, 0.7],
    [-1.42, 0.6],
  ] as const) {
    p.barrel(0.46, 0.46, long, skin(HULL, CYAN, 18, 3), [0, 0, z], 40);
    p.barrel(0.466, 0.466, 0.07, windows(DARK, WARM, 60, 1), [0, 0, z + long * 0.22], 40);
    p.barrel(0.466, 0.466, 0.035, windows(DARK, CYAN, 60, 1), [0, 0, z - long * 0.24], 40);
    for (const end of [-1, 1])
      p.ring(
        0.45,
        0.03,
        { tint: PALE, metal: 1 },
        { at: [0, 0, z + (end * long) / 2], turn: [Math.PI / 2, 0, 0] },
      );
  }
  p.barrel(0.3, 0.3, 3.4, { tint: INK, detail: "vents", along: 60, metal: 0.8 }, [0, 0, 0.1], 24);
  // a keel and two long tanks under it, masts on the back
  p.box([0.12, 0.2, 2.5], skin(STEEL, AMBER, 1, 14), { at: [0, -0.52, -0.35] });
  for (const x of [-1, 1]) {
    p.barrel(0.12, 0.12, 1.5, skin([0.5, 0.42, 0.42], AMBER, 6, 6), [x * 0.42, -0.42, -0.75], 20);
    p.ball(0.12, { tint: STEEL, metal: 1 }, { at: [x * 0.42, -0.42, 0] }, 16);
    p.box([0.5, 0.025, 0.5], skin(HULL, CYAN, 4, 1), {
      at: [x * 0.68, 0.05, -1.35],
      turn: [0, x * 0.35, x * 0.16],
    });
    p.beacon([x * 0.92, 0.09, -1.45], x < 0 ? RED : [0.4, 1, 0.6], x);
  }
  for (const [z, h] of [
    [-0.5, 0.36],
    [-0.75, 0.22],
    [-1.25, 0.3],
  ] as const) {
    p.tube(0.01, 0.02, h, { tint: PALE }, { at: [0, 0.46 + h / 2, z] }, 6);
    p.beacon([0, 0.47 + h, z], RED, z * 4, 0.02);
  }
  p.box([0.24, 0.16, 0.5], windows(HULL, WARM, 8, 3), { at: [0, 0.5, -0.95] });
  // the drives
  p.barrel(0.46, 0.36, 0.25, { tint: DARK, detail: "vents", along: 4, metal: 0.9 }, [0, 0, -1.85], 32);
  p.engine(0.15, [0, 0, -2.02], [0.2, 0.42, 0.62], 0.7);
  around(6, 0.27, (_, a) => {
    p.engine(0.085, [Math.sin(a) * 0.29, Math.cos(a) * 0.29, -2.0], [0.2, 0.42, 0.62], 0.4);
  });
  // two rings people live in, turning against each other
  const wheel = (z: number, r: number) => {
    const w = new Piece();
    const flat = { at: [0, 0, z], turn: [Math.PI / 2, 0, 0] } as const;
    w.band(r - 0.08, r, 0.2, skin(HULL, CYAN, 24, 2), flat);
    w.band(r - 0.002, r + 0.008, 0.07, windows(DARK, WARM, 90, 1), flat);
    around(4, 0, (_, a) => {
      w.box(
        [0.05, r - 0.4, 0.06],
        { tint: STEEL, metal: 0.9 },
        { at: [Math.sin(a) * (r / 2 + 0.16), Math.cos(a) * (r / 2 + 0.16), z], turn: [0, 0, -a] },
      );
    });
    return w.build();
  };
  const [fore, aft] = [wheel(0.72, 0.98), wheel(0.2, 0.98)];
  return assemble([p.build(), fore, aft], (t) => {
    fore.rotation.z = t * 0.16;
    aft.rotation.z = -t * 0.16;
  });
}

/** a flat block with a city on its back, a lit trench round it and a hangar in the bow */
export function makeSlab(): Ship {
  const SLAB: Rgb = [0.23, 0.22, 0.33];
  const TOP: Rgb = [0.33, 0.32, 0.45];
  const p = new Piece();
  // two slabs, their edges bevelled and their bow tapered, with a lit trench between them
  const outline = (side: number, stern: number, bow: number, nose: number): [number, number][] => [
    [-side + 0.12, -stern],
    [side - 0.12, -stern],
    [side, -stern + 0.12],
    [side, 1.3],
    [nose, bow],
    [-nose, bow],
    [-side, 1.3],
    [-side, -stern + 0.12],
  ];
  p.plate(outline(0.66, 2.0, 2.0, 0.44), 0.3, skin(SLAB, PINK, 4, 1, 0.25), { at: [0, 0.22, 0] });
  p.plate(outline(0.66, 2.0, 2.0, 0.44), 0.36, skin([0.18, 0.17, 0.28], PINK, 5, 1, 0.25), {
    at: [0, -0.22, 0],
  });
  p.plate(outline(0.7, 2.02, 2.02, 0.47), 0.16, windows(INK, [1.0, 0.82, 0.6], 11, 13), { at: [0, 0.01, 0] });
  // the bow is cut open: a hangar full of light
  p.box([0.74, 0.17, 0.03], lamp([0.55, 0.85, 1.0], 0.9), { at: [0, -0.22, 2.125] });
  for (const x of [-0.24, 0, 0.24]) p.box([0.025, 0.17, 0.04], { tint: INK }, { at: [x, -0.22, 2.13] });
  p.disc(0.62, { tint: [0.3, 0.55, 0.9], detail: "lamp" }, { at: [0, -0.2, 2.2], turn: [Math.PI / 2, 0, 0] });
  // a city of blocks along its back, lower towards the edges (always the same one)
  let s = 7;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 11; k++)
    for (let i = -2; i <= 2; i++) {
      if (random() < 0.24) continue;
      const h = (0.05 + random() * 0.26) * (1 - Math.abs(i) * 0.3);
      const w = 0.16 + random() * 0.08;
      const at = [i * 0.27 + (random() - 0.5) * 0.05, 0.37 + h / 2, -1.72 + k * 0.31] as const;
      const d = 0.18 + random() * 0.12;
      p.box(
        [w, h, d],
        random() < 0.55
          ? windows(TOP, [1.0, 0.85, 0.62], 5, 4)
          : { tint: TOP, detail: "vents", along: 5, metal: 0.7 },
        { at },
      );
      if (h > 0.2) p.beacon([at[0], at[1] + h / 2 + 0.03, at[2]], RED, k + i, 0.016);
    }
  // the bridge stands over it all, near the stern
  p.box([0.5, 0.34, 0.3], skin(TOP, PINK, 3, 2), { at: [0, 0.6, -1.7] });
  p.box([0.95, 0.12, 0.24], windows(TOP, CYAN, 20, 1), { at: [0, 0.83, -1.7] });
  p.tube(0.01, 0.022, 0.4, { tint: PALE }, { at: [0.2, 1.08, -1.72] }, 6);
  p.beacon([0.2, 1.3, -1.72], RED, 0, 0.022);
  // its flanks: long light strips, ribs and gun-dark recesses
  for (const x of [-1, 1]) {
    p.box([0.02, 0.025, 3.0], lamp(PINK, 0.9), { at: [x * 0.768, 0.24, -0.35] });
    for (let k = 0; k < 8; k++)
      p.box(
        [0.05, 0.3, 0.09],
        { tint: [0.3, 0.29, 0.42], metal: 0.8 },
        { at: [x * 0.765, -0.22, -1.7 + k * 0.42] },
      );
    p.beacon([x * 0.62, 0.38, 1.7], x < 0 ? RED : [0.4, 1, 0.6], x);
  }
  // underneath: three lit wells
  for (const z of [-1.1, 0, 1.1]) {
    p.band(0.27, 0.38, 0.05, { tint: STEEL, metal: 1 }, { at: [0, -0.41, z] });
    p.disc(
      0.27,
      { tint: [0.4, 0.14, 0.38], light: [0.7, 0.25, 0.65], detail: "nozzle" },
      { at: [0, -0.425, z], turn: [Math.PI, 0, 0] },
    );
  }
  // a wall of engines
  p.box([1.3, 0.62, 0.08], { tint: INK, metal: 0.8 }, { at: [0, 0, -2.12] });
  for (const x of [-0.48, 0, 0.48])
    for (const y of [-0.17, 0.17]) p.engine(0.14, [x, y, -2.2], [0.34, 0.2, 0.55], 0.6);
  return assemble([p.build()]);
}
