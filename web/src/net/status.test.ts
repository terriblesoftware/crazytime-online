import { GRACE_MS, isToken, nextRetry, outdated, type ConnectionStatus } from "$net/status";

describe("reconnecting", () => {
  it("backs off from a quarter second up to two while the seat is held", () => {
    let status: ConnectionStatus = { kind: "open" };
    const delays: number[] = [];
    for (let i = 0; i < 6; i++) {
      const next = nextRetry(status, 1000);
      status = next.status;
      delays.push(next.delayMs);
    }
    expect(delays).toEqual([250, 500, 1000, 2000, 2000, 2000]);
    expect(status).toEqual({ kind: "reconnecting", attempt: 6 });
  });

  it("is lost after the grace period, and keeps trying every five seconds", () => {
    const next = nextRetry({ kind: "reconnecting", attempt: 9 }, GRACE_MS + 1);
    expect(next).toEqual({ status: { kind: "lost", attempt: 10 }, delayMs: 5000 });
    // and stays slow (it used to start over at a quarter second, retrying four times a second)
    expect(nextRetry(next.status, GRACE_MS + 9000).delayMs).toBe(5000);
  });
});

describe("session tokens", () => {
  it("accepts the server's tokens only", () => {
    expect(isToken("A".repeat(43))).toBe(true);
    expect(isToken("abc_-DEF0123456789abcdefghijklmnopqrstuvwxy")).toBe(true);
    expect(isToken("")).toBe(false);
    expect(isToken("A".repeat(44))).toBe(false);
    expect(isToken(`${"A".repeat(42)}=`)).toBe(false);
  });
});

describe("the API of page and server", () => {
  it("tells which of them is the older one", () => {
    expect(outdated(3, 3)).toBeNull();
    expect(outdated(4, 3)).toBe("page");
    expect(outdated(2, 3)).toBe("server");
    // from before the server told
    expect(outdated(undefined, 1)).toBe("server");
  });
});
