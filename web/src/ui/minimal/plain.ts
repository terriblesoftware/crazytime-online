import type { Segment } from "$lib/emphasis";
import { t } from "$i18n/en";
import { ruleWording, type RuleSide } from "$ui/ruleWording";

/**
 * A rule card's words as one sentence, in pieces (the key phrase is `hot`), with what the card
 * shows as a picture spelled out: its clock, or its time.
 */
export function ruleSentence(english: string, side: RuleSide): Segment[] {
  const w = ruleWording(english, side);
  if (!w.clock && !w.digits) return [...w.words];
  // the printed card's "shows:" leads into the time tiles; in a sentence the time follows directly
  const lead = w.words.map((piece) => ({ ...piece, text: piece.text.replace(/:\s*$/, "") }));
  const clock = w.clock ? t.clockName(w.clock) : "";
  const shown = w.clock
    ? `${/^[AEIOU]/.test(clock) ? "an" : "a"} ${clock} clock`
    : `${w.digits?.slice(0, 2) ?? ""}:${w.digits?.slice(2) ?? ""}`;
  return [...lead, { text: " ", hot: false }, { text: shown, hot: true }, { text: ".", hot: false }];
}
