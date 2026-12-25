/**
 * The time a cutscene moves on by between two frames. When the computer is held up it waits instead
 * of skipping what would have been drawn: a frame counts for `longest` ms at most. But only for so
 * long (`budget` ms in all): on a computer that is always slow it skips, rather than going on forever.
 */
export function patientStep(longest: number, budget: number): (gap: number) => number {
  let left = budget;
  return (gap) => {
    const held = Math.min(left, Math.max(0, gap - longest));
    left -= held;
    return gap - held;
  };
}
