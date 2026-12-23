import { describe, expect, it } from "vitest";
import type { SettingsDraft } from "$ui/settingsDraft";
import { changes, step, stepValue, typed, type Step } from "$ui/minimal/steps";

const draft: SettingsDraft = {
  maxPlayers: 10,
  cards: "",
  pickupUnlimited: false,
  pickup: 5,
  reward: 0,
  reaction: 2,
  timeout: 12,
  autoRound: "5",
  autoMatch: "",
  log: true,
};
/** presses minus or plus `times`, and reads the value */
function press(key: Step, way: -1 | 1, times = 1, from = draft) {
  let d = from;
  for (let i = 0; i < times; i++) d = step(d, key, way) ?? d;
  return stepValue(d, key);
}

describe("settings steppers", () => {
  it("steps numbers and stops at both ends", () => {
    expect(press("maxPlayers", 1)).toBe(11);
    expect(press("maxPlayers", 1, 9)).toBe(12);
    expect(step({ ...draft, maxPlayers: 12 }, "maxPlayers", 1)).toBeNull();
    expect(step(draft, "reward", -1)).toBeNull();
    expect(press("reaction", -1)).toBe(1.5);
  });

  it("has the whole deck and no limit above the numbers", () => {
    expect(stepValue(draft, "cards")).toBeNull();
    expect(step(draft, "cards", 1)).toBeNull();
    expect(press("cards", -1)).toBe(20);
    expect(press("cards", 1, 1, { ...draft, cards: "20" })).toBeNull();
    expect(press("pickup", 1, 16)).toBeNull();
    expect(press("pickup", -1, 1, { ...draft, pickupUnlimited: true })).toBe(20);
  });

  it("has off below the numbers", () => {
    expect(press("autoRound", -1, 5)).toBeNull();
    expect(step(draft, "autoMatch", -1)).toBeNull();
    expect(press("autoMatch", 1)).toBe(1);
  });

  it("takes longer steps through longer times, the same way back", () => {
    const at = (timeout: number) => ({ ...draft, timeout });
    expect(press("timeout", 1, 1, at(20))).toBe(25);
    expect(press("timeout", -1, 1, at(25))).toBe(20);
    expect(press("timeout", -1, 1, at(20))).toBe(19);
    expect(press("timeout", 1, 1, at(60))).toBe(75);
    expect(press("timeout", -1, 1, at(60))).toBe(55);
    expect(press("timeout", 1, 1, at(12.4))).toBe(13);
  });

  it("takes typed values, blank as none, nonsense as nothing", () => {
    expect(stepValue(typed(draft, "timeout", "7,5"), "timeout")).toBe(7.5);
    expect(stepValue(typed(draft, "cards", "30"), "cards")).toBe(30);
    expect(stepValue(typed(draft, "pickup", ""), "pickup")).toBeNull();
    expect(typed(draft, "timeout", "")).toBe(draft);
    expect(typed(draft, "timeout", "soon")).toBe(draft);
    expect(stepValue(typed(draft, "maxPlayers", "99"), "maxPlayers")).toBe(12);
  });

  it("counts what changed", () => {
    expect(changes(draft, draft)).toEqual([]);
    expect(changes({ ...draft, pickup: 9, autoMatch: "10" }, draft)).toEqual(["pickup", "autoMatch"]);
    expect(changes({ ...draft, log: false }, draft)).toEqual(["log"]);
    // the number kept behind "no limit" does not count
    const unlimited = { ...draft, pickupUnlimited: true };
    expect(changes({ ...unlimited, pickup: 9 }, unlimited)).toEqual([]);
  });
});
