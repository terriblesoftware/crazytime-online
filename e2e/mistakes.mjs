// Bot-only game with extra rules; prints the last moves before every round end, to judge whether
// the bots' mistakes look human. usage: node mistakes.mjs <out-dir> [seconds] [difficulty] [rules]
import { launch, hostWithBots, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "mistakes");
const seconds = Number(process.argv[3] ?? 120);
const level = process.argv[4] ?? "Casual";
const extraRules = Number(process.argv[5] ?? 4);
const { browser, page, problems } = await launch();
await hostWithBots(page, "http://localhost:5173/", [level, level, level, level, level]);
await page.getByRole("button", { name: "START GAME" }).click();
await page.waitForTimeout(800);
for (let i = 0; i < extraRules; i++) await send(page, "AddNewRule");
await page.waitForTimeout(300);
const rules = await page.evaluate(() =>
  globalThis.__session.model.lobby.game.rules.map((r) => `${r.criteria.english} -> ${r.rule.english}`),
);
console.log("RULES\n  " + rules.join("\n  "));
await page.keyboard.press("Escape");
await send(page, { SetAutopilot: level });
await send(page, "StartMatch");
await page.waitForTimeout(seconds * 1000);
const log = await page.evaluate(() => globalThis.__session.log.map((e) => ({ at: e.at, text: e.text, kind: e.kind })));
const recent = [];
for (const e of log) {
  if (e.kind === "round" || e.kind === "error") {
    console.log("----", recent.slice(-4).map((r) => `${r.at?.toFixed(1)} ${r.text}`).join(" | "));
    console.log("     =>", e.text);
    recent.length = 0;
  } else recent.push(e);
}
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
