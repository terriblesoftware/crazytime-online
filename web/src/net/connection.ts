import type { ClientMessage } from "$protocol/generated/ClientMessage";
import type { ServerMessage } from "$protocol/generated/ServerMessage";
import type { ServerPacket } from "$protocol/generated/ServerPacket";
import { ClockOffset, SequenceTracker } from "$net/sequence";

export type ConnectionStatus =
  | { readonly kind: "idle" }
  | { readonly kind: "connecting" }
  | { readonly kind: "open" }
  /** dropped; retrying while the server still holds our seat */
  | { readonly kind: "reconnecting"; readonly attempt: number }
  /** dropped for longer than the server's grace period */
  | { readonly kind: "lost" }
  /** this session was opened in another tab */
  | { readonly kind: "replaced" };

export interface ConnectionListener {
  message(message: ServerMessage): void;
  status(status: ConnectionStatus): void;
}

/** The server keeps a disconnected seat this long (server/src/lobby.rs DISCONNECT_GRACE). */
const GRACE_MS = 15_000;
const TOKEN_KEY = "chaoz.session";

export function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function writeToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // private mode: the token just lives for this page
  }
}

function websocketUrl(endpoint: string, token: string): string {
  const url = new URL(endpoint);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.searchParams.set("session_id", token);
  return url.toString();
}

/**
 * One persistent session with the game server. Handles token reuse, sequence gaps (resync via a
 * fresh snapshot), clock offset, and reconnecting within the server's grace period.
 */
export class Connection {
  readonly #endpoint: string;
  readonly #listener: ConnectionListener;
  readonly #sequence = new SequenceTracker();
  readonly #clock = new ClockOffset();
  #socket: WebSocket | null = null;
  #status: ConnectionStatus = { kind: "idle" };
  #droppedAt: number | null = null;
  #retryTimer: ReturnType<typeof setTimeout> | null = null;
  #stopped = false;
  #outbox: ClientMessage[] = [];

  constructor(endpoint: string, listener: ConnectionListener) {
    this.#endpoint = endpoint.replace(/\/+$/, "");
    this.#listener = listener;
  }

  get status(): ConnectionStatus {
    return this.#status;
  }

  /** current server time estimate in ms since the epoch */
  serverNow(): number {
    return Date.now() + this.#clock.offset;
  }

  async start(): Promise<void> {
    this.#stopped = false;
    this.#setStatus({ kind: "connecting" });
    try {
      const token = readToken() ?? (await this.#fetchToken());
      this.#open(token);
    } catch {
      this.#scheduleRetry();
    }
  }

  stop(): void {
    this.#stopped = true;
    if (this.#retryTimer) clearTimeout(this.#retryTimer);
    this.#socket?.close();
    this.#socket = null;
    this.#setStatus({ kind: "idle" });
  }

  /** sends now, or as soon as the socket opens */
  send(message: ClientMessage): void {
    if (this.#socket?.readyState === WebSocket.OPEN) {
      this.#socket.send(JSON.stringify(message));
    } else {
      this.#outbox.push(message);
    }
  }

  async #fetchToken(): Promise<string> {
    const response = await fetch(`${this.#endpoint}/generate_token`);
    if (!response.ok) throw new Error(`token request failed: ${response.status}`);
    const token = (await response.text()).trim();
    writeToken(token);
    return token;
  }

  #open(token: string): void {
    const socket = new WebSocket(websocketUrl(this.#endpoint, token));
    this.#socket = socket;
    this.#sequence.reset();
    this.#clock.reset();
    socket.addEventListener("open", () => {
      if (socket !== this.#socket) return;
      this.#droppedAt = null;
      this.#setStatus({ kind: "open" });
      for (const message of this.#outbox.splice(0)) socket.send(JSON.stringify(message));
    });
    socket.addEventListener("message", (event: MessageEvent<unknown>) => {
      if (socket !== this.#socket || typeof event.data !== "string") return;
      this.#receive(event.data);
    });
    socket.addEventListener("close", () => {
      if (socket !== this.#socket) return;
      this.#socket = null;
      if (this.#stopped || this.#status.kind === "replaced") return;
      this.#droppedAt ??= Date.now();
      this.#scheduleRetry();
    });
  }

  #receive(data: string): void {
    let packet: ServerPacket;
    try {
      packet = JSON.parse(data) as ServerPacket;
    } catch {
      return;
    }
    this.#clock.add(Date.parse(packet.server_time), Date.now());
    const verdict = this.#sequence.check(packet.sequence_id);
    if (verdict.kind === "stale") return;
    if (packet.message === "ServerClosed") this.#stopped = true;
    if (
      typeof packet.message === "object" &&
      "Error" in packet.message &&
      packet.message.Error === "ConnectedElsewhere"
    ) {
      this.#setStatus({ kind: "replaced" });
    }
    this.#listener.message(packet.message);
    // lost packets: rebuild state from a fresh snapshot instead of guessing what happened
    if (verdict.kind === "gap") this.send("FetchLobbyInfo");
  }

  #scheduleRetry(): void {
    if (this.#stopped) return;
    const attempt = this.#status.kind === "reconnecting" ? this.#status.attempt + 1 : 1;
    const droppedFor = this.#droppedAt === null ? 0 : Date.now() - this.#droppedAt;
    this.#setStatus(droppedFor > GRACE_MS ? { kind: "lost" } : { kind: "reconnecting", attempt });
    const delay = Math.min(250 * 2 ** (attempt - 1), droppedFor > GRACE_MS ? 5000 : 2000);
    this.#retryTimer = setTimeout(() => {
      const token = readToken();
      if (token) this.#open(token);
      else void this.start();
    }, delay);
  }

  #setStatus(status: ConnectionStatus): void {
    this.#status = status;
    this.#listener.status(status);
  }
}
