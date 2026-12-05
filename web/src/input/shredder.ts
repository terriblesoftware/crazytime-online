/**
 * Feeding a rule card to the shredder on the rules wall: a card offered to it (dropped in, or the
 * card in the reader when the shredder is clicked) waits at the slot for a confirmation, then is
 * chewed up, and only once it is gone is the rule removed. Refused straight away when not allowed
 * (not the host, or a built-in rule). Pure; the server still decides whether a rule can be removed.
 */
import type { CardSource } from "$input/cardDrag";

export type ShredState =
  | { readonly kind: "idle" }
  | { readonly kind: "confirm"; readonly id: number; readonly from: CardSource }
  | { readonly kind: "chewing"; readonly id: number };

export type ShredEvent =
  | { readonly type: "offer"; readonly id: number; readonly from: CardSource; readonly allowed: boolean }
  | { readonly type: "confirm" }
  | { readonly type: "cancel" }
  | { readonly type: "chewed" };

export type ShredOutcome =
  | { readonly kind: "refused" }
  /** the card goes back where it came from */
  | { readonly kind: "returned"; readonly id: number; readonly from: CardSource }
  | { readonly kind: "chewing"; readonly id: number }
  /** the card is gone: remove the rule */
  | { readonly kind: "remove"; readonly id: number };

export const SHRED_IDLE: ShredState = { kind: "idle" };

export function shredStep(
  state: ShredState,
  event: ShredEvent,
): { state: ShredState; outcome?: ShredOutcome } {
  switch (event.type) {
    case "offer":
      if (state.kind !== "idle") return { state };
      if (!event.allowed) return { state, outcome: { kind: "refused" } };
      return { state: { kind: "confirm", id: event.id, from: event.from } };
    case "confirm":
      if (state.kind !== "confirm") return { state };
      return { state: { kind: "chewing", id: state.id }, outcome: { kind: "chewing", id: state.id } };
    case "cancel":
      if (state.kind !== "confirm") return { state };
      return { state: SHRED_IDLE, outcome: { kind: "returned", id: state.id, from: state.from } };
    case "chewed":
      if (state.kind !== "chewing") return { state };
      return { state: SHRED_IDLE, outcome: { kind: "remove", id: state.id } };
  }
}
