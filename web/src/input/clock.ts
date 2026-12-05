import type { Count } from "$protocol/generated/Count";
import type { InputPlayerAction } from "$protocol/generated/InputPlayerAction";
import { MAX_TYPED_DIGITS, readTypedDigits } from "$protocol/counts";

/**
 * The digital count clock (docs/PLAN.md D47): off, or on with what has been typed so far.
 * Typing a digit or N switches it on (no separate "turn on" step, user feedback 2026-12-05).
 */
export type ClockState =
  { readonly on: false } | { readonly on: true; readonly digits: string; readonly phrase: boolean };

export type ClockEvent =
  | { readonly type: "toggle-on" }
  | { readonly type: "off" }
  | { readonly type: "digit"; readonly digit: string }
  | { readonly type: "backspace" }
  /** say "the name of this rule" instead of a time */
  | { readonly type: "phrase" }
  /**
   * `lay`: also reveal the top card (Enter / card button); otherwise only say (Shift+Enter /
   * megaphone). Needs something typed: laying without a word is only a click on your pile.
   */
  | { readonly type: "submit"; readonly lay: boolean }
  /** your own pile was clicked: lay the card, saying the typed time if it is a valid one */
  | { readonly type: "pile" };

export interface ClockStep {
  readonly state: ClockState;
  /** the action to send, if the event completed one */
  readonly action?: InputPlayerAction;
  /** the event was refused (e.g. an unsayable time); the UI should shake */
  readonly rejected?: boolean;
}

export const CLOCK_OFF: ClockState = { on: false };
const READY: ClockState = { on: true, digits: "", phrase: false };

export function clockStep(state: ClockState, event: ClockEvent): ClockStep {
  switch (event.type) {
    case "toggle-on":
      return { state: state.on ? state : READY };
    case "off":
      return { state: CLOCK_OFF };
    case "digit": {
      if (!/^[0-9]$/.test(event.digit)) return { state };
      const digits = !state.on || state.phrase ? "" : state.digits;
      if (digits.length >= MAX_TYPED_DIGITS) return { state, rejected: true };
      return { state: { on: true, digits: digits + event.digit, phrase: false } };
    }
    case "backspace":
      if (!state.on) return { state };
      return { state: state.phrase ? READY : { ...state, digits: state.digits.slice(0, -1) } };
    case "phrase":
      return { state: { on: true, digits: "", phrase: true } };
    case "submit":
      return submit(state, event.lay);
    case "pile": {
      const said = submit(state, true);
      // nothing sayable typed: just lay the card
      return said.action ? said : { state: CLOCK_OFF, action: { Move: "LayCard" } };
    }
  }
}

function submit(state: ClockState, lay: boolean): ClockStep {
  // with the clock off there is nothing to say (laying without a word is a pile click)
  if (!state.on) return { state, rejected: true };
  let count: Count | null = null;
  if (state.phrase) {
    count = "NameOfThisRule";
  } else {
    const typed = readTypedDigits(state.digits);
    if (typed.kind === "invalid") return { state, rejected: true };
    if (typed.kind === "valid") count = typed.count;
  }
  // nothing typed: nothing to say (laying without a word is a pile click)
  if (count === null) return { state, rejected: true };
  return {
    state: CLOCK_OFF,
    action: { Move: lay ? { CountAndLayCard: count } : { Count: count } },
  };
}
