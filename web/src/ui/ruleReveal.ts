/**
 * The new-rule reveal's timing, shared by both looks: the "when" card turns over, then the
 * "then" card, and the reveal ends by itself after a while, or on any key (which it keeps from
 * the game). Call from the reveal's $effect; returns the cleanup.
 */
export const RULE_FLIPS_MS = [350, 650] as const;
export const RULE_REVEAL_MS = 6500;

export function runRuleReveal(flip: (turned: number) => void, finish: () => void): () => void {
  const timers = [
    ...RULE_FLIPS_MS.map((ms, i) => setTimeout(() => flip(i + 1), ms)),
    setTimeout(finish, RULE_REVEAL_MS),
  ];
  const key = (event: KeyboardEvent) => {
    event.preventDefault();
    event.stopPropagation();
    finish();
  };
  addEventListener("keydown", key, { capture: true });
  return () => {
    timers.forEach(clearTimeout);
    removeEventListener("keydown", key, { capture: true });
  };
}
