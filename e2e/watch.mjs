// Watches a full autopilot game in a real browser and screenshots it at intervals.
// usage: node watch.mjs <out-dir> [seconds] [rules]
import { hostWithBots, launch, outDir, send } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "watch");
const seconds = Number(process.argv[3] ?? 40);
const extraRules = Number(process.argv[4] ?? 3);
const { browser, page, problems } = await launch({ width: Number(process.env.VW ?? 1600), height: Number(process.env.VH ?? 900) });

await hostWithBots(page, "http://localhost:5173/", ["Ace", "Sharp", "Casual", "Rookie", "Sharp"]);
await send(page, { SetAutopilot: "Ace" });
await send(page, { SetSettings: { max_players: 12, expected_error_reaction_time: 2000, cards_removed_at_correct_error_report: 1, max_cards_picked_up_when_losing: { Finite: 5 }, n_cards_per_player: 4, action_timeout_rate: 10000, auto_start_match: 4000, auto_start_round: 2500 } });
await page.waitForTimeout(300);
await page.getByRole("button", { name: "START GAME" }).click();
await page.waitForTimeout(700);
for (let i = 0; i < extraRules; i++) await send(page, "AddNewRule");
await page.waitForTimeout(400);
for (let i = 0; i < extraRules; i++) {
  // dismiss each new-rule reveal (any key)
  await page.keyboard.press("Escape");
  await page.waitForTimeout(700);
}
await send(page, "StartMatch");

const start = Date.now();
let n = 0;
while (Date.now() - start < seconds * 1000) {
  await page.waitForTimeout(Number(process.env.STEP ?? 900));
  const name = `w${String(n++).padStart(3, "0")}`;
  await page.screenshot({ path: `${out}/${name}.png` });
  const info = await page.evaluate(() => {
    const s = globalThis.__session;
    const g = s.model.lobby?.game;
    return { last: s.log.at(-1)?.text ?? "", matches: g?.lastMatchWinner, round: !!g?.match?.round, frames: globalThis.__table?.frames() };
  });
  console.log(name, JSON.stringify(info));
}
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
