import { API_VERSION } from "$protocol/generated/apiVersion";
import type { ClientMessage } from "$protocol/generated/ClientMessage";
import type { ServerMessage } from "$protocol/generated/ServerMessage";
import type { ServerPacket } from "$protocol/generated/ServerPacket";
import { checkLine, type Line } from "$net/liveness";
import { ClockOffset, SequenceTracker } from "$net/sequence";
import { isToken, nextRetry, outdated, type ConnectionStatus } from "$net/status";

export type { ConnectionStatus } from "$net/status";

export interface ConnectionListener {
  message(message: ServerMessage): void;
  status(status: ConnectionStatus): void;
}

const TOKEN_KEY = "chaoz.session";
/** a try at connecting that takes longer is given up for a new one (a dead network just hangs) */
const CONNECT_MS = 6000;
/** how often the line is looked at (net/liveness) */
const CHECK_MS = 1000;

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
 * fresh snapshot), clock offset, noticing a dead line, and reconnecting within the server's grace
 * period.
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
  #line: Line = { kind: "heard", at: 0 };
  /** gives up on a socket that does not open, then watches over the open one */
  #watch: ReturnType<typeof setTimeout> | null = null;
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
    this.#letGo();
    this.#setStatus({ kind: "idle" });
  }

  /**
   * The page was just looked at again, or the network is back: look at the line now, or try to
   * connect now, instead of when its time comes.
   */
  wake(): void {
    if (this.#socket?.readyState === WebSocket.OPEN) this.#check(true);
    else if (this.#retryTimer) {
      clearTimeout(this.#retryTimer);
      this.#retryTimer = null;
      void this.#attempt();
    }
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
    const response = await fetch(`${this.#endpoint}/generate_token`, {
      signal: AbortSignal.timeout(CONNECT_MS),
    });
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
    this.#watch = setTimeout(() => {
      this.#dropped();
    }, CONNECT_MS);
    socket.addEventListener("open", () => {
      if (socket !== this.#socket) return;
      if (this.#watch) clearTimeout(this.#watch);
      this.#line = { kind: "heard", at: Date.now() };
      this.#watch = setInterval(() => {
        this.#check();
      }, CHECK_MS);
      this.#droppedAt = null;
      this.#setStatus({ kind: "open" });
      // (the answer tells the server's API)
      this.#check(true);
      for (const message of this.#outbox.splice(0)) socket.send(JSON.stringify(message));
    });
    socket.addEventListener("message", (event: MessageEvent<unknown>) => {
      if (socket !== this.#socket || typeof event.data !== "string") return;
      this.#receive(event.data);
    });
    socket.addEventListener("close", () => {
      if (socket === this.#socket) this.#dropped();
    });
  }

  /** asks the server for a sign of life when it is time to, and gives up on a dead line */
  #check(anyway = false): void {
    const check = checkLine(this.#line, Date.now(), anyway);
    if (check.kind === "dead") {
      this.#dropped();
      return;
    }
    this.#line = check.line;
    if (check.kind === "ask") this.send("Ping");
  }

  /** forgets the socket, closed or not (a dead one takes minutes to close) */
  #letGo(): void {
    if (this.#watch) clearTimeout(this.#watch);
    this.#watch = null;
    const socket = this.#socket;
    this.#socket = null;
    socket?.close();
  }

  /** the connection is gone: come back, unless the session moved to another tab */
  #dropped(): void {
    this.#letGo();
    if (this.#stopped || this.#status.kind === "replaced" || this.#status.kind === "outdated") return;
    this.#droppedAt ??= Date.now();
    this.#scheduleRetry();
  }

  #receive(data: string): void {
    this.#line = { kind: "heard", at: Date.now() };
    let packet: ServerPacket;
    try {
      packet = JSON.parse(data) as ServerPacket;
    } catch {
      return;
    }
    const older = outdated(packet.api_version, API_VERSION);
    if (older) {
      this.#setStatus({ kind: "outdated", older });
      this.#letGo();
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
    if (packet.message !== "Pong") this.#listener.message(packet.message);
    // lost packets: rebuild state from a fresh snapshot instead of guessing what happened
    if (verdict.kind === "gap") this.send("FetchLobbyInfo");
  }

  #scheduleRetry(): void {
    if (this.#stopped) return;
    const droppedFor = this.#droppedAt === null ? 0 : Date.now() - this.#droppedAt;
    const { status, delayMs: delay } = nextRetry(this.#status, droppedFor);
    this.#setStatus(status);
    this.#retryTimer = setTimeout(() => {
      this.#retryTimer = null;
      void this.#attempt();
    }, delay);
  }

  #setStatus(status: ConnectionStatus): void {
    this.#status = status;
    this.#listener.status(status);
  }
}
