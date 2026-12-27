import { Connection } from "$net/connection";
import { API_VERSION } from "$protocol/generated/apiVersion";
import type { ConnectionStatus } from "$net/status";

const TOKEN = "a".repeat(43);

/** a socket the test opens, feeds and closes by hand */
class FakeSocket extends EventTarget {
  static readonly OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  constructor(readonly url: string) {
    super();
    FakeSocket.all.push(this);
  }
  send(data: string): void {
    this.sent.push(data);
  }
  open(): void {
    this.readyState = FakeSocket.OPEN;
    this.dispatchEvent(new Event("open"));
  }
  receive(sequence_id: number, message: unknown, api_version: number | undefined = API_VERSION): void {
    const packet = { api_version, sequence_id, server_time: "2026-01-01T00:00:00Z", message };
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(packet) }));
  }
  close(): void {
    this.readyState = 3;
    this.dispatchEvent(new Event("close"));
  }
}

function connect(endpoint = "http://server:1212") {
  const statuses: ConnectionStatus[] = [];
  const messages: unknown[] = [];
  const connection = new Connection(endpoint, {
    message: (message) => messages.push(message),
    status: (status) => statuses.push(status),
  });
  connection.start();
  return { connection, statuses, messages };
}
const settle = () => vi.advanceTimersByTimeAsync(0);

describe("connection", () => {
  let answer: () => Promise<Response>;
  beforeEach(() => {
    vi.useFakeTimers();
    FakeSocket.all = [];
    answer = () => Promise.resolve(new Response(TOKEN));
    vi.stubGlobal("WebSocket", FakeSocket);
    vi.stubGlobal("fetch", () => answer());
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("opens a socket with a fresh token and sends what was waiting", async () => {
    const { connection } = connect();
    connection.send("HostLobby");
    await settle();
    const [socket] = FakeSocket.all;
    expect(socket?.url).toBe(`ws://server:1212/?session_id=${TOKEN}`);
    socket?.open();
    // (first it asks for an answer, which tells the server's API)
    expect(socket?.sent).toEqual(['"Ping"', '"HostLobby"']);
  });

  it("opens nothing when stopped while the token is on its way", async () => {
    const { connection } = connect();
    connection.stop();
    await settle();
    expect(FakeSocket.all).toEqual([]);
  });

  it("backs off while there is no server, and says it is reconnecting all along", async () => {
    let tries = 0;
    answer = () => {
      tries++;
      return Promise.reject(new Error("refused"));
    };
    const { statuses } = connect();
    await vi.advanceTimersByTimeAsync(10_000);
    // 0, 250, 750, 1750, 3750, 5750, 7750, 9750 ms
    expect(tries).toBe(8);
    expect(statuses[0]).toEqual({ kind: "connecting" });
    expect(statuses.slice(1).every((status) => status.kind === "reconnecting")).toBe(true);
  });

  it("does not take some other page for a token", async () => {
    answer = () => Promise.resolve(new Response("<!doctype html>"));
    const { statuses } = connect();
    await settle();
    expect(FakeSocket.all).toEqual([]);
    expect(statuses.at(-1)?.kind).toBe("reconnecting");
  });

  it("comes back after the server shut down", async () => {
    const { statuses, messages } = connect();
    await settle();
    const [socket] = FakeSocket.all;
    socket?.open();
    socket?.receive(0, "ServerClosed");
    socket?.close();
    expect(messages).toEqual(["ServerClosed"]);
    expect(statuses.at(-1)?.kind).toBe("reconnecting");
    await vi.advanceTimersByTimeAsync(300);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it("asks a quiet server for a sign of life, and keeps a line that answers", async () => {
    const { statuses, messages } = connect();
    await settle();
    const [socket] = FakeSocket.all;
    socket?.open();
    for (let i = 0; i < 5; i++) {
      await vi.advanceTimersByTimeAsync(4000);
      expect(socket?.sent).toHaveLength(i + 1);
      expect(socket?.sent.at(-1)).toBe('"Ping"');
      socket?.receive(i, "Pong");
    }
    expect(statuses.at(-1)?.kind).toBe("open");
    // the answers are nobody else's business
    expect(messages).toEqual([]);
  });

  it("gives up on a line that went dead without closing, and comes back", async () => {
    const { statuses } = connect();
    await settle();
    const [socket] = FakeSocket.all;
    // (a dead socket does not say it closed)
    if (socket) socket.close = () => undefined;
    socket?.open();
    await vi.advanceTimersByTimeAsync(9000);
    expect(statuses.at(-1)?.kind).toBe("reconnecting");
    await vi.advanceTimersByTimeAsync(300);
    expect(FakeSocket.all).toHaveLength(2);
    FakeSocket.all[1]?.open();
    expect(statuses.at(-1)?.kind).toBe("open");
    // the old one waking up again changes nothing
    socket?.receive(7, "ServerClosed");
    socket?.dispatchEvent(new Event("close"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it("gives up on a try that hangs", async () => {
    connect();
    await settle();
    expect(FakeSocket.all).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(6300);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it("does not wait for its time when woken up", async () => {
    const { connection } = connect();
    await settle();
    const [socket] = FakeSocket.all;
    socket?.open();
    connection.wake();
    expect(socket?.sent).toEqual(['"Ping"']);
    socket?.close();
    connection.wake();
    await settle();
    expect(FakeSocket.all).toHaveLength(2);
    // the retry it replaces is off
    await vi.advanceTimersByTimeAsync(1000);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it("stays away once the session is open in another tab", async () => {
    const { statuses } = connect();
    await settle();
    const [socket] = FakeSocket.all;
    socket?.open();
    socket?.receive(0, { Error: "ConnectedElsewhere" });
    socket?.close();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(FakeSocket.all).toHaveLength(1);
    expect(statuses.at(-1)?.kind).toBe("replaced");
  });

  it.each([
    ["page", API_VERSION + 1],
    ["server", API_VERSION - 1],
  ] as const)("stops when the %s is the older one, and says so", async (older, api) => {
    const { statuses, messages } = connect();
    await settle();
    const [socket] = FakeSocket.all;
    socket?.open();
    // (what it says could mean something else)
    socket?.receive(0, "ServerClosed", api);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(statuses.at(-1)).toEqual({ kind: "outdated", older });
    expect(messages).toEqual([]);
    expect(FakeSocket.all).toHaveLength(1);
  });
});
