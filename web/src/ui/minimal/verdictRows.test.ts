import { describe, expect, it } from "vitest";
import type { ActionError } from "$protocol/generated/ActionError";
import type { ExpectedAction } from "$protocol/generated/ExpectedAction";
import type { PlayerMove } from "$protocol/generated/PlayerMove";
import { verdictRows } from "$ui/minimal/verdictRows";

const name = (id: number) => ["Mika", "Bo", "Cleo"][id] ?? "?";
const error = (player: number, reason: ActionError["reason"], context: ActionError["context"] = null) =>
  ({ player, reason, occured: "", context }) satisfies ActionError;

describe("the result panel", () => {
  it("names the reason, what was expected and who reported it, from the server's judging", () => {
    const wrong = error(1, "InvalidHitType", {
      action: { Hit: "Single" },
      action_number: 4,
      expected: { Hit: { players: [1, 2], hit_type: "Double" } },
      causes: [],
    });
    const view = verdictRows({ ErrorReported: { errors: [wrong], reporter: 2 } }, name);
    expect(view.title).toBe("Bo takes the cards");
    expect(view.rows).toEqual([
      { label: "Reason", text: "Hit with the wrong hand", note: "Hit with one hand" },
      { label: "Expected", text: "Bo and Cleo to hit with both hands" },
      { label: "Reported by", text: "Cleo" },
    ]);
    expect(view.others).toBe(0);
  });

  it("shows the loser's last mistake and counts the others", () => {
    const errors = [error(0, "MoveOutOfTurn"), error(1, "InvalidHit"), error(1, "InvalidMove")];
    const view = verdictRows({ ErrorReported: { errors, reporter: 0 } }, name);
    expect(view.title).toBe("Bo takes the cards");
    expect(view.rows[0]?.text).toBe("Said or played the wrong thing");
    expect(view.others).toBe(2);
  });

  it("says who was the last of several to hit wrongly", () => {
    const reasonOf = (...errors: ActionError[]) =>
      verdictRows({ ErrorReported: { errors, reporter: 0 } }, name).rows[0]?.text;
    expect(reasonOf(error(1, "InvalidHit"), error(2, "InvalidHit"))).toBe(
      "Last to hit when they shouldn't have",
    );
    expect(reasonOf(error(1, "InvalidHitType"), error(2, "InvalidHitType"))).toBe(
      "Last to hit with the wrong hand",
    );
    // the same player twice, or another mistake before it, is not "last"
    expect(reasonOf(error(2, "InvalidHit"), error(2, "InvalidHit"))).toBe("Hit when they shouldn't have");
    expect(reasonOf(error(1, "InvalidMove"), error(2, "InvalidHit"))).toBe("Hit when they shouldn't have");
    // late, when nobody should have hit; but where a hit was wanted, it only came too late
    const context = (expected: ExpectedAction): ActionError["context"] => ({
      action: { Hit: "Single" },
      action_number: 1,
      expected,
      causes: [],
    });
    const late = error(2, "HitAfterError", context("ReportError"));
    const unasked = error(1, "InvalidHit", context({ Move: { players: [0], moves: [] } }));
    const again = error(1, "HitAgain", context({ Hit: { players: [2], hit_type: "Single" } }));
    expect(reasonOf(unasked, late)).toBe("Last to hit when they shouldn't have");
    expect(reasonOf(again, late)).toBe("Hit instead of reporting a mistake");
    expect(reasonOf(again)).toBe("Hit more than once");
    expect(verdictRows({ HitPileLast: 2 }, name).rows.map((row) => row.text)).toEqual([
      "Last to hit the middle",
    ]);
  });

  it("tells a card from a call when it was time to hit", () => {
    const reasonOf = (move: PlayerMove) =>
      verdictRows(
        {
          ErrorReported: {
            errors: [
              error(1, "MoveInsteadOfHit", {
                action: { Move: move },
                action_number: 1,
                expected: { Hit: { players: [0], hit_type: "Single" } },
                causes: [],
              }),
            ],
            reporter: 0,
          },
        },
        name,
      ).rows[0]?.text;
    expect(reasonOf({ Count: "Two" })).toBe("Said something when it was time to hit");
    expect(reasonOf({ LayCard: { clock: "Sun", time: "Two" } })).toBe("Laid a card when it was time to hit");
  });

  it("says who should have done what when the time runs out", () => {
    const move = { Move: { players: [1], moves: [{ CountAndLayCard: "Three" as const }] } };
    const one = verdictRows({ Timeout: { losers: [1], expected: move, unreported: [] } }, name);
    expect(one.title).toBe("Bo takes the cards");
    expect(one.rows.map((row) => row.text)).toEqual([
      "Didn't play in time",
      "Bo to say 03:00 and lay a card",
    ]);
    const hit = { Hit: { players: [0, 2], hit_type: "Single" as const } };
    const two = verdictRows({ Timeout: { losers: [0, 2], expected: hit, unreported: [] } }, name);
    expect(two.title).toBe("Mika and Cleo take the cards");
    expect(two.rows.map((row) => row.text)).toEqual([
      "Didn't hit the middle in time",
      "Mika and Cleo to hit with one hand",
    ]);
  });

  it("tells what the mistake was that nobody reported, the first of them", () => {
    const first = error(1, "InvalidMove", {
      action: { Move: { Count: "Two" } },
      action_number: 3,
      expected: { Move: { players: [1], moves: [{ CountAndLayCard: "Three" }] } },
      causes: [],
    });
    const unreported = [first, error(2, "MoveAfterError")];
    const view = verdictRows({ Timeout: { losers: [0, 1, 2], expected: "ReportError", unreported } }, name);
    expect(view.title).toBe("Mika, Bo and Cleo take the cards");
    expect(view.rows).toEqual([
      { label: "Reason", text: "Somebody made a mistake, but nobody reported it in time" },
      {
        label: "Mistake",
        text: "Bo said or played the wrong thing",
        note: "Said 02:00 without laying a card",
      },
      { label: "Expected", text: "Bo to say 03:00 and lay a card" },
    ]);
    expect(view.others).toBe(1);
  });

  it("covers the other endings", () => {
    expect(verdictRows({ Voided: { player_left: 1 } }, name).title).toBe("Round voided");
  });
});
