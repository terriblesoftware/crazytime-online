import type { JudgeList } from "$protocol/generated/judge/JudgeList";
import type { JudgeRow } from "$protocol/generated/judge/JudgeRow";
import type { JudgeStatus } from "$protocol/generated/judge/JudgeStatus";
import type { JudgeStep } from "$protocol/generated/judge/JudgeStep";
import type { InputPlayerAction } from "$protocol/generated/InputPlayerAction";
import { groupsOf, handsDown, isWrong, nextOpen, stepOf } from "./steps";

const board = { seats: [], pool: 0, causes: [] };
const right = { expected: "ReportError", mistake: null } as const;
const step = (index: number, player: number, action: InputPlayerAction): JudgeStep => ({
  ms: index * 1000,
  event: { Action: { index, player, action, card: null } },
  then: right,
  now: right,
  board,
});
const changed: JudgeStep = { ms: 0, event: "Changed", then: null, now: null, board };

describe("a round's steps", () => {
  const steps = [
    step(0, 0, { Hit: "Single" }),
    step(1, 1, { Move: { Count: "One" } }),
    changed,
    step(2, 0, { Hit: "Single" }),
    step(3, 2, { Hit: "Double" }),
  ];
  it("shows the hands that hit since the last move", () => {
    expect(handsDown(steps, 4)).toEqual([
      { player: 0, hit: "Single" },
      { player: 2, hit: "Double" },
    ]);
    expect(handsDown(steps, 1)).toEqual([]);
  });
  it("finds the step an action is, or the end", () => {
    expect(stepOf(steps, 2)).toBe(3);
    expect(stepOf(steps, null)).toBe(4);
  });
  it("counts a false report as wrong, though it is no mistake in the round", () => {
    const end = { how: "FaultyErrorReport", losers: [0], cards: [], starts_next: [] } as const;
    const ended = { ...end, losers: [...end.losers], cards: [], starts_next: [] };
    expect(isWrong(step(0, 0, "ReportError"), right, ended)).toBe(true);
    expect(isWrong(step(0, 0, "ReportError"), right, null)).toBe(false);
    expect(isWrong(steps[1], right, ended)).toBe(false);
  });
});

describe("the list", () => {
  const row = (id: string, status: JudgeStatus, kind = "k"): JudgeRow => ({
    id,
    rules_version: 1,
    actions: 1,
    status,
    difference: status === "Same" ? null : { action: 0, kind },
    decision: null,
    reports: [],
  });
  const list = (...rounds: JudgeRow[]): JudgeList => ({ rules_version: 2, rounds, left_out: [] });

  it("puts what changed most often first, and what is to be judged before the rest", () => {
    const groups = groupsOf(
      list(row("1", "Same"), row("2", "Open", "a"), row("3", "Open", "b"), row("4", "Open", "b")),
      "all",
    );
    expect(groups.map((g) => g.rows.map((r) => r.id))).toEqual([["4", "3"], ["2"], ["1"]]);
  });
  it("goes on to the next one that is still open, round to the first", () => {
    const before = list(row("1", "Open"), row("2", "Open"), row("3", "Open"));
    // shown as 3, 2, 1; 2 was decided along with 3
    const after = list(row("1", "Open"), row("2", "Settled"), row("3", "Settled"));
    expect(nextOpen(before, after, "3")).toBe("1");
    expect(nextOpen(before, list(row("1", "Settled"), row("2", "Open"), row("3", "Open")), "1")).toBe("3");
    expect(nextOpen(before, list(), "1")).toBeNull();
  });
});
