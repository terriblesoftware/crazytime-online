import type { Count } from "$protocol/generated/Count";
import type { InputPlayerAction } from "$protocol/generated/InputPlayerAction";
import { MAX_TYPED_DIGITS, readTypedDigits } from "$protocol/counts";

/** The digital count clock (docs/PLAN.md D47): off, or on with what has been typed so far. */
export type ClockState =
  { readonly on: false } | { readonly on: true; readonly digits: string; readonly phrase: boolean };

export type ClockEvent =
  | { readonly type: "toggle-on" }
  | { readonly type: "off" }
  | { readonly type: "digit"; readonly digit: string }
  | { readonly type: "backspace" }
  /** say "the name of this rule" instead of a time */
  | { readonly type: "phrase" }
  /** `lay`: also reveal the top card (Enter / card button); otherwise only say (Shift+Enter / megaphone) */
  | { readonly type: "submit"; readonly lay: boolean };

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
      if (!state.on || !/^[0-9]$/.test(event.digit)) return { state };
      const digits = state.phrase ? "" : state.digits;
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
  }
}

function submit(state: ClockState, lay: boolean): ClockStep {
  // the buttons double as "turn on" while the clock is off
  if (!state.on) return { state: READY };
  let count: Count | null = null;
  if (state.phrase) {
    count = "NameOfThisRule";
  } else {
    const typed = readTypedDigits(state.digits);
    if (typed.kind === "invalid") return { state, rejected: true };
    if (typed.kind === "valid") count = typed.count;
  }
  if (count === null) {
    // nothing typed: lay only, or nothing to say
    return lay ? { state: CLOCK_OFF, action: { Move: "LayCard" } } : { state, rejected: true };
  }
  return {
    state: CLOCK_OFF,
    action: { Move: lay ? { CountAndLayCard: count } : { Count: count } },
  };
}
