import type { HitType } from "$protocol/generated/HitType";
import type { PlayerId } from "$protocol/generated/PlayerId";
import type { End } from "$protocol/generated/judge/End";
import type { Judged } from "$protocol/generated/judge/Judged";
import type { JudgeList } from "$protocol/generated/judge/JudgeList";
import type { JudgeRound } from "$protocol/generated/judge/JudgeRound";
import type { JudgeRow } from "$protocol/generated/judge/JudgeRow";
import type { JudgeStatus } from "$protocol/generated/judge/JudgeStatus";
import type { JudgeStep } from "$protocol/generated/judge/JudgeStep";
import { formatCount } from "$protocol/counts";
import { tag } from "$protocol/tagged";

/** players have no names in a written round: a letter each, by where they sit */
export function letterOf(round: JudgeRound, player: PlayerId): string {
  const seat = round.start.seats.findIndex((s) => s.player === player);
  return seat < 0 ? "?" : String.fromCharCode(65 + (seat % 26));
}

export interface Act {
  readonly player: PlayerId;
  /** what they said, if anything */
  readonly said: string | null;
  readonly hit: HitType | null;
  readonly index: number;
}

/** who did what in a step (null: nobody did anything) */
export function actOf(step: JudgeStep | undefined): Act | null {
  if (!step) return null;
  const event = tag(step.event);
  if (event.type !== "Action") return null;
  const { player, action, index } = event.value;
  const a = tag(action);
  let said: string | null = null;
  if (a.type === "Move") {
    const move = tag(a.value);
    if (move.type !== "LayCard") said = formatCount(move.value);
  }
  return { player, said, hit: a.type === "Hit" ? a.value : null, index };
}

/** the hands in the middle after step `at`: the hits in a row up to it */
export function handsDown(steps: readonly JudgeStep[], at: number): { player: PlayerId; hit: HitType }[] {
  const hands: { player: PlayerId; hit: HitType }[] = [];
  for (let i = at; i >= 0; i--) {
    const act = actOf(steps[i]);
    // (time running out, or someone leaving, takes no hand away)
    if (!act) continue;
    if (act.hit === null) break;
    hands.unshift({ player: act.player, hit: act.hit });
  }
  return hands;
}

/** the step an action is (null, the end of the round: the last one) */
export function stepOf(steps: readonly JudgeStep[], action: number | null): number {
  const at = action === null ? -1 : steps.findIndex((step) => actOf(step)?.index === action);
  return at < 0 ? steps.length - 1 : at;
}

/** the step was a mistake: found one, or ended the round as a false report or win */
export function isWrong(step: JudgeStep | undefined, judged: Judged, end: End | null): boolean {
  if (judged.mistake !== null) return true;
  const event = step && tag(step.event);
  if (event?.type !== "Action") return false;
  const { action } = event.value;
  return (
    (action === "ReportError" && end?.how === "FaultyErrorReport") ||
    (action === "DeclareWin" && end?.how === "FaultyWinDeclaration")
  );
}

export type Tab = "todo" | "judged" | "all";

export function inTab(row: JudgeRow, tab: Tab): boolean {
  if (tab === "all") return true;
  return tab === "todo" ? row.status === "Open" : row.decision !== null;
}

export interface Group {
  readonly key: string;
  readonly status: JudgeStatus;
  /** what changed, in the server's words (open rounds) */
  readonly kind: string | null;
  readonly rows: readonly JudgeRow[];
}

const ORDER: readonly JudgeStatus[] = ["Open", "Against", "Asked", "Settled", "Same"];

/** the rounds of a tab: open ones by what changed (most first), then the others by how they stand */
export function groupsOf(list: JudgeList, tab: Tab): Group[] {
  const groups = new Map<string, JudgeRow[]>();
  // (the latest first)
  for (const row of list.rounds.filter((r) => inTab(r, tab)).reverse()) {
    const key = row.status === "Open" ? `Open ${row.difference?.kind ?? ""}` : row.status;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups]
    .flatMap(([key, rows]) => {
      const [first] = rows;
      if (!first) return [];
      const kind = first.status === "Open" ? (first.difference?.kind ?? null) : null;
      return [{ key, status: first.status, kind, rows }];
    })
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || b.rows.length - a.rows.length);
}

/** the round to look at once `id` is decided: the next one, as listed before, that is still open */
export function nextOpen(before: JudgeList, after: JudgeList, id: string): string | null {
  const shown = groupsOf(before, "all").flatMap((group) => group.rows);
  const at = shown.findIndex((row) => row.id === id);
  const open = new Set(after.rounds.filter((row) => row.status === "Open").map((row) => row.id));
  return [...shown.slice(at + 1), ...shown.slice(0, Math.max(0, at))].find((r) => open.has(r.id))?.id ?? null;
}
