import type { ActionError } from "$protocol/generated/ActionError";
import type { RoundTerminationType } from "$protocol/generated/RoundTerminationType";
import { tag } from "$protocol/tagged";
import { t } from "$i18n/en";

/** how a round ended, in words: a title, a sentence, and each reported mistake (both looks) */
export interface VerdictView {
  readonly title: string;
  readonly text: string;
  readonly errors: readonly { readonly error: ActionError; readonly loser: boolean }[];
}

export function verdictView(end: RoundTerminationType, name: (id: number) => string): VerdictView {
  const e = tag(end);
  const r = t.verdict.reasons;
  const takes = (ids: number[]) => {
    const names = ids.map(name);
    const list =
      names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
    return names.length > 1 ? t.verdict.take(list) : t.verdict.takes(list);
  };
  switch (e.type) {
    case "ErrorReported": {
      const loser = e.value.errors.at(-1)?.player;
      return {
        title: t.verdict.ErrorReported,
        text: `${loser === undefined ? "" : takes([loser])} ${r.reported(name(e.value.reporter))}`,
        errors: e.value.errors.map((error) => ({ error, loser: error.player === loser })),
      };
    }
    case "HitPileLast":
      return {
        title: t.verdict.HitPileLast,
        text: `${takes([e.value])} ${r.hitLast(name(e.value))}`,
        errors: [],
      };
    case "Timeout":
      return { title: t.verdict.Timeout, text: `${takes(e.value)} ${r.timeout}`, errors: [] };
    case "FaultyWinDeclaration":
      return {
        title: t.verdict.FaultyWinDeclaration,
        text: `${takes([e.value])} ${r.faultyWin(name(e.value))}`,
        errors: [],
      };
    case "FaultyErrorReport":
      return {
        title: t.verdict.FaultyErrorReport,
        text: `${takes([e.value])} ${r.faultyReport(name(e.value))}`,
        errors: [],
      };
    case "PlayerWonMatch":
      return { title: t.verdict.wins(name(e.value)), text: r.newRule, errors: [] };
    case "Voided":
      return { title: t.verdict.Voided, text: r.voided(name(e.value.player_left)), errors: [] };
  }
}
