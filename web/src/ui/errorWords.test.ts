import { describe, expect, it } from "vitest";
import { countOf } from "$protocol/counts";
import { expectedWords } from "$ui/errorWords";

/** every time but 5 o'clock (the chaos rules) */
const times = Array.from({ length: 24 }, (_, i) => countOf(1 + Math.floor(i / 2), i % 2 === 1))
  .filter((count) => count !== null)
  .filter((count) => count !== "Five");
const name = () => "Bo";

describe("what was expected, in words", () => {
  it("names the one time that was not allowed, and whether a card goes with it", () => {
    const laid = times.map((count) => ({ CountAndLayCard: count }));
    expect(expectedWords({ Move: { players: [1], moves: laid } }, name)).toBe(
      "Bo to say any time except 05:00 (and lay a card)",
    );
    const only = times.map((count) => ({ Count: count }));
    expect(expectedWords({ Move: { players: [1], moves: only } }, name)).toBe(
      "Bo to say any time except 05:00 without laying",
    );
  });
});
