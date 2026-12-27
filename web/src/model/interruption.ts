import type { ServerMessage } from "$protocol/generated/ServerMessage";
import { tag } from "$protocol/tagged";
import type { LobbyModel } from "$model/model";

/**
 * The server stopped while you were in a lobby. When it only restarts, the lobby is there again and you
 * are back in it by yourself; if not, this page is the last to know its rules.
 */
export interface Interruption {
  readonly kind: "restarting" | "gone";
  /** the lobby as it was */
  readonly lobby: LobbyModel;
}

/** what a message changes about it; `lobby` is the one you were in before the message */
export function interruption(
  current: Interruption | null,
  message: ServerMessage,
  lobby: LobbyModel | null,
): Interruption | null {
  const { type, value } = tag(message);
  if (type === "ServerRestarting") return lobby && { kind: "restarting", lobby };
  if (type === "ServerClosed") return lobby && { kind: "gone", lobby };
  if (type === "ConnectedToLobby") return null;
  // it runs again, and does not know you
  if (type === "Error" && value === "NotInLobby" && current) return { ...current, kind: "gone" };
  return current;
}
