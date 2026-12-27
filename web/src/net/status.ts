/**
 * The connection's state machine: what the status is, and how it moves when the socket drops.
 * Pure (no sockets or timers), so the reconnect policy is unit-tested (status.test.ts).
 */
export type ConnectionStatus =
  | { readonly kind: "idle" }
  | { readonly kind: "connecting" }
  | { readonly kind: "open" }
  /** dropped; retrying while the server still holds our seat */
  | { readonly kind: "reconnecting"; readonly attempt: number }
  /** dropped for longer than the server's grace period; still retrying, slowly */
  | { readonly kind: "lost"; readonly attempt: number }
  /** this session was opened in another tab */
  | { readonly kind: "replaced" }
  /** page and server do not speak the same API; which of them is the older one */
  | { readonly kind: "outdated"; readonly older: "page" | "server" };

/** the older one if a server's API is not this page's (none told: a server from before it was) */
export function outdated(server: number | undefined, page: number): "page" | "server" | null {
  if (server === page) return null;
  return server !== undefined && server > page ? "page" : "server";
}

/** The server keeps a disconnected seat this long (server/src/lobby.rs DISCONNECT_GRACE). */
export const GRACE_MS = 15_000;

/**
 * After a failed or dropped connection: the next status and how long to wait before trying
 * again. Backs off exponentially (from 250 ms), at most every 2 s while the seat is still held,
 * then every 5 s once it is lost.
 */
export function nextRetry(
  status: ConnectionStatus,
  droppedForMs: number,
): { readonly status: ConnectionStatus; readonly delayMs: number } {
  const attempt = status.kind === "reconnecting" || status.kind === "lost" ? status.attempt + 1 : 1;
  const lost = droppedForMs > GRACE_MS;
  return {
    status: lost ? { kind: "lost", attempt } : { kind: "reconnecting", attempt },
    delayMs: Math.min(250 * 2 ** (attempt - 1), lost ? 5000 : 2000),
  };
}

/** a session token as the server makes them: 32 bytes, base64url without padding */
export function isToken(text: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(text);
}
