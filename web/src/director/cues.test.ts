import type { ServerMessage } from "$protocol/generated/ServerMessage";
import { cuesFor } from "$director/cues";
import { initialModel, type Model } from "$model/model";
import { reduce } from "$model/reduce";

const card = { clock: "Atomic", time: "Five" } as const;

function cues(model: Model, message: ServerMessage) {
  return cuesFor(model, message, reduce(model, message));
}

const action = (type: unknown): ServerMessage =>
  ({ ActionPerformed: { player_id: 2, time: "2026-01-01T00:00:00Z", type } }) as ServerMessage;

describe("cuesFor", () => {
  it("turns actions into presentation cues", () => {
    expect(cues(initialModel, action({ Move: { CountAndLayCard: { card, count: "Five" } } }))).toEqual([
      { kind: "reveal", player: 2, card, said: "Five" },
    ]);
    expect(cues(initialModel, action({ Move: { LayCard: card } }))).toEqual([
      { kind: "reveal", player: 2, card, said: null },
    ]);
    expect(cues(initialModel, action({ Move: { Count: "NameOfThisRule" } }))).toEqual([
      { kind: "say", player: 2, said: "NameOfThisRule" },
    ]);
    expect(cues(initialModel, action({ Hit: "Double" }))).toEqual([
      { kind: "hit", player: 2, hit: "Double" },
    ]);
    expect(cues(initialModel, action("ReportError"))).toEqual([{ kind: "report", player: 2 }]);
  });

  it("announces new rules once", () => {
    const rule = { id: 4, rule: { english: "r" }, criteria: { english: "c" } };
    const settings = {
      expected_error_reaction_time: 2000,
      cards_removed_at_correct_error_report: 0,
      max_cards_picked_up_when_losing: "Unlimited",
      n_cards_per_player: null,
      action_timeout_rate: 10000,
      auto_start_match: null,
      auto_start_round: null,
      match_log: true,
    } as const;
    const withGame = reduce(initialModel, {
      ConnectedToLobby: {
        you: 0,
        lobby_code: "K9H3MX",
        players: [],
        host: 0,
        takes_reports: false,
        settings: { ...settings, max_players: 12 },
        game: {
          settings,
          current_match: null,
          last_match_winner: null,
          active_rules: [],
          rule_cards: { criteria: [], rules: [] },
          auto_start_paused: false,
          next_match_at: null,
        },
      },
    });
    expect(cues(withGame, { RuleAdded: rule })).toEqual([{ kind: "rule-added", rule }]);
    const known = reduce(withGame, { RuleAdded: rule });
    expect(cues(known, { RuleAdded: rule })).toEqual([]);
  });

  it("has no cues for bookkeeping messages", () => {
    expect(cuesFor(initialModel, "ServerClosed", initialModel)).toEqual([]);
    expect(cues(initialModel, { HostChanged: 1 })).toEqual([]);
    // (nor for what a newer server says and this page does not know)
    expect(cues(initialModel, "Fireworks" as unknown as ServerMessage)).toEqual([]);
  });
});
