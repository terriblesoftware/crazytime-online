/**
 * The room the classic table has, between the panels beside it (D125). The table is a square in the
 * middle; space fills all of the room, and what hangs in its corners (portal clock, card pool, ERROR
 * button, count clock) hangs out in the room's corners, not the square's. On an extreme shape they
 * stay within reach of the table. Everything in pixels of the room; used by the page (ui/Square) and
 * by what is drawn (scene/table), so that both agree. Pure; tested.
 */
/** left free above and below the square, together */
export const TABLE_MARGIN = 16;
/** how far out the corner things go at most, in table sizes */
const FARTHEST = 0.3;

export interface TableRoom {
  /** the square's side */
  readonly size: number;
  /** the room beside the square (as much on the right), and above it (as much below) */
  readonly left: number;
  readonly top: number;
  /** how far the corner things are out past the square's corners */
  readonly out: { readonly x: number; readonly y: number };
}

export function tableRoom(width: number, height: number): TableRoom {
  const size = Math.max(0, Math.min(width, height - TABLE_MARGIN));
  const left = Math.floor(Math.max(0, width - size) / 2);
  const top = Math.floor(Math.max(0, height - size) / 2);
  const most = size * FARTHEST;
  return { size, left, top, out: { x: Math.min(left, most), y: Math.min(top, most) } };
}
