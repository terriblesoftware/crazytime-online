/**
 * Feeding rule cards to the shredder on the rules wall. Any number of cards stand in its slot, in
 * layers, the newest in front: each somewhere along it, a little askew, as if dropped in by hand, but
 * where there is most room, so a few cards can all be seen (D127). A card offered to it (dropped in, or the card in the reader when
 * the shredder is clicked) waits in the slot for a confirmation; confirming removes the rules of all
 * the waiting cards and sends the cards in to be chewed up. The rules go right away, not once the
 * chewing is done: by then the server has long taken them out, so a shredded card never comes back.
 * They are pulled in one after the other, in the order they were dropped in (`turn`).
 * Refused straight away when not allowed (not the host, a built-in rule) or when the card is already
 * there. A waiting card whose rule goes some other way (the rules are
 * reset) goes with it. Pure; the server still decides whether a rule can be removed.
 */
import type { CardSource } from "$input/cardDrag";

export interface Lie {
  /** along the slot: 0 = its left end, 1 = its right */
  readonly x: number;
  /** how far it leans: -1 to the left .. 1 to the right */
  readonly lean: number;
  /** how deep it has sunk in: 0..1 */
  readonly depth: number;
}

export interface ShredCard {
  readonly id: number;
  readonly from: CardSource;
  /** how it stands in the slot */
  readonly lie: Lie;
  readonly phase: "waiting" | "chewing";
  /** chewing: how many cards go in before it */
  readonly turn: number;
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
  /** these cards go in, in this order: remove their rules */
  | { readonly kind: "chewing"; readonly ids: readonly number[] };

export const SHRED_IDLE: ShredState = { cards: [] };

/** scattered, but always the same for a card: 0..1, another one for each `what` */
function scatter(id: number, what: number): number {
  const n = Math.sin((id + 1) * 12.9898 + what * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

/** of so many places picked at random, the one with the most room */
const TRIES = 6;

function lieOf(id: number, cards: readonly ShredCard[]): Lie {
  const room = (x: number) => Math.min(...cards.map((c) => Math.abs(c.lie.x - x)));
  const tries = Array.from({ length: TRIES }, (_, i) => scatter(id, i));
  return {
    // (a card by itself: near the middle)
    x: cards.length === 0 ? 0.35 + scatter(id, 0) * 0.3 : tries.reduce((a, b) => (room(b) > room(a) ? b : a)),
    lean: scatter(id, TRIES) * 2 - 1,
    depth: scatter(id, TRIES + 1),
  };
}

export const isWaiting = (state: ShredState) => state.cards.some((c) => c.phase === "waiting");

export function shredStep(
  state: ShredState,
  event: ShredEvent,
): { state: ShredState; outcome?: ShredOutcome } {
  switch (event.type) {
    case "offer": {
      const { id, from, allowed } = event;
      if (!allowed || state.cards.some((c) => c.id === id)) return { state, outcome: { kind: "refused" } };
      const card: ShredCard = { id, from, lie: lieOf(id, state.cards), phase: "waiting", turn: 0 };
      return { state: { cards: [...state.cards, card] } };
    }
    case "confirm": {
      const ids = state.cards.filter((c) => c.phase === "waiting").map((c) => c.id);
      if (ids.length === 0) return { state };
      return {
        state: {
          cards: state.cards.map((c) =>
            c.phase === "waiting" ? { ...c, phase: "chewing", turn: ids.indexOf(c.id) } : c,
          ),
        },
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
