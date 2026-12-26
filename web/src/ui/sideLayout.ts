/**
 * The columns beside the table (classic look). The table is a square that takes the full height, as
 * long as the rules column keeps its narrowest. That one must stay readable (the rule being read is
 * shown in it, on the screen under the rack, as wide as the column): at least RULES_MIN wide, and no
 * wider than RULES_MAX (more only grows the machine under the rack). On a squarer screen the sidebar
 * narrows first (SIDE_MAX down to SIDE_MIN), then the table gives up the rest (D52, D98, D99). On a
 * wider one the sidebar is drawn larger into the room that is left over, up to ZOOM_MAX, and with
 * `larger` (ui/reading) always that large: then the table gives up the room (D123). Pure; tested.
 */
import { TABLE_MARGIN } from "$lib/tableRoom";

const RULES_MIN = 356;
export const RULES_MAX = 420;
export const SIDE_MAX = 300;
/** (the tabs' names still fit, in the pixel font) */
const SIDE_MIN = 285;
/** folded away, only its keys show */
const SIDE_FOLDED = 62;
/** the sidebar's margins: as wide however large it is drawn */
const SIDE_MARGIN = 16;
const ZOOM_MAX = 1.3;
const TABLE_MIN = 260;

export interface SideLayout {
  /** the sidebar's width in its own pixels, and how large those are drawn */
  readonly side: { readonly width: number; readonly zoom: number };
  /** the table's side */
  readonly table: number;
}

const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));

export function sideLayout(
  width: number,
  height: number,
  { larger, folded }: { larger: boolean; folded: boolean },
): SideLayout {
  const full = height - TABLE_MARGIN;
  // (the same folded or not: folding it away does not change how large its keys are)
  const zoom = larger ? ZOOM_MAX : clamp((width - full - RULES_MAX - SIDE_MARGIN) / SIDE_MAX, 1, ZOOM_MAX);
  // it narrows before the table shrinks
  const own = clamp((width - full - RULES_MIN - SIDE_MARGIN) / zoom, SIDE_MIN, SIDE_MAX);
  const outer = (folded ? SIDE_FOLDED : own) * zoom + SIDE_MARGIN;
  return {
    side: { width: own, zoom },
    table: Math.max(TABLE_MIN, Math.min(full, width - outer - RULES_MIN)),
  };
}
