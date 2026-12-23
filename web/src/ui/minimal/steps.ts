import type { SettingsDraft } from "$ui/settingsDraft";

/**
 * The lobby settings as steppers (minimal look): what each one shows, what minus and plus make of
 * it, and typing a value. A setting that can be "none" (the whole deck, no limit, off) has that as
 * one more step at the end where it belongs: above the numbers for the first two, below for off.
 * Works on the same draft as the classic look's form (settingsDraft). Pure, unit-tested.
 */
export type Step =
  "cards" | "pickup" | "reward" | "timeout" | "reaction" | "autoRound" | "autoMatch" | "maxPlayers";

interface Range {
  readonly min: number;
  /** plus stops here, or goes on to "none"; larger numbers can be typed up to `limit` */
  readonly max: number;
  readonly limit?: number;
  /** where "none" is: past the largest number, or below the smallest */
  readonly none?: "above" | "below";
  readonly by: (value: number) => number;
}
const one = () => 1;
/** seconds: fine steps for short times, coarse ones for long */
const seconds = (value: number) => (value < 20 ? 1 : value < 60 ? 5 : 15);

const RANGES: Readonly<Record<Step, Range>> = {
  cards: { min: 1, max: 20, limit: 999, none: "above", by: one },
  pickup: { min: 0, max: 20, limit: 999, none: "above", by: one },
  reward: { min: 0, max: 20, limit: 999, by: one },
  timeout: { min: 1, max: 600, by: seconds },
  reaction: { min: 0, max: 10, by: () => 0.5 },
  autoRound: { min: 1, max: 60, limit: 600, none: "below", by: seconds },
  autoMatch: { min: 1, max: 120, limit: 600, none: "below", by: seconds },
  maxPlayers: { min: 3, max: 12, by: one },
};

/** in the order they are shown */
export const STEP_GROUPS = [
  ["cards", ["cards", "pickup", "reward"]],
  ["time", ["timeout", "reaction"]],
  ["auto", ["autoRound", "autoMatch"]],
  ["lobby", ["maxPlayers"]],
] as const satisfies readonly (readonly [string, readonly Step[]])[];

/** the draft's value as a number; null is "none", undefined something that does not read as one */
export function stepValue(draft: SettingsDraft, key: Step): number | null | undefined {
  if (key === "pickup" && draft.pickupUnlimited) return null;
  // number boxes bind null when they are empty
  const text = String((draft[key] as string | number | null) ?? "").trim();
  if (text === "") return RANGES[key].none && key !== "pickup" ? null : undefined;
  const n = Number(text.replace(",", "."));
  return Number.isFinite(n) ? n : undefined;
}

function withValue(draft: SettingsDraft, key: Step, value: number | null): SettingsDraft {
  switch (key) {
    case "pickup":
      return value === null
        ? { ...draft, pickupUnlimited: true }
        : { ...draft, pickupUnlimited: false, pickup: value };
    case "cards":
    case "autoRound":
    case "autoMatch":
      return { ...draft, [key]: value === null ? "" : String(value) };
    case "reward":
    case "timeout":
    case "reaction":
    case "maxPlayers":
      return value === null ? draft : { ...draft, [key]: value };
  }
}

/** one step down or up; null where there is none */
export function step(draft: SettingsDraft, key: Step, way: -1 | 1): SettingsDraft | null {
  const { min, max, none, by } = RANGES[key];
  const value = stepValue(draft, key);
  if (value === undefined) return withValue(draft, key, min);
  if (value === null) {
    if (none === "above" && way < 0) return withValue(draft, key, max);
    if (none === "below" && way > 0) return withValue(draft, key, min);
    return null;
  }
  if (way > 0) {
    if (value >= max) return none === "above" ? withValue(draft, key, null) : null;
    const size = by(value);
    // onto the grid of steps: 12.4 goes to 13, 22 to 25
    return withValue(draft, key, Math.min(max, (Math.floor(value / size + 1e-9) + 1) * size));
  }
  if (value <= min) return none === "below" ? withValue(draft, key, null) : null;
  // just below a coarser stretch the finer step counts: 20 goes to 19, 60 to 55
  const size = by(value - 1e-9);
  return withValue(draft, key, Math.max(min, (Math.ceil(value / size - 1e-9) - 1) * size));
}

/** a typed value; blank is "none" where there is one, and anything unreadable changes nothing */
export function typed(draft: SettingsDraft, key: Step, text: string): SettingsDraft {
  const { min, max, limit = max, none } = RANGES[key];
  const clean = text.trim().replace(",", ".");
  if (clean === "") return none ? withValue(draft, key, null) : draft;
  const n = Number(clean);
  return Number.isFinite(n) ? withValue(draft, key, Math.min(limit, Math.max(min, n))) : draft;
}

/** how many settings differ from what the lobby plays with */
export function changes(draft: SettingsDraft, from: SettingsDraft): (Step | "log")[] {
  const steps = (Object.keys(RANGES) as Step[]).filter(
    (key) => stepValue(draft, key) !== stepValue(from, key),
  );
  return draft.log === from.log ? steps : [...steps, "log"];
}
