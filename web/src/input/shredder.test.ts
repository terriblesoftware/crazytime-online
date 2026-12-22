import { SHRED_IDLE, shredStep, type ShredEvent, type ShredState } from "$input/shredder";

function play(...events: ShredEvent[]) {
  let state: ShredState = SHRED_IDLE;
  let last: ReturnType<typeof shredStep> = { state };
  for (const event of events) {
    last = shredStep(state, event);
    state = last.state;
  }
  return last;
}

const offer = (id: number, allowed = true) => ({ type: "offer", id, from: "rack", allowed }) as const;
const confirm = { type: "confirm" } as const;
const cancel = { type: "cancel" } as const;
const rules = (...ids: number[]) => ({ type: "rules", ids }) as const;
const chewed = (id: number) => ({ type: "chewed", id }) as const;

describe("shredder", () => {
  it("asks first, then removes the rule and chews its card", () => {
    expect(play(offer(4)).state.cards).toEqual([{ id: 4, from: "rack", spot: 1, phase: "waiting" }]);
    expect(play(offer(4), confirm).outcome).toEqual({ kind: "chewing", ids: [4] });
    expect(play(offer(4), confirm, chewed(4))).toEqual({ state: SHRED_IDLE });
  });

  it("takes up to three cards side by side, middle first", () => {
    const { state } = play(offer(4), offer(5), offer(6));
    expect(state.cards.map((c) => c.spot)).toEqual([1, 0, 2]);
    expect(play(offer(4), offer(5), offer(6), offer(7)).outcome).toEqual({ kind: "refused" });
    expect(play(offer(4), offer(4)).outcome).toEqual({ kind: "refused" });
  });

  it("confirming sends every waiting card in; a card dropped while another is chewed waits", () => {
    expect(play(offer(4), offer(5), confirm).outcome).toEqual({ kind: "chewing", ids: [4, 5] });
    const late = play(offer(4), confirm, offer(5));
    expect(late.state.cards.map((c) => [c.id, c.phase])).toEqual([
      [4, "chewing"],
      [5, "waiting"],
    ]);
    // the freed spot is reused
    expect(play(offer(4), confirm, chewed(4), offer(5)).state.cards[0]?.spot).toBe(1);
  });

  it("keeping returns the waiting cards only", () => {
    const step = play(offer(4), confirm, offer(5), cancel);
    expect(step.outcome).toEqual({
      kind: "returned",
      cards: [{ id: 5, from: "rack", spot: 0, phase: "waiting" }],
    });
    expect(step.state.cards.map((c) => c.id)).toEqual([4]);
  });

  it("chews on when a card's rule is gone, but lets go of a waiting one", () => {
    const { state } = play(offer(4), offer(5), confirm, offer(6), offer(7), rules(1, 7));
    expect(state.cards.map((c) => [c.id, c.phase])).toEqual([
      [4, "chewing"],
      [5, "chewing"],
    ]);
    const same = play(offer(4)).state;
    expect(shredStep(same, rules(4)).state).toBe(same);
  });

  it("refuses cards it may not take, and ignores stray events", () => {
    expect(play(offer(1, false))).toEqual({ state: SHRED_IDLE, outcome: { kind: "refused" } });
    expect(play(confirm, cancel, chewed(3))).toEqual({ state: SHRED_IDLE });
  });
});
