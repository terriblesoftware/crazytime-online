import { describe, expect, it } from "vitest";
import type { BotLevel } from "$protocol/generated/BotLevel";
import { botLevel, levelAt, levelByKey, placeOf } from "$ui/botLevels";

describe("the bots' levels", () => {
  it("are halves from 1 to 5, and ∞", () => {
    expect([0, 1, 2.74, 3.66, 5, 5.4].map(levelAt)).toEqual([1, 1, 2.5, 3.5, 5, 5]);
    expect([5.5, 6, 9].map(levelAt)).toEqual(["Infinite", "Infinite", "Infinite"]);
    expect([1, 4.5, "Infinite"].map((level) => botLevel(level as BotLevel))).toEqual(["1.0", "4.5", "∞"]);
  });

  it("are where they are on the scale", () => {
    for (let halves = 2; halves <= 10; halves++) expect(levelAt(placeOf(halves / 2))).toBe(halves / 2);
    expect(levelAt(placeOf("Infinite"))).toBe("Infinite");
  });

  it("can all be reached with the arrow keys, both ways", () => {
    const seen: BotLevel[] = [1];
    while (seen.at(-1) !== "Infinite" && seen.length < 100)
      seen.push(levelByKey(seen.at(-1) ?? 1, "ArrowRight") ?? 1);
    expect(seen).toHaveLength(10);
    const back: BotLevel[] = ["Infinite"];
    while (back.at(-1) !== 1 && back.length < 100) back.push(levelByKey(back.at(-1) ?? 1, "ArrowLeft") ?? 1);
    expect(back.reverse()).toEqual(seen);
  });

  it("stop at the ends, and larger steps stop at 5 first", () => {
    expect(levelByKey(1, "ArrowLeft")).toBe(1);
    expect(levelByKey("Infinite", "ArrowRight")).toBe("Infinite");
    expect(levelByKey(4.5, "PageUp")).toBe(5);
    expect(levelByKey(5, "PageUp")).toBe("Infinite");
    expect(levelByKey("Infinite", "PageDown")).toBe(5);
    expect(levelByKey(3, "x")).toBeNull();
  });

  it("go on from in between to the next half", () => {
    expect(levelByKey(1.8, "ArrowRight")).toBe(2);
    expect(levelByKey(1.8, "ArrowLeft")).toBe(1.5);
  });
});
