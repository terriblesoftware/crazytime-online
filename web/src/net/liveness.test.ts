import { ANSWER_MS, checkLine, QUIET_MS, type Line } from "$net/liveness";

describe("a line's liveness", () => {
  const heard: Line = { kind: "heard", at: 1000 };
  const asked: Line = { kind: "asked", at: 1000 };

  it("asks only after some quiet", () => {
    expect(checkLine(heard, 1000 + QUIET_MS - 1)).toEqual({ kind: "fine", line: heard });
    const now = 1000 + QUIET_MS;
    expect(checkLine(heard, now)).toEqual({ kind: "ask", line: { kind: "asked", at: now } });
  });

  it("is dead when nothing answers in time", () => {
    expect(checkLine(asked, 1000 + ANSWER_MS - 1)).toEqual({ kind: "fine", line: asked });
    expect(checkLine(asked, 1000 + ANSWER_MS)).toEqual({ kind: "dead" });
  });

  it("asks at once when told to, but not twice", () => {
    expect(checkLine(heard, 1001, true).kind).toBe("ask");
    expect(checkLine(asked, 1001, true)).toEqual({ kind: "fine", line: asked });
  });

  it("starts counting again when the clock is set back", () => {
    expect(checkLine(asked, 400)).toEqual({ kind: "fine", line: { kind: "asked", at: 400 } });
  });
});
