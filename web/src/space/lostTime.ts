import type { Group } from "three";
import { Piece, turn, type Rgb } from "$space/ships/kit";

/**
 * Lost time: a gear, a clock hand, a spring or a stopped watch that tumbles by once in a while
 * (seldom, and one at a time).
 */
export function makeLostTime(): Group[] {
  const brass: Rgb = [0.66, 0.5, 0.29];
  const steel: Rgb = [0.62, 0.6, 0.78];
  const gear = (r: number, teeth: number, tint: Rgb) => {
    const p = new Piece();
    // a rim, spokes and a hub (rather than a solid disc)
    p.band(r * 0.72, r * 1.0, r * 0.2, { tint, metal: 1 }, {}, 48);
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * turn;
      p.box(
        [r * 0.24, r * 0.2, r * 0.2],
        { tint, metal: 1 },
        { at: [Math.sin(a) * r * 1.07, 0, Math.cos(a) * r * 1.07], turn: [0, a, 0] },
      );
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * turn;
      p.box(
        [r * 0.13, r * 0.12, r * 0.65],
        { tint, metal: 1 },
        { at: [Math.sin(a) * r * 0.42, 0, Math.cos(a) * r * 0.42], turn: [0, a, 0] },
      );
    }
    p.band(r * 0.09, r * 0.22, r * 0.28, { tint, metal: 1 }, {}, 24);
    return p.build();
  };
  const watch = () => {
    const p = new Piece();
    p.lathe(
      [
        [0, -0.1],
        [0.5, -0.1],
        [0.58, 0],
        [0.52, 0.08],
      ],
      { tint: brass, metal: 1 },
    );
    p.disc(
      0.5,
      { tint: [0.13, 0.11, 0.33], light: [0.8, 0.85, 1], detail: "dial", across: 0 },
      { at: [0, 0.07, 0] },
    );
    p.barrel(0.06, 0.06, 0.12, { tint: brass, metal: 1 }, [0, 0, 0.62]);
    p.ring(0.11, 0.022, { tint: brass, metal: 1 }, { at: [0, 0, 0.78] }, 24);
    for (let i = 0; i < 9; i++)
      p.ring(
        0.05,
        0.013,
        { tint: brass, metal: 1 },
        {
          at: [Math.sin(i * 0.5) * 0.12, 0, 0.92 + i * 0.09],
          turn: [0, 0, i % 2 ? 1.2 : 0],
          scale: [0.7, 1, 1.2],
        },
        14,
      );
    return p.build();
  };
  const hand = () =>
    new Piece()
      .plate(
        [
          [-0.03, -0.3],
          [0.03, -0.3],
          [0.05, 0.2],
          [0.14, 0.5],
          [0, 1.1],
          [-0.14, 0.5],
          [-0.05, 0.2],
        ],
        0.04,
        { tint: steel, metal: 1 },
      )
      .ring(0.12, 0.035, { tint: steel, metal: 1 }, { at: [0, 0, -0.35] }, 24)
      .build();
  const spring = () => {
    const p = new Piece();
    for (let i = 0; i < 90; i++) {
      const a = i * 0.24;
      const r = 0.06 + i * 0.0062;
      p.box(
        [0.02, 0.11, r * 0.27],
        { tint: steel, metal: 1 },
        { at: [Math.sin(a) * r, i * 0.0012, Math.cos(a) * r], turn: [0, a + Math.PI / 2, 0] },
      );
    }
    return p.build();
  };
  return [gear(0.7, 14, brass), watch(), hand(), spring(), gear(0.45, 11, [0.6, 0.46, 0.85])];
}
