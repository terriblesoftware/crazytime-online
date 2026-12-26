import type { HitType } from "$protocol/generated/HitType";

/**
 * The hit gesture (docs/PLAN.md D16, D48, D65, D66). Hands stay hidden until the cursor dips into
 * the bottom strip. The bottom edge has three zones: left (all the way to the edge) = both hands,
 * middle = right hand, right = palm up. Palm up is never entered directly: the hands only open in
 * the left or middle zone, and palm up is reached by sliding right from there, so reaching for the
 * count clock (which sits in the palm-up zone) cannot raise the hands by accident.
 * Rising above your own pile closes them. Over the ERROR button the hands step aside.
 */
export type HandMenu =
  | { readonly kind: "closed" }
  | { readonly kind: "open"; readonly hit: HitType }
  /** hands stepped aside while the cursor is over ERROR; reopen when it leaves */
  | { readonly kind: "aside"; readonly hit: HitType };

export const HANDS_CLOSED: HandMenu = { kind: "closed" };

/** the strip along the bottom edge that opens the menu, as a fraction of the square's height */
export const TRIGGER_STRIP = 0.065;
/** rising above this fraction (from the bottom) closes it, when the pile position is unknown */
export const CLOSE_HEIGHT = 0.3;
export const ZONE_DOUBLE_END = 0.475;
export const ZONE_SINGLE_END = 0.665;

export interface Pointer {
  /** 0 = left edge, 1 = right edge of the game square */
  readonly x: number;
  /** 0 = top, 1 = bottom */
  readonly y: number;
  /** where the edge the hands rise from is: 1, or below the square where space goes on there */
  readonly bottom?: number;
  readonly overErrorButton: boolean;
  /** rising above this y (0 = top, usually the top of your own pile) closes the hands */
  readonly closeAt?: number;
}

export function zoneAt(x: number): HitType {
  return x < ZONE_DOUBLE_END ? "Double" : x < ZONE_SINGLE_END ? "Single" : "UpsideDown";
}

export function handsOnMove(menu: HandMenu, pointer: Pointer, canHit: boolean): HandMenu {
  if (!canHit) return HANDS_CLOSED;
  const hit = zoneAt(pointer.x);
  if (menu.kind === "closed") {
    const edge = pointer.bottom ?? 1;
    const opens = pointer.y > edge - TRIGGER_STRIP && !pointer.overErrorButton && hit !== "UpsideDown";
    return opens ? { kind: "open", hit } : menu;
  }
  if (pointer.y < (pointer.closeAt ?? 1 - CLOSE_HEIGHT)) return HANDS_CLOSED;
  return pointer.overErrorButton ? { kind: "aside", hit } : { kind: "open", hit };
}

/** a click: hits if the hands are up (and the click is not on your own pile, which wins) */
export function handsOnClick(menu: HandMenu, onOwnPile: boolean): { menu: HandMenu; hit: HitType | null } {
  if (menu.kind !== "open" || onOwnPile) return { menu: HANDS_CLOSED, hit: null };
  return { menu: HANDS_CLOSED, hit: menu.hit };
}
