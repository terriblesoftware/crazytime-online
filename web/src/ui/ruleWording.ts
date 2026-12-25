import type { ClockType } from "$protocol/generated/ClockType";
import { emphasis, type Segment } from "$lib/emphasis";
import { RULE_ART } from "$theme/art/ruleArt";
import { t } from "$i18n/en";

/**
 * A rule's text as the printed card shows it: the words (with the bold red key phrase), an
 * "advanced" banner, and for some criteria a clock painting or a time on flip-digit tiles.
 * Display only: the server's English description says what the rule does.
 */
export type RuleSide = "criteria" | "effect";

export interface RuleWording {
  /** the printed card it is set on (public/art/cards/<art>.webp) */
  readonly art: string;
  /** where the text goes on it: [left, top, right, bottom] fractions of the card */
  readonly box: readonly [number, number, number, number];
  readonly words: readonly Segment[];
  readonly advanced: boolean;
  readonly clock: ClockType | null;
  /** four digits, e.g. "0500" */
  readonly digits: string | null;
  /** a wall of text: the tutorial's absurd rule may be printed smaller than any other */
  readonly fine?: boolean;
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

/** the card a rule is printed on: its clock's own card, or the base for its kind of text */
function artFor(side: RuleSide, clock: ClockType | null, digits: string | null, advanced: boolean): string {
  if (clock) return `rule-${clock}`;
  if (digits) return "rule-time";
  if (side === "criteria") return "rule-criteria";
  return advanced ? "rule-advanced" : "rule-effect";
}

export function ruleWording(english: string, side: RuleSide = "criteria"): RuleWording {
  const words = wordsFor(english);
  const art = artFor(side, words.clock, words.digits, words.advanced);
  return { ...words, art, box: RULE_ART[art] ?? [0.18, 0.33, 0.82, 0.67] };
}

function wordsFor(english: string): Omit<RuleWording, "art" | "box"> {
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
  const { when, then } = t.tutorial.absurd;
  const absurd = english === when || english === then;
  return {
    words: [{ text: /[.!?]$/.test(sentence) ? sentence : `${sentence}.`, hot: false }],
    advanced: absurd,
    clock: null,
    digits: null,
    fine: absurd,
  };
}
