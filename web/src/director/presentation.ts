import type { ActionError } from "$protocol/generated/ActionError";
import { tag } from "$protocol/tagged";
import type { RoundTerminationType } from "$protocol/generated/RoundTerminationType";
import type { PlayerId } from "$protocol/generated/PlayerId";
import { formatCount } from "$protocol/counts";
import type { Cue } from "$director/cues";
import { t } from "$i18n/en";

/**
 * How the table presents things, shared by both looks' tables (they draw them differently, but
 * show the same things for the same time): a revealed card stays up to read for REVEAL_MS, a
 * speech bubble for BUBBLE_MS, and what a bubble says comes from the cue.
 */

/** a card just revealed is up to read this long, then settles on its pile */
export const REVEAL_MS = 950;
/** how long a speech bubble stays (before fading) */
export const BUBBLE_MS = 2600;
/** the table stays as it was while the winner says so, then the match is over */
export const WINNER_SAYS_MS = 600;
/** a new rule's reveal waits this long after a match is won, so the winner is seen first */
export const WINNER_FIRST_MS = 1800;

export interface Bubble {
  readonly player: PlayerId;
  readonly text: string;
  /** a phrase rather than a time (smaller type) */
  readonly phrase: boolean;
}

/** what a cue makes a player say out loud, if anything */
export function bubbleFor(cue: Cue): Bubble | null {
  switch (cue.kind) {
    case "reveal":
      return cue.said
        ? { player: cue.player, text: formatCount(cue.said), phrase: cue.said === "NameOfThisRule" }
        : null;
    case "say":
      return { player: cue.player, text: formatCount(cue.said), phrase: cue.said === "NameOfThisRule" };
    case "declare-win":
      return { player: cue.player, text: t.bubble.won, phrase: true };
    case "snapshot":
    case "hit":
    case "report":
    case "round-end":
    case "pickup":
    case "to-pool":
    case "round-start":
    case "match-start":
    case "match-end":
    case "rule-added":
    case "player-left":
      return null;
  }
}

/** a reported mistake, and whether it lost its maker the round (the latest one does) */
export interface ReportedError {
  readonly error: ActionError;
  readonly loser: boolean;
}

/** the mistakes of a reported round; the server names the latest one's maker the loser */
export function reportedErrors(errors: readonly ActionError[]): ReportedError[] {
  const loser = errors.at(-1)?.player;
  return errors.map((error) => ({ error, loser: error.player === loser }));
}

/** the mistakes made in a round that is over: the reported ones, or those nobody reported in time */
export function mistakesOf(end: RoundTerminationType): ReportedError[] {
  const e = tag(end);
  if (e.type === "ErrorReported") return reportedErrors(e.value.errors);
  // (then everyone loses: nobody for their mistake)
  if (e.type === "Timeout") return e.value.unreported.map((error) => ({ error, loser: false }));
  return [];
}

/**
 * The loser was the last of several players who all hit wrongly, the same way: that is why it is them.
 * (When nobody should have hit at all, that is so for a late one too, and says more than that it came
 * after a mistake.)
 */
export function lastWrongHit(errors: readonly ActionError[]): "InvalidHit" | "InvalidHitType" | null {
  const last = errors.at(-1);
  if (!last) return null;
  const others = (is: (error: ActionError) => boolean) =>
    errors.some((error) => error.player !== last.player && is(error));
  const { reason } = last;
  if (reason === "InvalidHit" || reason === "InvalidHitType")
    return others((error) => error.reason === reason) ? reason : null;
  const unasked = (error: ActionError) =>
    error.reason === "InvalidHit" && error.context !== null && tag(error.context.expected).type === "Move";
  return reason === "HitAfterError" && others(unasked) ? "InvalidHit" : null;
}
