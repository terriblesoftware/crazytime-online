/**
 * Work that measures the page by trying things out: change, look, change again. Every look after a
 * change makes the browser lay the page out, so many of them one after the other (a wall of cards)
 * hold everything up. Here they go in step: all change, then all look, and one layout does for all.
 */
/** changes the page freely, and reads it only with `yield* look(() => ...)` */
export type Trial = Generator<() => void, void, void>;

/** what reads the page waits until everyone has made their change */
export function* look<T>(read: () => T): Generator<() => void, T, void> {
  let seen!: T;
  yield () => {
    seen = read();
  };
  return seen;
}

export function together(trials: readonly Trial[]): void {
  let going = trials;
  while (going.length > 0) {
    const reads: (() => void)[] = [];
    going = going.filter((trial) => {
      const { done, value } = trial.next();
      if (done) return false;
      reads.push(value);
      return true;
    });
    for (const read of reads) read();
  }
}
