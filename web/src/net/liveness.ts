/**
 * Is the line still alive? A connection can die without a word (Wi-Fi gone, a laptop asleep, a
 * router that forgot it): the socket then stays "open" for many minutes, and a page cannot see the
 * WebSocket's own pings. So after some quiet we ask, and no answer means the line is dead.
 * Pure (the time comes in), so it is unit-tested (liveness.test.ts).
 */
export type Line =
  /** the server was last heard at this time */
  | { readonly kind: "heard"; readonly at: number }
  /** asked at this time, and nothing heard since */
  | { readonly kind: "asked"; readonly at: number };

/** this much quiet, and we ask */
export const QUIET_MS = 4000;
/** the server gets this long to answer (any message will do) */
export const ANSWER_MS = 5000;

export type Check =
  | { readonly kind: "fine"; readonly line: Line }
  /** send a ping */
  | { readonly kind: "ask"; readonly line: Line }
  | { readonly kind: "dead" };

/** looks at the line now; `anyway`: ask without waiting for quiet (the page was just woken up) */
export function checkLine(line: Line, now: number, anyway = false): Check {
  // the computer's clock was set back: count from now
  if (now < line.at) return { kind: "fine", line: { ...line, at: now } };
  const passed = now - line.at;
  switch (line.kind) {
    case "heard":
      return anyway || passed >= QUIET_MS
        ? { kind: "ask", line: { kind: "asked", at: now } }
        : { kind: "fine", line };
    case "asked":
      return passed >= ANSWER_MS ? { kind: "dead" } : { kind: "fine", line };
  }
}
