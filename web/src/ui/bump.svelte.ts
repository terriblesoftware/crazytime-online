/**
 * Runs `play` whenever a counter goes up while this component is on screen (a refused input's
 * shake, the error button's slam). Not for what it counted before: a view that has just appeared
 * (the look was switched, a match began) must not replay the last one. Call while initialising.
 */
export function onBump(count: () => number, play: () => void): void {
  let seen: number | null = null;
  $effect(() => {
    const now = count();
    const bumped = seen !== null && now > seen;
    seen = now;
    if (bumped) play();
  });
}
