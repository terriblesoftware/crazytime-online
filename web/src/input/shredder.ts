/**
 * Feeding rule cards to the shredder on the rules wall. Its slot is wide: up to three cards fit
 * side by side, each in a free spot. A card offered to it (dropped in, or the card in the reader when
 * the shredder is clicked) waits in the slot for a confirmation; confirming removes the rules of all
 * the waiting cards and sends the cards in to be chewed up. The rules go right away, not once the
 * chewing is done: by then the server has long taken them out, so a shredded card never comes back.
 * Refused straight away when not allowed (not the host, a built-in rule), when the card is already
 * there, or when the slot is full. A waiting card whose rule goes some other way (the rules are
 * reset) goes with it. Pure; the server still decides whether a rule can be removed.
 */
import type { CardSource } from "$input/cardDrag";

export const SHRED_SPOTS = 3;

export interface ShredCard {
  readonly id: number;
  readonly from: CardSource;
  /** where in the slot it sits: 0..SHRED_SPOTS-1, left to right */
  readonly spot: number;
  readonly phase: "waiting" | "chewing";
}

export interface ShredState {
  readonly cards: readonly ShredCard[];
}

export type ShredEvent =
  | { readonly type: "offer"; readonly id: number; readonly from: CardSource; readonly allowed: boolean }
  | { readonly type: "confirm" }
  | { readonly type: "cancel" }
  | { readonly type: "chewed"; readonly id: number }
  /** the rules in play changed */
  | { readonly type: "rules"; readonly ids: readonly number[] };

export type ShredOutcome =
  | { readonly kind: "refused" }
  /** the waiting cards go back where they came from */
  | { readonly kind: "returned"; readonly cards: readonly ShredCard[] }
  /** these cards go in: remove their rules */
  | { readonly kind: "chewing"; readonly ids: readonly number[] };

export const SHRED_IDLE: ShredState = { cards: [] };

/** the middle first, then the sides */
const SPOT_ORDER = [1, 0, 2] as const;

export const isWaiting = (state: ShredState) => state.cards.some((c) => c.phase === "waiting");

export function shredStep(
  state: ShredState,
  event: ShredEvent,
): { state: ShredState; outcome?: ShredOutcome } {
  switch (event.type) {
    case "offer": {
      const spot = SPOT_ORDER.find((s) => !state.cards.some((c) => c.spot === s));
      if (!event.allowed || spot === undefined || state.cards.some((c) => c.id === event.id))
        return { state, outcome: { kind: "refused" } };
      return {
        state: { cards: [...state.cards, { id: event.id, from: event.from, spot, phase: "waiting" }] },
      };
    }
    case "confirm": {
      const ids = state.cards.filter((c) => c.phase === "waiting").map((c) => c.id);
      if (ids.length === 0) return { state };
      return {
        state: { cards: state.cards.map((c) => (c.phase === "waiting" ? { ...c, phase: "chewing" } : c)) },
        outcome: { kind: "chewing", ids },
      };
    }
    case "cancel": {
      const waiting = state.cards.filter((c) => c.phase === "waiting");
      if (waiting.length === 0) return { state };
      return {
        state: { cards: state.cards.filter((c) => c.phase !== "waiting") },
        outcome: { kind: "returned", cards: waiting },
      };
    }
    case "chewed": {
      const card = state.cards.find((c) => c.id === event.id && c.phase === "chewing");
      if (!card) return { state };
      return { state: { cards: state.cards.filter((c) => c !== card) } };
    }
    case "rules": {
      const cards = state.cards.filter((c) => c.phase === "chewing" || event.ids.includes(c.id));
      return { state: cards.length === state.cards.length ? state : { cards } };
    }
  }
}
