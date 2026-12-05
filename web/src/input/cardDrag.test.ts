import { DRAG_IDLE, cardDragStep, type CardDragEvent, type CardDragState } from "$input/cardDrag";

function play(...events: CardDragEvent[]) {
  let state: CardDragState = DRAG_IDLE;
  let last: ReturnType<typeof cardDragStep> = { state };
  for (const event of events) {
    last = cardDragStep(state, event);
    state = last.state;
  }
  return last;
}

const down = { type: "down", id: 3, from: "rack", x: 100, y: 100, grabX: 20, grabY: 30 } as const;
const move = (x: number, y: number, over: "reader" | "shredder" | null = null) =>
  ({ type: "move", x, y, over }) as const;

describe("card drag", () => {
  it("a press that barely moves is a click", () => {
    expect(play(down, move(102, 101), { type: "up", over: null })).toEqual({
      state: DRAG_IDLE,
      outcome: { kind: "click", id: 3, from: "rack" },
    });
  });

  it("moving past the slop lifts the card, which follows the pointer", () => {
    const { state } = play(down, move(120, 140, "reader"));
    expect(state).toEqual({
      kind: "dragging",
      id: 3,
      from: "rack",
      x: 120,
      y: 140,
      grabX: 20,
      grabY: 30,
      over: "reader",
    });
  });

  it("letting go reports the target under the pointer", () => {
    expect(
      play(down, move(120, 140), move(200, 300, "shredder"), { type: "up", over: "shredder" }).outcome,
    ).toEqual({
      kind: "drop",
      id: 3,
      from: "rack",
      target: "shredder",
    });
    expect(play(down, move(150, 150), { type: "up", over: null }).outcome).toMatchObject({
      kind: "drop",
      target: null,
    });
  });

  it("cancel and stray events do nothing", () => {
    expect(play(down, move(150, 150), { type: "cancel" })).toEqual({ state: DRAG_IDLE });
    expect(play(move(1, 1), { type: "up", over: null })).toEqual({ state: DRAG_IDLE });
  });
});
