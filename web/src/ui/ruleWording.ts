import type { ClockType } from "$protocol/generated/ClockType";
import { emphasis, type Segment } from "$lib/emphasis";
import { t } from "$i18n/en";

/**
 * A rule's text as the printed card shows it: the words (with the bold red key phrase), an
 * "advanced" banner, and for some criteria a clock painting or a time on flip-digit tiles.
 * Display only: the server's English description says what the rule does.
 */
export interface RuleWording {
  readonly words: readonly Segment[];
  readonly advanced: boolean;
  readonly clock: ClockType | null;
  /** four digits, e.g. "0500" */
  readonly digits: string | null;
}

const CLOCKS: readonly ClockType[] = [
  "Sun",
  "Hourglass",
  "Chinese",
  "Yellow",
  "Purple",
  "Watch",
  "Atomic",
  "TimeMachine",
];

export function ruleWording(english: string): RuleWording {
  const T = t.ruleCards;
  const type = /of type (\w+)$/.exec(english);
  const clock = CLOCKS.find((c) => c === type?.[1]) ?? null;
  if (clock) return { words: emphasis(T.clockLead), advanced: false, clock, digits: null };
  const time = /shows? (\d\d):(\d\d)$/.exec(english);
  if (time) {
    return {
      words: emphasis(T.timeLead),
      advanced: false,
      clock: null,
      digits: `${time[1] ?? ""}${time[2] ?? ""}`,
    };
  }
  const known = T.texts[english];
  if (known)
    return { words: emphasis(known.text), advanced: known.advanced ?? false, clock: null, digits: null };
  // not in the catalogue: the server's words, as a sentence
  const sentence = english.charAt(0).toUpperCase() + english.slice(1);
  return {
    words: [{ text: /[.!?]$/.test(sentence) ? sentence : `${sentence}.`, hot: false }],
    advanced: false,
    clock: null,
    digits: null,
  };
}
