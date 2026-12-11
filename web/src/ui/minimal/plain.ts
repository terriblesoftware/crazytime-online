import type { RuleInfo } from "$protocol/generated/RuleInfo";
import { ruleWording, type RuleSide } from "$ui/ruleWording";

/** a rule card's words as one plain sentence part (clock type and time spelled out) */
function plain(english: string, side: RuleSide): string {
  const w = ruleWording(english, side);
  let text = w.words.map((piece) => piece.text).join("");
  // the printed card's "shows:" leads into the time tiles; in a sentence the time follows directly
  if (w.digits) text = text.replace(/:\s*$/, "");
  if (w.clock) text += ` a ${w.clock === "TimeMachine" ? "Time Machine" : w.clock} clock`;
  if (w.digits) text += ` ${w.digits.slice(0, 2)}:${w.digits.slice(2)}`;
  return text.trim().replace(/[.:]$/, "");
}

/** both cards of a rule as one plain sentence: when … → then … */
export function plainRule(rule: RuleInfo): string {
  return `${plain(rule.criteria.english, "criteria")} → ${plain(rule.rule.english, "effect")}.`;
}
