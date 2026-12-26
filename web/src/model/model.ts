import type { ActiveGameSettings } from "$protocol/generated/ActiveGameSettings";
import type { Card } from "$protocol/generated/Card";
import type { ErrorMessage } from "$protocol/generated/ErrorMessage";
import type { LeftLobbyReason } from "$protocol/generated/LeftLobbyReason";
import type { LobbyPlayerInfo } from "$protocol/generated/LobbyPlayerInfo";
import type { LobbySettings } from "$protocol/generated/LobbySettings";
import type { MatchTerminationType } from "$protocol/generated/MatchTerminationType";
import type { PlayerAction } from "$protocol/generated/PlayerAction";
import type { PlayerId } from "$protocol/generated/PlayerId";
import type { RoundTerminationType } from "$protocol/generated/RoundTerminationType";
import type { RuleCards } from "$protocol/generated/RuleCards";
import type { RuleInfo } from "$protocol/generated/RuleInfo";

/**
 * The client's projection of server state. Only `reduce` produces new models; everything else
 * reads them. Card counts are projected from events; nothing about turns or correctness is.
 */
export interface Model {
  readonly lobby: LobbyModel | null;
  /** why we are no longer in a lobby (shown on the start screen) */
  readonly leftReason: LeftLobbyReason | "ServerClosed" | null;
  /** most recent error from the server; `seq` changes for each new one */
  readonly lastError: { readonly error: ErrorMessage; readonly seq: number } | null;
}

export interface LobbyModel {
  readonly code: string;
  readonly you: PlayerId;
  /** join order */
  readonly players: readonly LobbyPlayerInfo[];
  readonly host: PlayerId;
  readonly settings: LobbySettings;
  /** the names of players who have left (the log and verdicts still name them) */
  readonly former: Readonly<Record<PlayerId, string>>;
  /** the table: always there, from the moment the lobby exists */
  readonly game: GameModel;
  /** the server writes rounds down, so you can report an anomaly in one */
  readonly takesReports: boolean;
}

export interface GameModel {
  readonly settings: ActiveGameSettings;
  readonly rules: readonly RuleInfo[];
  /** every card a rule can be made of (the default rules' aside), in play or not */
  readonly ruleCards: RuleCards;
  readonly lastMatchWinner: PlayerId | null;
  readonly autoStartPaused: boolean;
  /** ISO server time of a pending automatic match start */
  readonly nextMatchAt: string | null;
  readonly match: MatchModel | null;
  /** how the last match ended (kept after the match is gone, for the overlay) */
  readonly lastMatchEnd: MatchTerminationType | null;
  /** the seats of the match that ended, with the cards everyone had left */
  readonly lastMatchSeats: readonly Seat[];
}

export interface Seat {
  readonly id: PlayerId;
  /** cards in the hidden pile */
  readonly hidden: number;
}

export interface MatchModel {
  /** seat order, identical for every client */
  readonly seats: readonly Seat[];
  readonly pool: number;
  readonly round: RoundModel | null;
  /** ISO server time of a pending automatic round start */
  readonly nextRoundAt: string | null;
  /** how the previous round ended (until the next one starts) */
  readonly lastRoundEnd: RoundTerminationType | null;
}

export interface RoundModel {
  /** when it started exactly as the server wrote it: what the server knows the round by */
  readonly key: string;
  readonly starter: PlayerId;
  /** server time (ms) */
  readonly startedAt: number;
  readonly actions: readonly PlayerAction[];
  /** revealed cards per player; the last card is the visible top */
  readonly revealed: Readonly<Record<PlayerId, readonly Card[]>>;
}

/** server time (ms) of the round's last action, or of its start: the action timeout counts from here */
export function activityAt(round: RoundModel): number {
  const last = round.actions.at(-1);
  return last ? Date.parse(last.time) : round.startedAt;
}

export const initialModel: Model = { lobby: null, leftReason: null, lastError: null };

export function playerName(lobby: LobbyModel, id: PlayerId): string {
  return lobby.players.find((player) => player.id === id)?.name ?? lobby.former[id] ?? fallbackName(id);
}

/** a name for a player id nobody here knows (never seen in this lobby) */
export function fallbackName(id: PlayerId): string {
  // not "Player #n": people and bots are numbered apart, and ids are neither
  return `#${id + 1}`;
}

export function isHost(lobby: LobbyModel): boolean {
  return lobby.host === lobby.you;
}

/** you chose to watch (not dealt into matches) */
export function isSpectating(lobby: LobbyModel): boolean {
  return lobby.players.find((player) => player.id === lobby.you)?.spectating ?? false;
}

/** the players who play (everyone but the spectators) */
export function playing(lobby: LobbyModel): readonly LobbyModel["players"][number][] {
  return lobby.players.filter((player) => !player.spectating);
}

/** your own seat, if you play in the current match */
export function mySeat(lobby: LobbyModel): Seat | null {
  return lobby.game.match?.seats.find((seat) => seat.id === lobby.you) ?? null;
}

export function revealedOf(round: RoundModel | null, id: PlayerId): readonly Card[] {
  return round?.revealed[id] ?? [];
}
