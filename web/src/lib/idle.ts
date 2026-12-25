/**
 * Does `work` when the browser has nothing else to do, or after `timeout` ms at the latest; `spare`
 * says how many ms there are left. Returns what calls it off.
 */
export function whenIdle(work: (spare: () => number) => void, timeout: number): () => void {
  if ("requestIdleCallback" in window) {
    const id = requestIdleCallback((deadline) => work(() => deadline.timeRemaining()), { timeout });
    return () => cancelIdleCallback(id);
  }
  // Safari has none: a little later, and only a little at a time
  const id = setTimeout(() => work(() => 0), 30);
  return () => clearTimeout(id);
}
