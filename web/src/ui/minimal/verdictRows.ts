import { lastWrongHit, reportedErrors } from "$director/presentation";
import type { RoundTerminationType } from "$protocol/generated/RoundTerminationType";
import { tag } from "$protocol/tagged";
import { t } from "$i18n/en";
import { didWords, expectedWords, reasonWords } from "$ui/errorWords";

/** how a round ended, as the minimal look's result panel shows it: who takes the cards, then facts */
export interface VerdictRows {
  readonly title: string;
  readonly rows: readonly { readonly label: string; readonly text: string; readonly note?: string }[];
  /** mistakes besides the one shown (they are in the log) */
  readonly others: number;
}

const V = t.min.verdict;
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** everything here comes from the server's judging; nothing is worked out */
export function verdictRows(end: RoundTerminationType, name: (id: number) => string): VerdictRows {
  const e = tag(end);
  const take = (ids: readonly number[]) => {
    const names = ids.map(name);
    return names.length > 1 ? V.take(t.verdict.list(names)) : V.takes(names[0] ?? "");
  };
  const reason = (text: string) => ({ label: V.reason, text });
  switch (e.type) {
    case "ErrorReported": {
      const errors = reportedErrors(e.value.errors);
      const mistake = errors.filter((item) => item.loser).at(-1)?.error;
      const by = { label: V.reportedBy, text: name(e.value.reporter) };
      if (!mistake) return { title: t.min.error, rows: [by], others: 0 };
      const { context } = mistake;
      const last = lastWrongHit(e.value.errors);
      return {
        title: take([mistake.player]),
        rows: [
          {
            ...reason(last ? V.lastWrongHit[last] : upper(reasonWords(mistake))),
            ...(context ? { note: upper(didWords(context.action)) } : {}),
          },
          ...(context ? [{ label: V.expected, text: upper(expectedWords(context.expected, name)) }] : []),
          by,
        ],
        others: errors.length - 1,
      };
    }
    case "HitPileLast":
      return { title: take([e.value]), rows: [reason(V.hitLast)], others: 0 };
    case "Timeout": {
      const { losers, expected } = e.value;
      const missed = tag(expected).type;
      const why = missed === "Move" ? V.noMove : missed === "Hit" ? V.noHit : V.noReport;
      // (a report: that is all there was to do)
      const what =
        missed === "ReportError" ? [] : [{ label: V.expected, text: upper(expectedWords(expected, name)) }];
      return { title: take(losers), rows: [reason(why), ...what], others: 0 };
    }
    case "FaultyWinDeclaration":
      return { title: take([e.value]), rows: [reason(V.faultyWin)], others: 0 };
    case "FaultyErrorReport":
      return { title: take([e.value]), rows: [reason(V.faultyReport)], others: 0 };
    case "PlayerWonMatch":
      return { title: t.min.wait.wins(name(e.value)), rows: [], others: 0 };
    case "Voided":
      return { title: V.voided, rows: [reason(V.left(name(e.value.player_left)))], others: 0 };
  }
}
