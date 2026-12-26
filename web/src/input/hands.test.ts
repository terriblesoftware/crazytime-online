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

  it("opens from the bottom of the room, where that goes on below the square", () => {
    const low = (y: number) => ({ ...at(0.5, y), bottom: 1.07 });
    expect(handsOnMove(HANDS_CLOSED, low(0.97), true)).toEqual(HANDS_CLOSED);
    expect(handsOnMove(HANDS_CLOSED, low(1.03), true)).toEqual({ kind: "open", hit: "Single" });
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

  it("never opens straight into palm up (the count clock sits there)", () => {
    expect(handsOnMove(HANDS_CLOSED, at(0.8, 0.99), true)).toEqual(HANDS_CLOSED);
    expect(handsOnMove(HANDS_CLOSED, at(0.95, 0.97), true)).toEqual(HANDS_CLOSED);
  });

  it("reaches palm up by sliding right from an open hand, and back", () => {
    const single = handsOnMove(HANDS_CLOSED, at(0.55, 0.97), true);
    const palm = handsOnMove(single, at(0.8, 0.9), true);
    expect(palm).toEqual({ kind: "open", hit: "UpsideDown" });
    expect(handsOnMove(palm, at(0.55, 0.9), true)).toEqual({ kind: "open", hit: "Single" });
  });

  it("closes when rising above your own pile", () => {
    const open = handsOnMove(HANDS_CLOSED, at(0.5, 0.97), true);
    const pile = { closeAt: 0.76 };
    expect(handsOnMove(open, { ...at(0.5, 0.8), ...pile }, true)).toEqual({ kind: "open", hit: "Single" });
    expect(handsOnMove(open, { ...at(0.5, 0.74), ...pile }, true)).toEqual(HANDS_CLOSED);
  });

  it("hits on click unless the click is on your own pile", () => {
    const open = handsOnMove(handsOnMove(HANDS_CLOSED, at(0.55, 0.97), true), at(0.8, 0.9), true);
    expect(handsOnClick(open, false)).toEqual({ menu: HANDS_CLOSED, hit: "UpsideDown" });
    expect(handsOnClick(open, true).hit).toBeNull();
  });

  it("stays closed when hitting is impossible", () => {
    expect(handsOnMove(HANDS_CLOSED, at(0.5, 0.99), false)).toEqual(HANDS_CLOSED);
  });
});
