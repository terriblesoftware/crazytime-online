// Plays until an error is reported, then screenshots the verdict's explanation and the Log tab.
import { launch, hostWithBots, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "trace");
const { browser, page, problems } = await launch({ width: 1600, height: 1000 });
await hostWithBots(page, "http://localhost:5173/", ["Level1", "Level1", "Level1", "Level2"]);
await page.waitForTimeout(500);
for (let i = 0; i < 4; i++) await send(page, "AddNewRule");
await page.waitForTimeout(300);
await page.mouse.click(5, 5);
await page.waitForTimeout(800);
// no automatic next round, so the explanation stays up
await page.evaluate(() => {
  const s = globalThis.__session.model.lobby.settings;
  globalThis.__session.send({ SetSettings: { ...s, auto_start_round: null } });
});
await send(page, { SetAutopilot: "Level1" });
await send(page, "StartMatch");
let found = false;
for (let k = 0; k < 40 && !found; k++) {
  await page.waitForFunction(() => globalThis.__session.model.lobby?.game?.match?.round, null, { timeout: 20000 }).catch(() => {});
  await page.waitForFunction(() => !globalThis.__session.model.lobby?.game?.match?.round, null, { timeout: 30000 }).catch(() => {});
  const end = await page.evaluate(() => globalThis.__session.model.lobby?.game?.match?.lastRoundEnd);
  if (end && typeof end === "object" && "ErrorReported" in end) found = true;
  else await send(page, "StartRound");
}
await page.waitForTimeout(2200);
await page.screenshot({ path: `${out}/verdict.png` });
await page.getByRole("tab", { name: "LOG" }).click();
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/log.png` });
console.log("error round found:", found);
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
