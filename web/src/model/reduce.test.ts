import type { Card } from "$protocol/generated/Card";
import type { LobbyInfo } from "$protocol/generated/LobbyInfo";
import type { ServerMessage } from "$protocol/generated/ServerMessage";
import { initialModel, playerName, type Model } from "$model/model";
import { reduce } from "$model/reduce";

const settings = {
  max_players: 12,
  expected_error_reaction_time: 2000,
  cards_removed_at_correct_error_report: 0,
  max_cards_picked_up_when_losing: { Finite: 5 },
  n_cards_per_player: null,
  action_timeout_rate: 10000,
  auto_start_match: 10000,
  auto_start_round: 3000,
  match_log: true,
} as const;

function snapshot(players = 3): LobbyInfo {
  return {
    you: 0,
    lobby_code: "K9H3MX",
    players: Array.from({ length: players }, (_, id) => ({
      id,
      name: `Player #${id + 1}`,
      online: true,
      bot: null,
      skin: { Human: { tone: 1, accessory: null } },
      spectating: false,
    })),
    host: 0,
    takes_reports: true,
    settings,
    game: {
      settings,
      active_rules: [],
      rule_cards: { criteria: [], rules: [] },
      last_match_winner: null,
      auto_start_paused: false,
      next_match_at: null,
      current_match: {
        players: Array.from({ length: players }, (_, id) => ({ id, n_cards: 7 })),
        n_cards_in_pool: 63 - players * 7,
        current_round: null,
        next_round_at: null,
      },
    },
  };
}

const card: Card = { clock: "Sun", time: "Three" };
const say = (player: number, count = "One" as const): ServerMessage => ({
  ActionPerformed: {
    player_id: player,
    time: "2026-01-01T00:00:00Z",
    type: { Move: { CountAndLayCard: { card, count } } },
  },
});

function run(...messages: ServerMessage[]): Model {
  return messages.reduce(reduce, initialModel);
}

function totalCards(model: Model): number {
  const m = model.lobby?.game.match;
  if (!m) throw new Error("no match");
  const hands = m.seats.reduce((sum, seat) => sum + seat.hidden, 0);
  const revealed = Object.values(m.round?.revealed ?? {}).reduce((sum, cards) => sum + cards.length, 0);
  return hands + revealed + m.pool;
}

const roundStarted: ServerMessage = {
  RoundStarted: {
    starting_player: 0,
    started_at: "2026-01-01T00:00:00Z",
    player_actions: [],
    revealed_card_stacks: {},
  },
};

describe("reduce", () => {
  it("loads the snapshot", () => {
    const model = run({ ConnectedToLobby: snapshot() });
    expect(model.lobby?.code).toBe("K9H3MX");
    expect(model.lobby?.game.match?.seats.map((s) => s.hidden)).toEqual([7, 7, 7]);
    expect(totalCards(model)).toBe(63);
  });

  it("projects reveals and a pickup while conserving cards", () => {
    const model = run(
      { ConnectedToLobby: snapshot() },
      roundStarted,
      say(0),
      say(1),
      say(2),
      say(0),
      { RoundEnded: { HitPileLast: 1 } },
      { PlayerPickedUpRevealedCards: { player_id: 1, n_cards: 4 } },
    );
    const m = model.lobby?.game.match;
    expect(m?.round).toBeNull();
    expect(m?.seats.map((s) => s.hidden)).toEqual([5, 10, 6]);
    expect(totalCards(model)).toBe(63);
  });

  it("splits a timeout between several losers", () => {
    const model = run(
      { ConnectedToLobby: snapshot() },
      roundStarted,
      say(0),
      say(1),
      say(2),
      { RoundEnded: { Timeout: { losers: [0, 2], expected: "ReportError", unreported: [] } } },
      { PlayerPickedUpRevealedCards: { player_id: 0, n_cards: 2 } },
      { PlayerPickedUpRevealedCards: { player_id: 2, n_cards: 1 } },
    );
    expect(model.lobby?.game.match?.seats.map((s) => s.hidden)).toEqual([8, 6, 7]);
    expect(totalCards(model)).toBe(63);
  });

  it("takes a whole set of rules in place of its own", () => {
    const rule = (id: number, text: string) => ({
      id,
      criteria: { english: `when ${text}` },
      rule: { english: `then ${text}` },
    });
    const model = run(
      { ConnectedToLobby: snapshot() },
      { RuleAdded: rule(5, "a") },
      { RulesReplaced: [rule(0, "b"), rule(6, "c")] },
    );
    expect(model.lobby?.game.rules.map((r) => r.id)).toEqual([0, 6]);
  });

  it("rewards a correct report", () => {
    const model = run(
      { ConnectedToLobby: snapshot() },
      roundStarted,
      say(0),
      { RoundEnded: { ErrorReported: { reporter: 2, errors: [] } } },
      { PlayerGotRidOfCardsToPool: { player_id: 2, n_cards: 2 } },
      { PlayerPickedUpRevealedCards: { player_id: 0, n_cards: 1 } },
    );
    expect(model.lobby?.game.match?.seats.map((s) => s.hidden)).toEqual([7, 7, 5]);
    expect(totalCards(model)).toBe(63);
  });

  it("voids the round when a seated player leaves", () => {
    const model = run(
      { ConnectedToLobby: snapshot(4) },
      roundStarted,
      say(0),
      say(1),
      say(2),
      say(3),
      { PlayerLeft: { player_id: 3, reason: "Left" } },
      { RoundEnded: { Voided: { player_left: 3 } } },
    );
    const m = model.lobby?.game.match;
    expect(m?.seats.map((s) => [s.id, s.hidden])).toEqual([
      [0, 7],
      [1, 7],
      [2, 7],
    ]);
    expect(model.lobby?.players.map((p) => p.id)).toEqual([0, 1, 2]);
    expect(totalCards(model)).toBe(63);
  });

  it("a player who starts watching gives up their seat, and stays in the lobby", () => {
    const model = run(
      { ConnectedToLobby: snapshot(4) },
      roundStarted,
      say(0),
      say(1),
      say(2),
      say(3),
      { SpectatingChanged: { player_id: 3, spectating: true } },
      { RoundEnded: { Voided: { player_left: 3 } } },
    );
    expect(model.lobby?.game.match?.seats.map((s) => s.id)).toEqual([0, 1, 2]);
    expect(model.lobby?.players.map((p) => [p.id, p.spectating])).toEqual([
      [0, false],
      [1, false],
      [2, false],
      [3, true],
    ]);
    expect(totalCards(model)).toBe(63);
    // playing again changes nothing in the running match (they are dealt in next match)
    const again = reduce(model, { SpectatingChanged: { player_id: 3, spectating: false } });
    expect(again.lobby?.game.match?.seats.map((s) => s.id)).toEqual([0, 1, 2]);
    expect(again.lobby?.players.find((p) => p.id === 3)?.spectating).toBe(false);
  });

  it("still names a player who has left (the log and verdicts do), also after a reconnect", () => {
    const left = run(
      { ConnectedToLobby: snapshot(4) },
      { PlayerRenamed: { player_id: 3, name: "Bot #2" } },
      { PlayerLeft: { player_id: 3, reason: "KickedByHost" } },
    );
    const lobby = left.lobby;
    expect(lobby && playerName(lobby, 3)).toBe("Bot #2");
    const again = reduce(left, { ConnectedToLobby: snapshot(3) });
    expect(again.lobby && playerName(again.lobby, 3)).toBe("Bot #2");
  });

  it("tracks scheduling and pausing", () => {
    let model = run(
      { ConnectedToLobby: snapshot() },
      { RoundScheduled: { starts_at: "2026-01-01T00:00:03Z" } },
    );
    expect(model.lobby?.game.match?.nextRoundAt).toBe("2026-01-01T00:00:03Z");
    model = reduce(model, { AutoStartPausedChanged: true });
    expect(model.lobby?.game.autoStartPaused).toBe(true);
    expect(model.lobby?.game.match?.nextRoundAt).toBeNull();
    model = reduce(model, roundStarted);
    expect(model.lobby?.game.match?.round).not.toBeNull();
  });

  it("remembers the match winner", () => {
    const model = run({ ConnectedToLobby: snapshot() }, { MatchEnded: { PlayerWonMatch: 2 } });
    expect(model.lobby?.game.match).toBeNull();
    expect(model.lobby?.game.lastMatchWinner).toBe(2);
    expect(model.lobby?.game.lastMatchEnd).toEqual({ PlayerWonMatch: 2 });
    // and what everyone had left, until the next match
    const seats = run({ ConnectedToLobby: snapshot() }).lobby?.game.match?.seats;
    expect(seats?.length).toBeGreaterThan(0);
    expect(model.lobby?.game.lastMatchSeats).toEqual(seats);
  });

  it("renames, joins, leaves and changes host", () => {
    const model = run(
      { ConnectedToLobby: snapshot() },
      {
        PlayerJoined: {
          id: 3,
          name: "Player #4",
          online: true,
          bot: { accuracy: 3.6, speed: 3.6 },
          skin: "Robot",
          spectating: false,
        },
      },
      { PlayerRenamed: { player_id: 1, name: "Bea" } },
      { PlayerOffline: 2 },
      { HostChanged: 1 },
    );
    expect(model.lobby?.players.map((p) => p.name)).toEqual(["Player #1", "Bea", "Player #3", "Player #4"]);
    expect(model.lobby?.players[2]?.online).toBe(false);
    expect(model.lobby?.host).toBe(1);
  });

  it("stops counting down to a match that could not start", () => {
    const counting = run(
      { ConnectedToLobby: snapshot() },
      { MatchEnded: "MatchCancelled" },
      {
        MatchScheduled: { starts_at: "2026-01-01T00:00:05Z" },
      },
    );
    expect(counting.lobby?.game.nextMatchAt).not.toBeNull();
    expect(reduce(counting, "MatchNotStarted").lobby?.game.nextMatchAt).toBeNull();
  });

  it("counts errors and leaves the lobby", () => {
    let model = run({ ConnectedToLobby: snapshot() }, { Error: "NameTaken" }, { Error: "NameTaken" });
    expect(model.lastError).toEqual({ error: "NameTaken", seq: 2 });
    model = reduce(model, { LeftLobby: "KickedByHost" });
    expect(model.lobby).toBeNull();
    expect(model.leftReason).toBe("KickedByHost");
  });

  it("ignores game messages outside a lobby", () => {
    expect(run(roundStarted, say(0))).toEqual(initialModel);
  });
});

describe("a lobby that is gone", () => {
  it("is left when the server says we are not in one", () => {
    const seated = run({ ConnectedToLobby: snapshot() });
    const gone = reduce(seated, { Error: "NotInLobby" });
    expect(gone.lobby).toBeNull();
    expect(gone.leftReason).toBe("Disconnected");
  });
});

describe("a newer server", () => {
  it("may say things this page does not know, and nothing is lost", () => {
    const seated = run({ ConnectedToLobby: snapshot() });
    for (const news of ["Fireworks", { PlayerWaved: { player_id: 1 } }]) {
      expect(reduce(seated, news as unknown as ServerMessage)).toBe(seated);
    }
  });

  it("keeps the lobby while the server restarts, and does not blame you if it is gone then", () => {
    const waiting = run({ ConnectedToLobby: snapshot() }, "ServerRestarting");
    expect(waiting.lobby?.code).toBe("K9H3MX");
    expect(reduce(waiting, { ConnectedToLobby: snapshot() }).leftReason).toBeNull();
    const gone = reduce(waiting, { Error: "NotInLobby" });
    expect([gone.lobby, gone.leftReason]).toEqual([null, "ServerClosed"]);
  });
});
