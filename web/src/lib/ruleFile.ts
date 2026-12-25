/** Rules kept in a file, to come back to them in another game: their cards' (English) texts. */
export interface RuleTexts {
  readonly criteria: string;
  readonly rule: string;
}

const GAME = "Chaoz Time";

/** a rules file's text; readable, so somebody can also look into it or write one by hand */
export function writeRuleFile(rules: readonly RuleTexts[]): string {
  const list = rules.map(({ criteria, rule }) => ({ criteria, effect: rule }));
  return `${JSON.stringify({ game: GAME, rules: list }, null, 2)}\n`;
}

/** the rules in a file's text, or null if it is not a rules file */
export function readRuleFile(text: string): RuleTexts[] | null {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return null;
  }
  const { game, rules } = (file ?? {}) as { game?: unknown; rules?: unknown };
  if (game !== GAME || !Array.isArray(rules)) return null;
  const out: RuleTexts[] = [];
  for (const entry of rules as unknown[]) {
    const { criteria, effect } = (entry ?? {}) as { criteria?: unknown; effect?: unknown };
    if (typeof criteria !== "string" || typeof effect !== "string") return null;
    out.push({ criteria, rule: effect });
  }
  return out;
}
