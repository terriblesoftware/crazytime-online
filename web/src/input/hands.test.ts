import { HANDS_CLOSED, handsOnClick, handsOnMove, zoneAt } from "$input/hands";

const at = (x: number, y: number, overErrorButton = false) => ({ x, y, overErrorButton });

describe("hand menu", () => {
  it("maps zones left to right", () => {
    expect(zoneAt(0)).toBe("Double");
    expect(zoneAt(0.4)).toBe("Double");
    expect(zoneAt(0.55)).toBe("Single");
    expect(zoneAt(0.9)).toBe("UpsideDown");
  });

  it("opens only from the bottom strip", () => {
    expect(handsOnMove(HANDS_CLOSED, at(0.5, 0.9), true)).toEqual(HANDS_CLOSED);
    expect(handsOnMove(HANDS_CLOSED, at(0.5, 0.97), true)).toEqual({ kind: "open", hit: "Single" });
  });

  it("follows the pointer and closes when it rises", () => {
    const open = handsOnMove(HANDS_CLOSED, at(0.5, 0.97), true);
    expect(handsOnMove(open, at(0.1, 0.8), true)).toEqual({ kind: "open", hit: "Double" });
    expect(handsOnMove(open, at(0.5, 0.6), true)).toEqual(HANDS_CLOSED);
  });

  it("steps aside over the ERROR button", () => {
    const open = handsOnMove(HANDS_CLOSED, at(0.5, 0.97), true);
    const aside = handsOnMove(open, at(0.05, 0.9, true), true);
    expect(aside.kind).toBe("aside");
    expect(handsOnClick(aside, false).hit).toBeNull();
    expect(handsOnMove(aside, at(0.3, 0.9), true)).toEqual({ kind: "open", hit: "Double" });
  });

  it("does not open over the ERROR button", () => {
    expect(handsOnMove(HANDS_CLOSED, at(0.05, 0.98, true), true)).toEqual(HANDS_CLOSED);
  });

  it("hits on click unless the click is on your own pile", () => {
    const open = handsOnMove(HANDS_CLOSED, at(0.8, 0.97), true);
    expect(handsOnClick(open, false)).toEqual({ menu: HANDS_CLOSED, hit: "UpsideDown" });
    expect(handsOnClick(open, true).hit).toBeNull();
  });

  it("stays closed when hitting is impossible", () => {
    expect(handsOnMove(HANDS_CLOSED, at(0.5, 0.99), false)).toEqual(HANDS_CLOSED);
  });
});
