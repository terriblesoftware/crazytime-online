import { describe, expect, it } from "vitest";
import type { ServerMessage } from "$protocol/generated/ServerMessage";
import { interruption, type Interruption } from "$model/interruption";
import type { LobbyModel } from "$model/model";

const lobby = { code: "K9H3MX" } as LobbyModel;
const after = (...messages: ServerMessage[]) =>
  messages.reduce<Interruption | null>((now, message) => interruption(now, message, lobby), null);
const back = { ConnectedToLobby: {} } as ServerMessage;

describe("a server that stops", () => {
  it("is waited for if the lobby will be there again", () => {
    expect(after("ServerRestarting")).toEqual({ kind: "restarting", lobby });
    expect(after("ServerRestarting", "Pong")).toEqual({ kind: "restarting", lobby });
    expect(after("ServerRestarting", back)).toBeNull();
  });

  it("leaves the rules of a lobby that is gone, until you are in another", () => {
    expect(after("ServerClosed")).toEqual({ kind: "gone", lobby });
    expect(after("ServerClosed", back)).toBeNull();
    // it was kept, but you came back too late
    expect(after("ServerRestarting", { Error: "NotInLobby" })).toEqual({ kind: "gone", lobby });
  });

  it("is nothing to whoever was in no lobby, and other errors are no news about it", () => {
    expect(interruption(null, "ServerRestarting", null)).toBeNull();
    expect(interruption(null, "ServerClosed", null)).toBeNull();
    expect(after({ Error: "NotInLobby" })).toBeNull();
    expect(after("ServerRestarting", { Error: "NameTaken" })?.kind).toBe("restarting");
  });
});
