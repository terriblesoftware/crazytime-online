import { describe, expect, it } from "vitest";
import type { RoundTerminationType } from "$protocol/generated/RoundTerminationType";
import { verdictView } from "$ui/verdictView";

const name = (id: number) => ["Mika", "Bo", "Cleo"][id] ?? "?";
const text = (end: RoundTerminationType) => verdictView(end, name).text;
const wrongHit = (player: number) => ({ player, reason: "InvalidHit" as const, occured: "", context: null });

describe("the verdict in words", () => {
  it("says why the last one to hit takes the cards", () => {
    expect(text({ HitPileLast: 1 })).toBe("Bo takes the cards. Bo was the last to hit the middle.");
    expect(text({ ErrorReported: { errors: [wrongHit(0), wrongHit(1)], reporter: 2 } })).toBe(
      "Bo takes the cards. Bo was the last to hit when they shouldn't have. Reported by Cleo.",
    );
    expect(text({ ErrorReported: { errors: [wrongHit(1)], reporter: 2 } })).toBe(
      "Bo takes the cards. Reported by Cleo.",
    );
  });

  it("says who should have done what when the time runs out", () => {
    const expected = { Move: { players: [1], moves: [{ CountAndLayCard: "Three" as const }] } };
    expect(text({ Timeout: { losers: [1], expected, unreported: [] } })).toBe(
      "Bo takes the cards. Bo didn't play in time. Expected Bo to say 03:00 and lay a card.",
    );
    const missed = {
      Timeout: { losers: [0, 1, 2], expected: "ReportError" as const, unreported: [wrongHit(1)] },
    };
    expect(text(missed)).toBe(
      "Mika, Bo and Cleo take the cards. Somebody made a mistake, but nobody reported it in time.",
    );
    // with the mistake itself, for which nobody in particular loses
    expect(verdictView(missed, name).errors).toEqual([{ error: wrongHit(1), loser: false }]);
  });
});
