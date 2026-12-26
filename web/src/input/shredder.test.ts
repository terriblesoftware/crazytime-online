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
    expect(play(offer(4)).state.cards).toMatchObject([{ id: 4, from: "rack", phase: "waiting" }]);
    expect(play(offer(4), confirm).outcome).toEqual({ kind: "chewing", ids: [4] });
    expect(play(offer(4), confirm, chewed(4))).toEqual({ state: SHRED_IDLE });
  });

  it("takes any number of cards, the newest last, but none twice", () => {
    const ids = Array.from({ length: 50 }, (_, i) => i + 2);
    const { state } = play(...ids.map((id) => offer(id)));
    expect(state.cards.map((c) => c.id)).toEqual(ids);
    expect(play(offer(4), offer(4)).outcome).toEqual({ kind: "refused" });
  });

  it("they stand all along the slot, and a few can always be told apart", () => {
    for (let first = 2; first < 80; first++) {
      const one = play(offer(first)).state.cards[0]?.lie.x ?? 0;
      expect(Math.abs(one - 0.5)).toBeLessThanOrEqual(0.15);
      const xs = play(offer(first), offer(first + 1), offer(first + 2)).state.cards.map((c) => c.lie.x);
      const [a = 0, b = 0, c = 0] = xs.sort((x, y) => x - y);
      expect(Math.min(b - a, c - b)).toBeGreaterThan(0.08);
    }
    const many = play(...Array.from({ length: 40 }, (_, i) => offer(i + 2))).state.cards.map((c) => c.lie);
    for (const { x, lean, depth } of many) {
      expect(x >= 0 && x <= 1 && Math.abs(lean) <= 1 && depth >= 0 && depth <= 1).toBe(true);
    }
    expect(Math.min(...many.map((l) => l.x))).toBeLessThan(0.1);
    expect(Math.max(...many.map((l) => l.x))).toBeGreaterThan(0.9);
  });

  it("a card stays where it stands", () => {
    const [before] = play(offer(4)).state.cards;
    const [after] = play(offer(4), offer(5), confirm, offer(6)).state.cards;
    expect(after?.lie).toEqual(before?.lie);
  });

  it("confirming sends every waiting card in; a card dropped while another is chewed waits", () => {
    expect(play(offer(4), offer(5), confirm).outcome).toEqual({ kind: "chewing", ids: [4, 5] });
    expect(play(offer(4), offer(5), confirm).state.cards.map((c) => c.turn)).toEqual([0, 1]);
    const late = play(offer(4), confirm, offer(5));
    expect(late.state.cards.map((c) => [c.id, c.phase])).toEqual([
      [4, "chewing"],
      [5, "waiting"],
    ]);
  });

  it("keeping returns the waiting cards only", () => {
    const step = play(offer(4), confirm, offer(5), cancel);
    expect(step.outcome).toMatchObject({
      kind: "returned",
      cards: [{ id: 5, from: "rack", phase: "waiting" }],
    });
    expect(step.state.cards.map((c) => c.id)).toEqual([4]);
  });

  it("chews on when a card's rule is gone, but lets go of a waiting one", () => {
    const { state } = play(offer(4), offer(5), confirm, offer(6), offer(7), rules(1, 7));
    expect(state.cards.map((c) => [c.id, c.phase])).toEqual([
      [4, "chewing"],
      [5, "chewing"],
      [7, "waiting"],
    ]);
    const same = play(offer(4)).state;
    expect(shredStep(same, rules(4)).state).toBe(same);
  });

  it("refuses cards it may not take, and ignores stray events", () => {
    expect(play(offer(1, false))).toEqual({ state: SHRED_IDLE, outcome: { kind: "refused" } });
    expect(play(confirm, cancel, chewed(3))).toEqual({ state: SHRED_IDLE });
  });
});
