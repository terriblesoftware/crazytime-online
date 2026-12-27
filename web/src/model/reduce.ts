import type { GameInfo } from "$protocol/generated/GameInfo";
import type { LobbyInfo } from "$protocol/generated/LobbyInfo";
import type { MatchInfo } from "$protocol/generated/MatchInfo";
import type { PlayerAction } from "$protocol/generated/PlayerAction";
import type { PlayerId } from "$protocol/generated/PlayerId";
import type { RoundInfo } from "$protocol/generated/RoundInfo";
import type { RoundTerminationType } from "$protocol/generated/RoundTerminationType";
import type { ServerMessage } from "$protocol/generated/ServerMessage";
import { tag } from "$protocol/tagged";
import type { GameModel, LobbyModel, MatchModel, Model, RoundModel, Seat } from "$model/model";

/** Applies one server message. Pure: the input model is never modified. */
export function reduce(model: Model, message: ServerMessage): Model {
  const msg = tag(message);
  switch (msg.type) {
    // the connection's own (net/connection)
    case "Pong":
      return model;
    // (the lobby will be there again; if not, this is why)
    case "ServerRestarting":
      return { ...model, leftReason: "ServerClosed" };
    case "ServerClosed":
      return { ...model, lobby: null, leftReason: "ServerClosed" };
    case "ConnectedToLobby": {
      // a fresh snapshot of the same lobby (a reconnect) keeps who has left
      const next = fromLobbyInfo(msg.value);
      const former = model.lobby?.code === next.code ? model.lobby.former : next.former;
      return { ...model, lobby: { ...next, former }, leftReason: null };
    }
    case "LeftLobby":
      return { ...model, lobby: null, leftReason: msg.value };
    case "Error":
      // the lobby is gone (it closed, or gave our seat away, while we were disconnected)
      if (msg.value === "NotInLobby" && model.lobby)
        return { ...model, lobby: null, leftReason: model.leftReason ?? "Disconnected" };
      return { ...model, lastError: { error: msg.value, seq: (model.lastError?.seq ?? 0) + 1 } };

    case "LobbySettingsUpdated":
      return lobby(model, (l) => ({ ...l, settings: msg.value }));
    case "PlayerJoined":
      return lobby(model, (l) => ({
        ...l,
        players: [...l.players.filter((p) => p.id !== msg.value.id), msg.value],
      }));
    case "PlayerRenamed": {
      const { player_id, name } = msg.value;
      return lobby(model, (l) => ({
        ...l,
        players: l.players.map((p) => (p.id === player_id ? { ...p, name } : p)),
      }));
    }
    case "BotSkillChanged": {
      const { player_id, skill } = msg.value;
      return lobby(model, (l) => ({
        ...l,
        players: l.players.map((p) => (p.id === player_id ? { ...p, bot: skill } : p)),
      }));
    }
    case "PlayerSkinChanged": {
      const { player_id, skin } = msg.value;
      return lobby(model, (l) => ({
        ...l,
        players: l.players.map((p) => (p.id === player_id ? { ...p, skin } : p)),
      }));
    }
    case "PlayerOffline":
      return setOnline(model, msg.value, false);
    case "PlayerBackOnline":
      return setOnline(model, msg.value, true);
    case "PlayerLeft": {
      const left = msg.value.player_id;
      const name = model.lobby?.players.find((p) => p.id === left)?.name;
      return lobby(model, (l) => ({
        ...l,
        players: l.players.filter((p) => p.id !== left),
        // remembered, so the log and a verdict can still say who it was
        former: name === undefined ? l.former : { ...l.former, [left]: name },
        game: { ...l.game, match: l.game.match && unseat(l.game.match, left) },
      }));
    }
    case "HostChanged":
      return lobby(model, (l) => ({ ...l, host: msg.value }));
    case "SpectatingChanged": {
      const { player_id, spectating } = msg.value;
      // a player who starts watching gives up their seat in the match, as if they had left
      return lobby(model, (l) => ({
        ...l,
        players: l.players.map((p) => (p.id === player_id ? { ...p, spectating } : p)),
        game: spectating ? { ...l.game, match: l.game.match && unseat(l.game.match, player_id) } : l.game,
      }));
    }

    case "ActiveGameSettingsUpdated":
      return game(model, (g) => ({ ...g, settings: msg.value }));
    case "RuleAdded":
      return game(model, (g) => ({
        ...g,
        rules: [...g.rules.filter((r) => r.id !== msg.value.id), msg.value],
      }));
    case "RuleRemoved":
      return game(model, (g) => ({ ...g, rules: g.rules.filter((r) => r.id !== msg.value) }));
    case "RulesReplaced":
      return game(model, (g) => ({ ...g, rules: msg.value }));
    case "AutoStartPausedChanged": {
      const paused = msg.value;
      return game(model, (g) => ({
        ...g,
        autoStartPaused: paused,
        nextMatchAt: paused ? null : g.nextMatchAt,
        match: g.match && { ...g.match, nextRoundAt: paused ? null : g.match.nextRoundAt },
      }));
    }
    case "MatchScheduled":
      return game(model, (g) => ({ ...g, nextMatchAt: msg.value.starts_at }));
    case "MatchNotStarted":
      return game(model, (g) => ({ ...g, nextMatchAt: null }));

    case "MatchStarted":
      return game(model, (g) => ({
        ...g,
        match: fromMatchInfo(msg.value),
        nextMatchAt: null,
        lastMatchEnd: null,
        lastMatchSeats: [],
      }));
    case "MatchEnded": {
      const end = msg.value;
      return game(model, (g) => ({
        ...g,
        match: null,
        lastMatchEnd: end,
        lastMatchSeats: g.match?.seats ?? [],
        lastMatchWinner: typeof end === "object" ? end.PlayerWonMatch : g.lastMatchWinner,
      }));
    }
    case "PlayerGotRidOfCardsToPool": {
      const { player_id, n_cards } = msg.value;
      return match(model, (m) => ({ ...addToHand(m, player_id, -n_cards), pool: m.pool + n_cards }));
    }
    case "PlayerPickedUpRevealedCards": {
      // RoundEnded already moved every revealed card to the pool; the loser takes theirs back out
      const { player_id, n_cards } = msg.value;
      return match(model, (m) => ({ ...addToHand(m, player_id, n_cards), pool: m.pool - n_cards }));
    }
    case "RoundScheduled":
      return match(model, (m) => ({ ...m, nextRoundAt: msg.value.starts_at }));

    case "RoundStarted":
      return match(model, (m) => ({
        ...m,
        round: fromRoundInfo(msg.value),
        nextRoundAt: null,
        lastRoundEnd: null,
      }));
    case "RoundEnded":
      return match(model, (m) => endRound(m, msg.value));
    case "ActionPerformed":
      return match(model, (m) => applyAction(m, msg.value));

    // something a newer server says that this page can do without
    default:
      return model;
  }
}

function lobby(model: Model, update: (lobby: LobbyModel) => LobbyModel): Model {
  return model.lobby ? { ...model, lobby: update(model.lobby) } : model;
}

function game(model: Model, update: (game: GameModel) => GameModel): Model {
  return lobby(model, (l) => ({ ...l, game: update(l.game) }));
}

function match(model: Model, update: (match: MatchModel) => MatchModel): Model {
  return game(model, (g) => (g.match ? { ...g, match: update(g.match) } : g));
}

function setOnline(model: Model, id: PlayerId, online: boolean): Model {
  return lobby(model, (l) => ({ ...l, players: l.players.map((p) => (p.id === id ? { ...p, online } : p)) }));
}

function addToHand(m: MatchModel, id: PlayerId, delta: number): MatchModel {
  return {
    ...m,
    seats: m.seats.map((seat) =>
      seat.id === id ? { ...seat, hidden: Math.max(0, seat.hidden + delta) } : seat,
    ),
  };
}

function revealedCount(round: RoundModel | null, id: PlayerId): number {
  return round?.revealed[id]?.length ?? 0;
}

/** a seated player left: their pile and revealed cards go to the pool, their seat disappears */
function unseat(m: MatchModel, left: PlayerId): MatchModel {
  const seat = m.seats.find((s) => s.id === left);
  if (!seat) return m;
  const revealed = revealedCount(m.round, left);
  const round = m.round && {
    ...m.round,
    revealed: Object.fromEntries(Object.entries(m.round.revealed).filter(([id]) => Number(id) !== left)),
  };
  return { ...m, seats: m.seats.filter((s) => s.id !== left), pool: m.pool + seat.hidden + revealed, round };
}

function endRound(m: MatchModel, end: RoundTerminationType): MatchModel {
  if (typeof end === "object" && "Voided" in end) {
    // everyone still seated takes their revealed cards back under their pile
    return {
      ...m,
      seats: m.seats.map((seat) => ({ ...seat, hidden: seat.hidden + revealedCount(m.round, seat.id) })),
      round: null,
      lastRoundEnd: end,
    };
  }
  const revealed = Object.values(m.round?.revealed ?? {}).reduce((sum, cards) => sum + cards.length, 0);
  return { ...m, pool: m.pool + revealed, round: null, lastRoundEnd: end };
}

function applyAction(m: MatchModel, action: PlayerAction): MatchModel {
  if (!m.round) return m;
  const round: RoundModel = { ...m.round, actions: [...m.round.actions, action] };
  const type = action.type;
  const move = typeof type === "object" && "Move" in type ? type.Move : null;
  const card =
    move === null
      ? null
      : "CountAndLayCard" in move
        ? move.CountAndLayCard.card
        : "LayCard" in move
          ? move.LayCard
          : null;
  if (card === null) return { ...m, round };
  const id = action.player_id;
  return {
    ...addToHand(m, id, -1),
    round: { ...round, revealed: { ...round.revealed, [id]: [...(round.revealed[id] ?? []), card] } },
  };
}

export function fromLobbyInfo(info: LobbyInfo): LobbyModel {
  return {
    code: info.lobby_code,
    you: info.you,
    players: info.players,
    host: info.host,
    settings: info.settings,
    former: {},
    game: fromGameInfo(info.game),
    takesReports: info.takes_reports,
  };
}

function fromGameInfo(info: GameInfo): GameModel {
  return {
    settings: info.settings,
    rules: info.active_rules,
    ruleCards: info.rule_cards,
    lastMatchWinner: info.last_match_winner,
    autoStartPaused: info.auto_start_paused,
    nextMatchAt: info.next_match_at,
    match: info.current_match ? fromMatchInfo(info.current_match) : null,
    lastMatchEnd: null,
    lastMatchSeats: [],
  };
}

function fromMatchInfo(info: MatchInfo): MatchModel {
  const seats: Seat[] = info.players.map((p) => ({ id: p.id, hidden: p.n_cards }));
  return {
    seats,
    pool: info.n_cards_in_pool,
    round: info.current_round ? fromRoundInfo(info.current_round) : null,
    nextRoundAt: info.next_round_at,
    lastRoundEnd: null,
  };
}

function fromRoundInfo(info: RoundInfo): RoundModel {
  const revealed: Record<PlayerId, RoundModel["revealed"][number]> = {};
  for (const [id, cards] of Object.entries(info.revealed_card_stacks)) {
    revealed[Number(id)] = cards;
  }
  return {
    starter: info.starting_player,
    key: info.started_at,
    startedAt: Date.parse(info.started_at),
    actions: info.player_actions,
    revealed,
  };
}
