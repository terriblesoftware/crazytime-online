import type { HitType } from "$protocol/generated/HitType";

/**
 * Global game keys (docs/PLAN.md D41). Kept as data so rebinding can come later. They also work
 * while the clock is on, for every key the clock doesn't use (so F still hits mid-typing).
 */
export type GameCommand =
  | { readonly type: "clock-on" }
  | { readonly type: "hit"; readonly hit: HitType }
  | { readonly type: "report" }
  | { readonly type: "declare-win" };

export const GAME_KEYS: Readonly<Record<string, GameCommand>> = {
  " ": { type: "clock-on" },
  f: { type: "hit", hit: "Single" },
  d: { type: "hit", hit: "Double" },
  g: { type: "hit", hit: "UpsideDown" },
  e: { type: "report" },
  w: { type: "declare-win" },
};

export function commandForKey(key: string): GameCommand | null {
  return GAME_KEYS[key.toLowerCase()] ?? null;
}
