import { session } from "$app/session.svelte";
import { t } from "$i18n/en";
import { readRuleFile, writeRuleFile } from "$lib/ruleFile";
import type { LobbyModel } from "$model/model";
import { notices } from "$ui/notices";
import { isBuiltInRule } from "$ui/panel.svelte";

/** Export and import of the rules (the settings of both looks): a file to come back to them later. */

/** saves the added rules (the two defaults are always there) as a file */
export function exportRules(lobby: LobbyModel): void {
  const rules = lobby.game.rules
    .filter((rule) => !isBuiltInRule(rule))
    .map((rule) => ({ criteria: rule.criteria.english, rule: rule.rule.english }));
  const now = new Date();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-");
  const url = URL.createObjectURL(new Blob([writeRuleFile(rules)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `chaoz-rules-${day}.json`;
  link.click();
  // (not at once: some browsers only start reading it later)
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
}

/** the host picks a file, and its rules take the place of the added ones */
export function importRules(): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (file) void take(file);
  });
  input.click();
}

async function take(file: File): Promise<void> {
  const rules = await file.text().then(readRuleFile, () => null);
  const cards = session.model.lobby?.game.ruleCards;
  if (!cards) return;
  const known = new Set([...cards.criteria, ...cards.rules].map((card) => card.english));
  if (!rules) notices.say(t.ruleFile.notOne);
  else if (rules.some((r) => !known.has(r.criteria) || !known.has(r.rule)))
    notices.say(t.ruleFile.unknownCard);
  else session.send({ SetRules: rules });
}
