/** A piece of rule card text; `hot` pieces are printed bold red, like the key phrase on the cards. */
export interface Segment {
  readonly text: string;
  readonly hot: boolean;
}

/** "the *same time* as" → plain, hot, plain pieces (asterisks mark the hot parts) */
export function emphasis(source: string): Segment[] {
  return source
    .split("*")
    .map((text, i) => ({ text, hot: i % 2 === 1 }))
    .filter((s) => s.text !== "");
}
