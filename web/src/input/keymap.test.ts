import { clockEventForKey, commandForKey } from "$input/keymap";

const key = (key: string, shiftKey = false) => ({ key, shiftKey });

describe("game keys", () => {
  it("feeds the clock digits, N or T and Enter at any time", () => {
    expect(clockEventForKey(key("7"), false)).toEqual({ type: "digit", digit: "7" });
    for (const letter of ["n", "N", "t", "T"])
      expect(clockEventForKey(key(letter), false)).toEqual({ type: "phrase" });
    expect(clockEventForKey(key("Enter"), false)).toEqual({ type: "submit", lay: true });
    expect(clockEventForKey(key("Enter", true), true)).toEqual({ type: "submit", lay: false });
  });

  it("takes Backspace and Escape only while the clock is on", () => {
    expect(clockEventForKey(key("Backspace"), true)).toEqual({ type: "backspace" });
    expect(clockEventForKey(key("Escape"), true)).toEqual({ type: "off" });
    expect(clockEventForKey(key("Backspace"), false)).toBeNull();
    expect(clockEventForKey(key("Escape"), false)).toBeNull();
  });

  it("leaves the other keys to the commands", () => {
    expect(clockEventForKey(key("a"), true)).toBeNull();
    expect(commandForKey("A")).toEqual({ type: "hit", hit: "Double" });
    expect(commandForKey("F5")).toBeNull();
  });
});
