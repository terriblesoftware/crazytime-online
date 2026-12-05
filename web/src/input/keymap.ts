import type { HitType } from "$protocol/generated/HitType";

/**
 * Global game keys (docs/PLAN.md D41). Kept as data so rebinding can come later. The clock takes
 * digits, N, Enter, Backspace and Esc directly (it needs no turning on); these work at any time,
 * even mid-typing.
 */
export type GameCommand =
  | { readonly type: "hit"; readonly hit: HitType }
  | { readonly type: "report" }
  | { readonly type: "declare-win" };

export const GAME_KEYS: Readonly<Record<string, GameCommand>> = {
  // A S D, like WASD: both hands, one hand, palm up (left to right as on screen); E is next door
  a: { type: "hit", hit: "Double" },
  s: { type: "hit", hit: "Single" },
  d: { type: "hit", hit: "UpsideDown" },
  e: { type: "report" },
  w: { type: "declare-win" },
};

export function commandForKey(key: string): GameCommand | null {
  return GAME_KEYS[key.toLowerCase()] ?? null;
}
