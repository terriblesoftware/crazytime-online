/** What to do with an incoming packet, given the sequence ids seen on this connection. */
export type SequenceVerdict =
  | { readonly kind: "in-order" }
  /** at least one packet was lost: apply this one, then resynchronize from a snapshot */
  | { readonly kind: "gap"; readonly missing: number }
  /** already seen (or older): drop it */
  | { readonly kind: "stale" };

/** Tracks `sequence_id`s for one websocket connection (ids restart on every connection). */
export class SequenceTracker {
  #next: number | null = null;

  check(sequenceId: number): SequenceVerdict {
    const expected = this.#next;
    if (expected !== null && sequenceId < expected) return { kind: "stale" };
    this.#next = sequenceId + 1;
    if (expected === null || sequenceId === expected) return { kind: "in-order" };
    return { kind: "gap", missing: sequenceId - expected };
  }

  reset(): void {
    this.#next = null;
  }
}

/**
 * Estimates `serverTime - clientTime` from packet timestamps. Each sample under-estimates by the
 * network latency, so the largest sample in a sliding window is the best estimate.
 */
export class ClockOffset {
  #samples: number[] = [];
  readonly #window: number;

  constructor(window = 20) {
    this.#window = window;
  }

  add(serverTimeMs: number, receivedAtMs: number): void {
    if (!Number.isFinite(serverTimeMs)) return;
    this.#samples.push(serverTimeMs - receivedAtMs);
    if (this.#samples.length > this.#window) this.#samples.shift();
  }

  /** milliseconds to add to the local clock to get server time (0 until a sample arrives) */
  get offset(): number {
    return this.#samples.length === 0 ? 0 : Math.max(...this.#samples);
  }

  reset(): void {
    this.#samples = [];
  }
}
