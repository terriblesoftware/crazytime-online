import type { ActionError } from "$protocol/generated/ActionError";
import type { ExpectedAction } from "$protocol/generated/ExpectedAction";
import type { InputPlayerMove } from "$protocol/generated/InputPlayerMove";
import type { PlayerActionType } from "$protocol/generated/PlayerActionType";
import { formatCount } from "$protocol/counts";
import { tag } from "$protocol/tagged";
import { t } from "$i18n/en";

/**
 * A mistake in words, from the server's judging: what was done, and what was expected instead
 * (the log's traceback in both looks, the minimal look's verdict).
 */
const T = t.trace;
/** every time a card can show, as the clock prints them (01:00 … 12:30) */
const ALL_TIMES = Array.from({ length: 24 }, (_, i) => {
  const hour = String(1 + Math.floor(i / 2)).padStart(2, "0");
  return `${hour}:${i % 2 === 0 ? "00" : "30"}`;
});

/** what was wrong about it */
export function reasonWords({ reason, context }: ActionError): string {
  const action = context && tag(context.action);
  const onlySaid = action?.type === "Move" && tag(action.value).type === "Count";
  return reason === "MoveInsteadOfHit" && onlySaid
    ? t.verdict.saidInsteadOfHit
    : t.verdict.errorReasons[reason];
}

export function didWords(action: PlayerActionType): string {
  const a = tag(action);
  switch (a.type) {
    case "Move": {
      const m = tag(a.value);
      switch (m.type) {
        // the card is face down until it is laid, so it is never part of the mistake itself
        case "CountAndLayCard":
          return T.saidAndLaid(formatCount(m.value.count));
        case "Count":
          return T.said(formatCount(m.value));
        case "LayCard":
          return T.laid;
      }
      break;
    }
    case "Hit":
      return T.hit(t.hands[a.value].toLowerCase());
    case "ReportError":
      return T.reported;
    case "DeclareWin":
      return T.declared;
  }
  return "";
}

function moveWords(m: InputPlayerMove): string {
  const v = tag(m);
  switch (v.type) {
    case "CountAndLayCard":
      return T.sayAndLay(formatCount(v.value));
    case "Count":
      return T.sayOnly(formatCount(v.value));
    case "LayCard":
      return T.layOnly;
  }
}

export function expectedWords(expected: ExpectedAction, name: (id: number) => string): string {
  // (one of them has to move, but all of them have to hit)
  const who = (ids: readonly number[], joined: string) => {
    const names = ids.map(name);
    return names.length <= 1
      ? (names[0] ?? "")
      : `${names.slice(0, -1).join(", ")} ${joined} ${names.at(-1) ?? ""}`;
  };
  const e = tag(expected);
  switch (e.type) {
    case "Move": {
      const moves = e.value.moves;
      let what = moves.map(moveWords).join(` ${T.or} `);
      if (moves.length > 4) {
        // "say any time except …": name the few times that were not allowed
        const allowed = new Set(
          moves.map((m) => {
            const v = tag(m);
            return v.type === "LayCard" ? "" : formatCount(v.value);
          }),
        );
        const banned = ALL_TIMES.filter((time) => !allowed.has(time));
        const except = moves.every((m) => tag(m).type === "Count") ? T.anyExceptOnly : T.anyExcept;
        what = banned.length > 0 && banned.length <= 3 ? except(banned.join(", ")) : T.anyOf(moves.length);
      }
      return T.expectedMove(who(e.value.players, T.or), what);
    }
    case "Hit":
      return T.expectedHit(who(e.value.players, T.and), t.hands[e.value.hit_type].toLowerCase());
    case "ReportError":
      return T.expectedReport;
  }
}
