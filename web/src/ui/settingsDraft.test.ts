import type { LobbySettings } from "$protocol/generated/LobbySettings";
import { fromDraft, type SettingsDraft } from "$ui/settingsDraft";

const current: LobbySettings = {
  max_players: 10,
  n_cards_per_player: 7,
  max_cards_picked_up_when_losing: { Finite: 5 },
  cards_removed_at_correct_error_report: 0,
  expected_error_reaction_time: 2000,
  action_timeout_rate: 10000,
  auto_start_round: 3000,
  auto_start_match: null,
  match_log: true,
};
const draft: SettingsDraft = {
  maxPlayers: 8,
  cards: "6",
  pickupUnlimited: false,
  pickup: 4,
  reward: 1,
  reaction: 1.5,
  timeout: 12,
  autoRound: "2,5",
  autoMatch: "",
  log: false,
};

describe("the settings form", () => {
  it("sends what was typed (seconds become milliseconds)", () => {
    expect(fromDraft(draft, current)).toEqual({
      max_players: 8,
      n_cards_per_player: 6,
      max_cards_picked_up_when_losing: { Finite: 4 },
      cards_removed_at_correct_error_report: 1,
      expected_error_reaction_time: 1500,
      action_timeout_rate: 12000,
      auto_start_round: 2500,
      auto_start_match: null,
      match_log: false,
    });
  });

  it("keeps the current value for anything that is not a number", () => {
    const typo = { ...draft, cards: "six", autoRound: "soon", timeout: Number.NaN };
    const sent = fromDraft(typo, current);
    // not "the whole deck", not "off"
    expect(sent.n_cards_per_player).toBe(7);
    expect(sent.auto_start_round).toBe(3000);
    expect(sent.action_timeout_rate).toBe(10000);
  });

  it("reads a blank box as none", () => {
    const sent = fromDraft({ ...draft, cards: " ", autoRound: "" }, current);
    expect(sent.n_cards_per_player).toBeNull();
    expect(sent.auto_start_round).toBeNull();
  });
});
