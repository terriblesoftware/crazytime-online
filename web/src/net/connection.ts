import type { ClientMessage } from "$protocol/generated/ClientMessage";
import type { ServerMessage } from "$protocol/generated/ServerMessage";
import type { ServerPacket } from "$protocol/generated/ServerPacket";
import { ClockOffset, SequenceTracker } from "$net/sequence";
import { isToken, nextRetry, type ConnectionStatus } from "$net/status";

export type { ConnectionStatus } from "$net/status";

export interface ConnectionListener {
  message(message: ServerMessage): void;
  status(status: ConnectionStatus): void;
}

const TOKEN_KEY = "chaoz.session";

/** the stored session token, if it is one (a damaged one would be refused forever) */
export function readToken(): string | null {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    return token !== null && isToken(token) ? token : null;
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

  start(): void {
    this.#setStatus({ kind: "connecting" });
    void this.#attempt();
  }

  stop(): void {
    this.#stopped = true;
    if (this.#retryTimer) clearTimeout(this.#retryTimer);
    this.#retryTimer = null;
    this.#outbox = [];
    this.#socket?.close();
    this.#socket = null;
    this.#setStatus({ kind: "idle" });
  }

  /**
   * Sends now, or as soon as the socket opens. Game actions are not kept for later: a card laid
   * or a hit made while the connection is down belongs to a moment that will have passed.
   */
  send(message: ClientMessage): void {
    if (this.#socket?.readyState === WebSocket.OPEN) {
      this.#socket.send(JSON.stringify(message));
    } else if (typeof message !== "object" || !("PerformAction" in message)) {
      this.#outbox.push(message);
    }
  }

  /** one try at connecting, with the stored token or a new one; schedules the next if it fails */
  async #attempt(): Promise<void> {
    try {
      const token = readToken() ?? (await this.#fetchToken());
      // stopped (another server chosen) while the token was on its way
      if (!this.#stopped) this.#open(token);
    } catch {
      this.#scheduleRetry();
    }
  }

  async #fetchToken(): Promise<string> {
    const response = await fetch(`${this.#endpoint}/generate_token`);
    if (!response.ok) throw new Error(`token request failed: ${response.status}`);
    const token = (await response.text()).trim();
    if (!isToken(token)) throw new Error("not a game server: no session token");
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
    const droppedFor = this.#droppedAt === null ? 0 : Date.now() - this.#droppedAt;
    const { status, delayMs: delay } = nextRetry(this.#status, droppedFor);
    this.#setStatus(status);
    this.#retryTimer = setTimeout(() => void this.#attempt(), delay);
  }

  #setStatus(status: ConnectionStatus): void {
    this.#status = status;
    this.#listener.status(status);
  }
}
