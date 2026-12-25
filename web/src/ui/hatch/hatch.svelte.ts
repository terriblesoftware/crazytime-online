import { session } from "$app/session.svelte";
import type { RuleSide } from "$ui/ruleWording";

/** a card fallen out of its slot with the other one, to become a rule */
interface Fallen {
  readonly key: number;
  readonly criteria: string;
  readonly effect: string;
}
/** how long cards take to fall, ms (as in Piles.svelte) */
const FALL_MS = 260;
/** a rule the server has not answered for by now is not coming: its cards lie on the piles again */
const ANSWER_MS = 3000;

/**
 * What the host is doing behind the hatch in the rules wall (Hatch.svelte): the two cards picked for a
 * new rule. Cards are known by their (English) text, as on the server, which has the last word
 * on whether they are free.
 */
class HatchState {
  /** the screen is in there, or on its way in or out */
  open = $state(false);
  #picked: Readonly<Record<RuleSide, string | null>> = $state.raw({ criteria: null, effect: null });
  #sent: readonly Fallen[] = $state.raw([]);
  /** on their way down */
  falling: readonly Fallen[] = $state.raw([]);
  #key = 0;

  readonly #cards = $derived.by(() => {
    const cards = session.model.lobby?.game.ruleCards;
    const texts = (list: readonly { readonly english: string }[] = []) => list.map((card) => card.english);
    return { criteria: texts(cards?.criteria), effect: texts(cards?.rules) };
  });
  readonly #inPlay = $derived(
    new Set(
      (session.model.lobby?.game.rules ?? []).flatMap((rule) => [rule.criteria.english, rule.rule.english]),
    ),
  );

  /** every card of a side there is, in play or not */
  all(side: RuleSide): readonly string[] {
    return this.#cards[side];
  }
  /** the ones on the pile, from the top down */
  pile(side: RuleSide): readonly string[] {
    return this.#cards[side].filter(
      (card) =>
        !this.#inPlay.has(card) &&
        this.#picked[side] !== card &&
        !this.#sent.some((pair) => pair[side] === card),
    );
  }
  /** the one in the slot */
  picked(side: RuleSide): string | null {
    const card = this.#picked[side];
    return card !== null && this.#inPlay.has(card) ? null : card;
  }
  pick(side: RuleSide, card: string | null): void {
    this.#picked = { ...this.#picked, [side]: card };
  }

  /** asks for a rule of the two picked cards; false without both */
  add(): boolean {
    const [criteria, effect] = [this.picked("criteria"), this.picked("effect")];
    if (criteria === null || effect === null) return false;
    session.send({ AddChosenRule: { criteria, rule: effect } });
    const pair: Fallen = { key: ++this.#key, criteria, effect };
    this.#picked = { criteria: null, effect: null };
    this.#sent = [...this.#sent, pair];
    this.falling = [...this.falling, pair];
    setTimeout(() => (this.falling = this.falling.filter((p) => p !== pair)), FALL_MS);
    setTimeout(() => (this.#sent = this.#sent.filter((p) => p !== pair)), ANSWER_MS);
    return true;
  }

  /** the wall is gone: nothing is open or picked */
  reset(): void {
    this.open = false;
    this.#picked = { criteria: null, effect: null };
  }
}

export const hatch = new HatchState();

if (import.meta.env.DEV) {
  // dev-only handle for browser automation and debugging
  (globalThis as unknown as { __hatch: HatchState }).__hatch = hatch;
}
