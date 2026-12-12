/**
 * Where the minimal look's table sits on a wide screen (D91): as near the middle of the stage as it
 * can, with the error button and the keypad in the bottom corners beside it. The table area is
 * made as tall as possible (the table centres in it) while the table, a circle, stays clear of
 * the controls. Pure geometry, unit-tested (tableFit.test.ts).
 */

/** a rectangle in stage pixels */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * how far the table's contents reach from its middle, in hundredths of the table area's shorter
 * side: the rim (35), a seat's card and name plate, a speech bubble beside it, and a margin
 */
export const TABLE_REACH = 48;

function circleHitsBox(cx: number, cy: number, r: number, b: Box): boolean {
  const nx = Math.max(b.x, Math.min(cx, b.x + b.w));
  const ny = Math.max(b.y, Math.min(cy, b.y + b.h));
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
}

/**
 * The table area's height in a `width`×`height` stage: the full height if the table clears the
 * `obstacles` there, else the tallest that does (never below `least`, the height left above the
 * controls, where nothing can overlap).
 */
export function tableHeight(width: number, height: number, least: number, obstacles: readonly Box[]): number {
  const clear = (tall: number) => {
    const r = (TABLE_REACH / 100) * Math.min(width, tall);
    return obstacles.every((box) => !circleHitsBox(width / 2, tall / 2, r, box));
  };
  if (height <= least || clear(height)) return Math.max(least, height);
  let lo = least;
  let hi = height;
  for (let i = 0; i < 24 && hi - lo > 0.5; i++) {
    const mid = (lo + hi) / 2;
    if (clear(mid)) lo = mid;
    else hi = mid;
  }
  return Math.floor(lo);
}
