import type { Look } from "$app/session.svelte";
import { ABSURD, STEPS, type StepId } from "$director/tutorial/script";
import type { ClockState } from "$input/clock";
import { clockEventForKey, commandForKey } from "$input/keymap";
import { formatCount, readTypedDigits } from "$protocol/counts";
import type { Count } from "$protocol/generated/Count";

/**
 * What the robot points at in each step, what else must be seen, and all that works while the step
 * waits (D116). Things on the screen are known by their `data-tutorial` mark, the same in both looks
 * where they have the same thing. Where the robot itself goes follows from this (director/tutorial/plan).
 */
export interface Guide {
  /** pointed at: the first of these that is on the screen */
  readonly at: readonly string[];
  /** and then at this, if it is there */
  readonly then?: string;
  /** can be used too, besides those */
  readonly also?: readonly string[];
  /** these cannot, even inside something that can */
  readonly not?: readonly string[];
  /** the keys that work */
  readonly keys?: (event: KeyboardEvent) => boolean;
  /** the words come and go with this one */
  readonly with?: string;
  /** how dark the rest gets, 0..1 */
  readonly dim?: number;
  /** stays bright, and is never covered */
  readonly show?: readonly string[];
  /** stays bright; it may be covered */
  readonly bright?: readonly string[];
  /**
   * comes right up to it and points straight at it, in front of everything but these. It alone is
   * bright from then on
   */
  readonly close?: readonly string[];
  /** is never covered */
  readonly keep?: readonly string[];
  /** is better not covered */
  readonly soft?: readonly string[];
}

export interface Now {
  readonly look: Look;
  /** held upright: no room beside things */
  readonly tall: boolean;
  readonly clock: ClockState;
  /** the cards of your own rule that are picked */
  readonly green: boolean;
  readonly red: boolean;
  /** the rule in the reader (minimal: opened) */
  readonly rule: number | null;
}

/** how dark it gets around what is pointed at; less where you have to see what goes on */
const DARK = 0.66;
const DIMMED = 0.42;
/** what lies on the table: the robot's arm better hangs beside it */
export const ON_TABLE: readonly string[] = ["stop", "pile", "deck-1", "deck-2", "card-1", "said-1"];

const DIGITS = Array.from({ length: 10 }, (_, d) => `digit-${String(d)}`);
const CARD = `rule-${String(ABSURD.id)}`;
const key = (letter: string) => (event: KeyboardEvent) => event.key.toLowerCase() === letter;
const typing = (event: KeyboardEvent) =>
  commandForKey(event.key) === null && !/^[nt]$/i.test(event.key) && clockEventForKey(event, true) !== null;

/** the keys that say a time, one after the other; a wrong one is taken back first */
function saying(count: Count, { look, clock }: Now): Guide {
  if (look === "classic") return { at: ["clock"], keys: typing, dim: DARK };
  const digits = clock.on && !clock.phrase ? clock.digits : "";
  const typed = readTypedDigits(digits);
  // "12:00" is typed 1, 2
  const wanted = String(Number(formatCount(count).slice(0, 2)));
  const at =
    typed.kind === "valid" && typed.count === count
      ? "say-lay"
      : wanted.startsWith(digits)
        ? `digit-${wanted.charAt(digits.length)}`
        : "delete";
  return {
    at: [at],
    also: [...DIGITS, "say-lay", "delete"],
    keys: typing,
    show: ["screen"],
    keep: ["controls"],
    dim: DARK,
  };
}

/** the theme popup: dark around it already */
export const THEMES: Guide = { at: ["themes"] };
/** skipped: where to find it again */
export const AGAIN: Guide = { at: ["tutorial"], dim: DARK };

export function guideFor(id: StepId, now: Now): Guide {
  const classic = now.look === "classic";
  /** what the last bot did */
  const show = ["card-2", "said-2", "screen"];
  switch (id) {
    case "phone":
      return { at: [], dim: DARK };
    case "host":
      return { at: ["host"], dim: DARK };
    case "bots":
      return { at: ["add-bot", "tab-lobby", "menu"], dim: DARK };
    case "match":
      return { at: ["menu-close", "start"], dim: DARK };
    case "goal":
      return { at: ["pile"], dim: DARK };
    case "loser":
    case "reported":
      return { at: ["verdict"], dim: DARK };
    case "machine":
      return { at: ["card-2"], show: ["said-2"], dim: DIMMED };
    case "say":
    case "back":
    case "last": {
      const count = STEPS.find((step) => step.id === id)?.say;
      return count ? saying(count, now) : { at: [] };
    }
    case "hit":
      // (on the classic table the stop card is hit by a click anywhere under the raised hand)
      return {
        at: classic ? ["stop"] : ["hit-Single"],
        also: classic ? ["table"] : [],
        not: ["clock", "error"],
        keys: key("s"),
        show,
        soft: ["controls"],
        dim: DIMMED,
      };
    case "report":
      return { at: ["error"], keys: key("e"), show, soft: ["controls"], dim: DIMMED };
    case "win":
      return { at: ["win"], keys: key("w"), soft: ["controls"], dim: DIMMED };
    case "new-rule":
    case "random-seen":
      // (the popup is dark around its cards already)
      return { at: ["new-cards"], with: "reveal", dim: 0.3 };
    case "read":
      return { at: ["shred-no", CARD, "rules"], show: ["reader"], then: "reader", dim: DARK };
    case "shred":
      return {
        // (once it is open it stays open: a double click would close it again)
        at: ["shred-yes", now.rule === ABSURD.id ? "shredder" : CARD, "rules"],
        show: ["rule-text"],
        keep: [CARD],
        bright: [`opened-${String(ABSURD.id)}`, "reader"],
        // (the rule has been read by then)
        close: ["shred-ask", "shred-no"],
        dim: 0.5,
      };
    case "random":
      return { at: ["add-rule", "rules"], dim: DARK };
    case "keyhole":
      return { at: ["own-rule", "rules"], dim: DARK };
    case "own": {
      // (minimal: the button of that name adds a random one)
      const add = classic ? "add-rule" : "add-own";
      const cards =
        now.green && now.red
          ? [add]
          : now.green
            ? ["pile-effect", "pick-effect"]
            : ["pile-criteria", "pick-criteria"];
      return {
        // (and the way back to them, should they ever be put away)
        at: [...cards, "own-rule", "rules"],
        also: ["cards", add],
        not: ["cards-close"],
        keys: (event) => event.key !== "Escape",
        bright: ["cards", add],
        keep: ["pile-criteria", "pile-effect", "pick-criteria", "pick-effect", add],
        // (beside the whole of it, where there is room)
        soft: ["slots", "cards"],
        dim: DARK,
      };
    }
    case "own-seen":
      return { at: ["cards-close"], keys: (event) => event.key === "Escape", bright: ["cards"], dim: DARK };
    case "settings":
      return { at: ["tab-settings", "menu"], dim: DARK };
    case "settings-seen":
      return { at: ["panel", "menu"], dim: DARK };
    case "end":
      return { at: ["leave", "menu"], dim: DARK };
  }
}
