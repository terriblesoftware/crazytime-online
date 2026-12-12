import type { Card } from "$protocol/generated/Card";
import type { HandSkin } from "$protocol/generated/HandSkin";
import type { PlayerId } from "$protocol/generated/PlayerId";
import { playerName, revealedOf, type LobbyModel } from "$model/model";

/**
 * Who sits where at the table, for both looks' tables (the classic Pixi scene and the minimal
 * one): your seat first, then round the table in seat order (the player after you on your left).
 * During a match the seats are the match's; between matches the whole lobby sits down, with empty
 * seats up to three. Read off the model only; the starter mark is the server's starter until the
 * first card of the round.
 */
export interface TableSeat {
  /** a player id; empty seats get negative ids */
  readonly id: PlayerId;
  readonly name: string;
  readonly skin: HandSkin | undefined;
  /** cards in the hidden pile (0 between matches) */
  readonly hidden: number;
  /** the revealed pile, the top card last */
  readonly revealed: readonly Card[];
  readonly offline: boolean;
  readonly isYou: boolean;
  /** the server named this player to start the round, and nobody has played a card yet */
  readonly starts: boolean;
  /** between matches: everyone sits at the table without cards */
  readonly waiting: boolean;
  /** an empty seat, shown while fewer than three players are here */
  readonly ghost: boolean;
}

/** the fewest seats a table shows */
export const MIN_SEATS = 3;

export function tableSeats(lobby: LobbyModel | null): TableSeat[] {
  if (!lobby) return [];
  const match = lobby.game.match ?? null;
  const player = (id: PlayerId) => lobby.players.find((p) => p.id === id);
  let seats: TableSeat[];
  if (!match) {
    // between matches the players sit down (spectators only watch)
    seats = lobby.players
      .filter((p) => !p.spectating)
      .map((p) => ({
        id: p.id,
        name: p.name,
        skin: p.skin,
        hidden: 0,
        revealed: [],
        offline: !p.online,
        isYou: p.id === lobby.you,
        starts: false,
        waiting: true,
        ghost: false,
      }));
    for (let k = seats.length; k < MIN_SEATS; k++) {
      seats.push({
        id: -1 - k,
        name: "",
        skin: undefined,
        hidden: 0,
        revealed: [],
        offline: false,
        isYou: false,
        starts: false,
        waiting: false,
        ghost: true,
      });
    }
  } else {
    const round = match.round;
    const opened = round?.actions.some((action) => typeof action.type === "object" && "Move" in action.type);
    seats = match.seats.map((seat) => ({
      id: seat.id,
      name: playerName(lobby, seat.id),
      skin: player(seat.id)?.skin,
      hidden: seat.hidden,
      revealed: revealedOf(round, seat.id),
      offline: player(seat.id)?.online === false,
      isYou: seat.id === lobby.you,
      starts: round?.starter === seat.id && opened === false,
      waiting: false,
      ghost: false,
    }));
  }
  // your seat first (a spectator sees the seat order as it is)
  const you = seats.findIndex((seat) => seat.isYou);
  return you <= 0 ? seats : [...seats.slice(you), ...seats.slice(0, you)];
}
