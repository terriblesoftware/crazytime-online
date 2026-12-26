import { describe, expect, it } from "vitest";
import type { LobbyModel } from "$model/model";
import { tableSeats } from "$model/seats";

const player = (id: number) => ({
  id,
  name: `Player #${id + 1}`,
  online: true,
  spectating: false,
  bot: null,
  skin: { Human: { tone: 1, accessory: null } },
});

function lobby(you: number, players: number, match = false): LobbyModel {
  return {
    code: "K9H3MX",
    you,
    players: Array.from({ length: players }, (_, id) => player(id)),
    host: 0,
    takesReports: false,
    settings: {} as LobbyModel["settings"],
    former: {},
    game: {
      settings: {} as NonNullable<LobbyModel["game"]>["settings"],
      rules: [],
      ruleCards: { criteria: [], rules: [] },
      lastMatchWinner: null,
      autoStartPaused: false,
      nextMatchAt: null,
      lastMatchEnd: null,
      lastMatchSeats: [],
      match: match
        ? {
            seats: Array.from({ length: players }, (_, id) => ({ id, hidden: 10 })),
            pool: 0,
            round: { key: "", starter: 1, startedAt: 0, actions: [], revealed: {} },
            nextRoundAt: null,
            lastRoundEnd: null,
          }
        : null,
    },
  };
}

describe("tableSeats", () => {
  it("puts your seat first, then the rest in seat order", () => {
    expect(tableSeats(lobby(2, 4, true)).map((s) => s.id)).toEqual([2, 3, 0, 1]);
  });
  it("keeps the order for a spectator", () => {
    const watching = { ...lobby(0, 3, true), you: 9 };
    expect(tableSeats(watching).map((s) => s.id)).toEqual([0, 1, 2]);
  });
  it("fills the lobby up to three with empty seats", () => {
    const seats = tableSeats(lobby(0, 1));
    expect(seats.map((s) => s.ghost)).toEqual([false, true, true]);
    expect(seats[0]?.waiting).toBe(true);
  });
  it("marks the starter until a card is played", () => {
    expect(tableSeats(lobby(0, 3, true)).find((s) => s.starts)?.id).toBe(1);
  });
});
