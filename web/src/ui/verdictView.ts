import { lastWrongHit, reportedErrors, type ReportedError } from "$director/presentation";
import type { RoundTerminationType } from "$protocol/generated/RoundTerminationType";
import { tag } from "$protocol/tagged";
import { t } from "$i18n/en";
import { expectedWords } from "$ui/errorWords";

/** how a round ended, in words: a title, a sentence, and each reported mistake (both looks) */
export interface VerdictView {
  readonly title: string;
  readonly text: string;
  readonly errors: readonly ReportedError[];
}

export function verdictView(end: RoundTerminationType, name: (id: number) => string): VerdictView {
  const e = tag(end);
  const r = t.verdict.reasons;
  const all = (ids: readonly number[]) =>
    ids.length > 1 ? t.verdict.list(ids.map(name)) : ids.map(name).join("");
  const takes = (ids: readonly number[]) =>
    ids.length > 1 ? t.verdict.take(all(ids)) : t.verdict.takes(all(ids));
  switch (e.type) {
    case "ErrorReported": {
      const errors = reportedErrors(e.value.errors);
      const loser = errors.find((item) => item.loser)?.error.player;
      const last = lastWrongHit(e.value.errors);
      const why = last && loser !== undefined ? ` ${r.lastWrongHit[last](name(loser))}` : "";
      return {
        title: t.verdict.ErrorReported,
        text: `${loser === undefined ? "" : takes([loser])}${why} ${r.reported(name(e.value.reporter))}`,
        errors,
      };
    }
    case "HitPileLast":
      return {
        title: t.verdict.HitPileLast,
        text: `${takes([e.value])} ${r.hitLast(name(e.value))}`,
        errors: [],
      };
    case "Timeout": {
      const { losers, expected } = e.value;
      const missed = tag(expected).type;
      const why =
        missed === "ReportError"
          ? r.noReport
          : `${(missed === "Move" ? r.noMove : r.noHit)(all(losers))} ${r.expected(expectedWords(expected, name))}`;
      return { title: t.verdict.Timeout, text: `${takes(losers)} ${why}`, errors: [] };
    }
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
