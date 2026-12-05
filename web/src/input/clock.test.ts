import { CLOCK_OFF, clockStep, type ClockEvent, type ClockState } from "$input/clock";

function play(...events: ClockEvent[]) {
  let state: ClockState = CLOCK_OFF;
  let last: ReturnType<typeof clockStep> = { state };
  for (const event of events) {
    last = clockStep(state, event);
    state = last.state;
  }
  return last;
}

const on = { type: "toggle-on" } as const;
const digit = (d: string) => ({ type: "digit", digit: d }) as const;
const enter = { type: "submit", lay: true } as const;
const sayOnly = { type: "submit", lay: false } as const;

describe("clock", () => {
  it("typing a digit switches the clock on", () => {
    expect(play(digit("1")).state).toEqual({ on: true, digits: "1", phrase: false });
    expect(play(digit("7"), enter).action).toEqual({ Move: { CountAndLayCard: "Seven" } });
  });

  it("says and lays a typed time", () => {
    expect(play(on, digit("1"), digit("2"), digit("3"), enter)).toEqual({
      state: CLOCK_OFF,
      action: { Move: { CountAndLayCard: "TwelveThirty" } },
    });
  });

  it("can say without laying", () => {
    expect(play(on, digit("7"), sayOnly).action).toEqual({ Move: { Count: "Seven" } });
  });

  it("Enter with nothing typed does nothing (laying without a word is a pile click)", () => {
    expect(play(on, enter)).toMatchObject({ rejected: true, state: { on: true, digits: "" } });
    expect(play(on, sayOnly)).toMatchObject({ rejected: true });
  });

  it("refuses unsayable times and keeps the input", () => {
    const step = play(on, digit("2"), digit("0"), enter);
    expect(step.rejected).toBe(true);
    expect(step.state).toEqual({ on: true, digits: "20", phrase: false });
  });

  it("allows representable mistakes like 13:00", () => {
    expect(play(digit("1"), digit("3"), digit("0"), enter).action).toEqual({
      Move: { CountAndLayCard: "Thirteen" },
    });
  });

  it("says the name of this rule, with or without a card", () => {
    expect(play(on, digit("4"), { type: "phrase" }, enter).action).toEqual({
      Move: { CountAndLayCard: "NameOfThisRule" },
    });
    expect(play({ type: "phrase" }, sayOnly).action).toEqual({ Move: { Count: "NameOfThisRule" } });
  });

  it("typing a digit replaces the phrase; backspace clears it", () => {
    expect(play({ type: "phrase" }, digit("5")).state).toEqual({ on: true, digits: "5", phrase: false });
    expect(play({ type: "phrase" }, { type: "backspace" }).state).toEqual({
      on: true,
      digits: "",
      phrase: false,
    });
  });

  it("caps input at four digits", () => {
    expect(play(on, digit("1"), digit("2"), digit("3"), digit("0"), digit("9"))).toMatchObject({
      rejected: true,
      state: { digits: "1230" },
    });
  });

  it("with the clock off, Enter and say-only are refused", () => {
    expect(play(enter)).toEqual({ state: CLOCK_OFF, rejected: true });
    expect(play(sayOnly)).toMatchObject({ rejected: true });
  });

  it("clicking your pile lays the card with whatever valid time is typed", () => {
    const pile = { type: "pile" } as const;
    expect(play(digit("2"), pile)).toEqual({
      state: CLOCK_OFF,
      action: { Move: { CountAndLayCard: "Two" } },
    });
    expect(play(pile)).toEqual({ state: CLOCK_OFF, action: { Move: "LayCard" } });
    // an unsayable time is dropped, the card is still laid
    expect(play(digit("2"), digit("0"), pile)).toEqual({ state: CLOCK_OFF, action: { Move: "LayCard" } });
    expect(play({ type: "phrase" }, pile).action).toEqual({ Move: { CountAndLayCard: "NameOfThisRule" } });
  });
});
