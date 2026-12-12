/**
 * The rules rack's grid (classic look): two or three cards to a row (three whenever they are
 * still at least MIN_CARD wide, which is most screens), each as wide as its share of the rack.
 * More rules than fit scroll. Pure; tested (rackLayout.test.ts).
 */

/** three across while each is at least this wide; else two */
export const MIN_CARD = 88;

export interface RackLayout {
  readonly columns: number;
  /** a card's side, in pixels */
  readonly size: number;
}

/** the grid for a rack `width` wide with `gap` between the cards */
export function rackLayout(width: number, gap: number): RackLayout {
  const share = (columns: number) => Math.floor((width - (columns - 1) * gap) / columns);
  const columns = share(3) >= MIN_CARD ? 3 : 2;
  return { columns, size: Math.max(1, share(columns)) };
}
