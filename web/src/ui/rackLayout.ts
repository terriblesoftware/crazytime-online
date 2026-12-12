/**
 * The rules rack's grid (classic look): the rule cards as big as they can be while every one
 * still shows without scrolling, within a readable range. Too many to fit at the smallest
 * readable size, and the rack scrolls at that size. Pure; tested (rackLayout.test.ts).
 */

/** a card smaller than this cannot be read */
export const MIN_CARD = 100;
/** and bigger than this is only wasted room */
export const MAX_CARD = 260;

export interface RackLayout {
  readonly columns: number;
  /** a card's side, in pixels */
  readonly size: number;
}

/**
 * The layout for `count` cards in a `width` × `height` rack with `gap` between them: the most
 * columns-or-fewer arrangement that gives the biggest cards with all of them in view.
 */
export function rackLayout(width: number, height: number, count: number, gap: number): RackLayout {
  const n = Math.max(1, count);
  const fitting = (columns: number) => Math.floor((width - (columns - 1) * gap) / columns);
  let best: RackLayout | null = null;
  for (let columns = 1; columns <= n; columns++) {
    const size = Math.min(MAX_CARD, fitting(columns));
    if (size < MIN_CARD) break;
    const rows = Math.ceil(n / columns);
    // as tall as the rows need, at most: a smaller card that shows them all beats a bigger one
    const tall = Math.floor((height - (rows - 1) * gap) / rows);
    const shown = Math.min(size, tall);
    // (on a tie, more across: side by side leaves more of the column free below)
    if (shown >= MIN_CARD && (!best || shown >= best.size)) best = { columns, size: shown };
  }
  if (best) return best;
  // they do not all fit: the smallest readable cards, as many across as there is room for
  const columns = Math.max(1, Math.floor((width + gap) / (MIN_CARD + gap)));
  return { columns, size: Math.max(MIN_CARD, Math.min(MAX_CARD, fitting(columns))) };
}
