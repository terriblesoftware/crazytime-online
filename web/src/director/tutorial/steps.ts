import type { ClientMessage } from "$protocol/generated/ClientMessage";
import type { RuleInfo } from "$protocol/generated/RuleInfo";
import { STEPS, type Sight, type Step, type StepId, type Timed } from "$director/tutorial/script";

/**
 * Where the tutorial is: a step waits for its one thing, then what follows plays out, then the
 * next step waits. Pure.
 */
export type TutorialState =
  | { readonly kind: "off" }
  | { readonly kind: "waiting"; readonly step: StepId }
  /** what the step (or a part's start) set off is playing: nothing can be done meanwhile */
  | { readonly kind: "playing"; readonly then: StepId | null };

export const TUTORIAL_OFF: TutorialState = { kind: "off" };

export type TutorialEvent =
  | { readonly type: "begin"; readonly step: StepId; readonly first?: readonly Timed[] }
  | { readonly type: "next" }
  | {
      readonly type: "sent";
      readonly message: ClientMessage;
      readonly rules: readonly RuleInfo[];
      readonly name: string | null;
      readonly players: number;
    }
  | { readonly type: "seen"; readonly what: Sight }
  /** everything that was playing has been played */
  | { readonly type: "played" }
  | { readonly type: "stop" };

export interface TutorialMove {
  readonly state: TutorialState;
  /** to be played now, in order */
  readonly play: readonly Timed[];
  /** you sent something, but not what the step asks for */
  readonly refused: boolean;
}

export function stepOf(id: StepId): Step {
  const step = STEPS.find((s) => s.id === id);
  if (!step) throw new Error(`no tutorial step ${id}`);
  return step;
}

const after = (id: StepId): StepId | null => STEPS[STEPS.findIndex((s) => s.id === id) + 1]?.id ?? null;

const wait = (step: StepId | null): TutorialState =>
  step === null ? TUTORIAL_OFF : { kind: "waiting", step };

export function tutorialStep(state: TutorialState, event: TutorialEvent): TutorialMove {
  const stay: TutorialMove = { state, play: [], refused: false };
  switch (event.type) {
    case "stop":
      return { ...stay, state: TUTORIAL_OFF };
    case "begin": {
      const first = event.first ?? [];
      return first.length > 0
        ? { ...stay, state: { kind: "playing", then: event.step }, play: first }
        : { ...stay, state: wait(event.step) };
    }
    case "played":
      return state.kind === "playing" ? { ...stay, state: wait(state.then) } : stay;
    case "next":
    case "sent":
    case "seen": {
      if (state.kind !== "waiting") return stay;
      const step = stepOf(state.step);
      const done =
        (event.type === "next" && step.wait.kind === "next") ||
        (event.type === "seen" && step.wait.kind === "see" && step.wait.what === event.what) ||
        (event.type === "sent" && step.wait.kind === "send" && step.wait.right(event.message));
      if (!done) return { ...stay, refused: event.type === "sent" };
      const context =
        event.type === "sent"
          ? { sent: event.message, rules: event.rules, name: event.name, players: event.players }
          : { sent: null, rules: [], name: null, players: 0 };
      const play = step.answer?.(context) ?? [];
      const then = step.again?.(context) ? step.id : after(step.id);
      return play.length > 0
        ? { state: { kind: "playing", then }, play, refused: false }
        : { state: wait(then), play, refused: false };
    }
  }
}
