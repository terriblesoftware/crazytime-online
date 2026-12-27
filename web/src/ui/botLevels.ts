import type { BotLevel } from "$protocol/generated/BotLevel";

/**
 * The scale of the bots' levels, as the sliders of both looks have it: 1.0 to 5.0 in halves, and ∞
 * as a stop of its own where the 6 would be. (The server knows every tenth: a bot from an older page may
 * be in between.)
 */
export const LEVEL_MARKS = ["1", "2", "3", "4", "5", "∞"] as const;
const HIGHEST = 5;
const INFINITE_AT = 6;

/** a level as players see it: always with its tenth, so it is always as wide */
export const botLevel = (level: BotLevel): string => (level === "Infinite" ? "∞" : level.toFixed(1));

/** where a level is on the scale: 1 at the mark 1, …, 6 at the ∞ */
export const placeOf = (level: BotLevel): number => (level === "Infinite" ? INFINITE_AT : level);

/** the level nearest to a place on the scale: between 5 and ∞ there is none */
export function levelAt(place: number): BotLevel {
  if (place >= (HIGHEST + INFINITE_AT) / 2) return "Infinite";
  return Math.round(Math.max(1, Math.min(HIGHEST, place)) * 2) / 2;
}

/** what a key does on a slider of levels; null if nothing */
export function levelByKey(level: BotLevel, key: string): BotLevel | null {
  const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 2, PageDown: -2 }[key];
  if (key === "Home") return 1;
  if (key === "End") return "Infinite";
  if (by === undefined) return null;
  if (level === "Infinite") return by < 0 ? HIGHEST : level;
  // (so many halves on, or to the nearest one from in between)
  const next = (by > 0 ? Math.floor(level * 2) + by : Math.ceil(level * 2) + by) / 2;
  return level === HIGHEST && by > 0 ? "Infinite" : levelAt(Math.min(HIGHEST, next));
}
