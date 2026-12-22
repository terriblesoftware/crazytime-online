import { describe, expect, it } from "vitest";
import type { ActionError } from "$protocol/generated/ActionError";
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
      { label: "Expected", text: "Bo or Cleo to hit with both hands" },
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

  it("covers the other endings", () => {
    expect(verdictRows({ Timeout: [0, 2] }, name).title).toBe("Mika and Cleo take the cards");
    expect(verdictRows({ HitPileLast: 2 }, name).rows).toHaveLength(1);
    expect(verdictRows({ Voided: { player_left: 1 } }, name).title).toBe("Round voided");
  });
});
