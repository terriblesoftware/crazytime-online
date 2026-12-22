import { turn, type Paint, type Rgb, type Vec } from "$space/ships/kit";

/** The ships' shared colours and finishes. */

export const STEEL: Rgb = [0.5, 0.51, 0.6];
export const PALE: Rgb = [0.58, 0.59, 0.71];
export const DARK: Rgb = [0.17, 0.16, 0.23];
export const INK: Rgb = [0.08, 0.07, 0.13];
export const BRASS: Rgb = [0.66, 0.5, 0.29];
export const BRASS_DARK: Rgb = [0.4, 0.26, 0.12];
export const IVORY: Rgb = [0.86, 0.8, 0.68];
export const VIOLET: Rgb = [0.4, 0.28, 0.72];
export const BLUE: Rgb = [0.3, 0.39, 0.82];
export const CYAN: Rgb = [0.5, 0.92, 1.0];
export const AMBER: Rgb = [1.0, 0.68, 0.3];
export const RED: Rgb = [1.0, 0.25, 0.2];
export const GREEN: Rgb = [0.45, 1.0, 0.6];
export const PINK: Rgb = [1.0, 0.45, 0.9];

export const plated = (tint: Rgb, across: number, along: number, metal = 0.4): Paint => ({
  tint,
  detail: "panels",
  across,
  along,
  metal,
});
export const windows = (tint: Rgb, light: Rgb, across: number, along: number): Paint => ({
  tint,
  light,
  detail: "windows",
  across,
  along,
  metal: 0.2,
});
export const lamp = (tint: Rgb, glow = 1): Paint => ({ tint, glow });
export const glass = (tint: Rgb): Paint => ({ tint, detail: "glass" });

/** `count` places round the y axis */
export function around(
  count: number,
  radius: number,
  each: (at: (y: number) => Vec, angle: number, i: number) => void,
): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * turn;
    each((y) => [Math.sin(a) * radius, y, Math.cos(a) * radius], a, i);
  }
}

/** one smooth skin with hairline seams, some of them carrying light */
export const skin = (tint: Rgb, light: Rgb, across: number, along: number, metal = 0.9): Paint => ({
  tint,
  light,
  detail: "seams",
  across,
  along,
  metal,
});
