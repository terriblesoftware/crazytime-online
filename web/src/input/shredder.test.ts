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

const offer = (allowed = true) => ({ type: "offer", id: 4, from: "reader", allowed }) as const;

describe("shredder", () => {
  it("asks first, chews, and only then removes the rule", () => {
    expect(play(offer()).state).toEqual({ kind: "confirm", id: 4, from: "reader" });
    expect(play(offer(), { type: "confirm" })).toEqual({
      state: { kind: "chewing", id: 4 },
      outcome: { kind: "chewing", id: 4 },
    });
    expect(play(offer(), { type: "confirm" }, { type: "chewed" })).toEqual({
      state: SHRED_IDLE,
      outcome: { kind: "remove", id: 4 },
    });
  });

  it("keeping the card sends it back where it came from", () => {
    expect(play(offer(), { type: "cancel" }).outcome).toEqual({ kind: "returned", id: 4, from: "reader" });
  });

  it("refuses cards it may not take", () => {
    expect(play(offer(false))).toEqual({ state: SHRED_IDLE, outcome: { kind: "refused" } });
  });

  it("ignores a second card while busy, and stray events", () => {
    expect(play(offer(), { type: "confirm" }, offer()).state).toEqual({ kind: "chewing", id: 4 });
    expect(play({ type: "confirm" }, { type: "cancel" }, { type: "chewed" })).toEqual({ state: SHRED_IDLE });
  });
});
