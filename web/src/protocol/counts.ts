import type { Count } from "$protocol/generated/Count";
import type { Time } from "$protocol/generated/Time";

const HOUR_WORDS = [
  "Zero",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
] as const;

/** The phrase a player can say instead of a time when a rule asks for it. */
export const NAME_OF_THIS_RULE = "the name of this rule";

/** `{hours, half}` → the server's `Count`, or null if it cannot be said (hours > 19). */
export function countOf(hours: number, half: boolean): Count | null {
  const word = HOUR_WORDS[hours];
  if (word === undefined) return null;
  return half ? `${word}Thirty` : word;
}

/** "07:30" style display of a Count (or the phrase for NameOfThisRule). */
export function formatCount(count: Count): string {
  if (count === "NameOfThisRule") return NAME_OF_THIS_RULE;
  const half = count.endsWith("Thirty");
  const word = half ? count.slice(0, -"Thirty".length) : count;
  const hours = HOUR_WORDS.indexOf(word as (typeof HOUR_WORDS)[number]);
  return `${String(hours).padStart(2, "0")}:${half ? "30" : "00"}`;
}

/** Card times are a subset of counts (01:00 – 12:30). */
export function formatTime(time: Time): string {
  return formatCount(time);
}

/** Hours (1–12) and minutes of a card time, for drawing clock hands. */
export function clockHands(time: Time): { hours: number; minutes: number } {
  const [h, m] = formatTime(time).split(":").map(Number);
  return { hours: h ?? 0, minutes: m ?? 0 };
}

export type TypedTime =
  | { readonly kind: "empty" }
  | { readonly kind: "valid"; readonly text: string; readonly count: Count }
  /** shaped like a time but not sayable (e.g. 15:50 or 20:00); never sent */
  | { readonly kind: "invalid"; readonly text: string };

/**
 * Interprets digits typed on the clock the way people type times. Nobody means 23:00 or 93:00
 * (counts stop at 19:30), so a typed 3 after a single hour digit is the half hour:
 * `1`→01:00, `13`→01:30, `130`→13:00, `23`→02:30, `230`→02:30, `10`→10:00, `15`→15:00,
 * `123`→12:30, `013`→01:30, `1230`→12:30.
 */
export function readTypedDigits(digits: string): TypedTime {
  if (digits === "") return { kind: "empty" };
  let hourDigits: string;
  let minuteDigits: string;
  if (digits.length === 2 && digits[1] === "3" && digits[0] !== "0") {
    // "13", "23" … "93": that hour and a half
    hourDigits = digits.slice(0, 1);
    minuteDigits = "30";
  } else if (digits.length <= 2) {
    hourDigits = digits;
    minuteDigits = "00";
  } else if (digits.length === 3 && Number(digits.slice(0, 2)) > 19) {
    // "230" … "930": one hour digit, then the minutes
    hourDigits = digits.slice(0, 1);
    minuteDigits = digits.slice(1, 3);
  } else {
    hourDigits = digits.slice(0, 2);
    minuteDigits = digits.length === 3 ? `${digits[2] ?? ""}0` : digits.slice(2, 4);
  }
  const hours = Number(hourDigits);
  const text = `${hourDigits.padStart(2, "0")}:${minuteDigits}`;
  const half = minuteDigits === "30";
  const count = minuteDigits === "00" || half ? countOf(hours, half) : null;
  return count === null ? { kind: "invalid", text } : { kind: "valid", text, count };
}

/** Maximum digits the clock accepts (HHMM). */
export const MAX_TYPED_DIGITS = 4;
