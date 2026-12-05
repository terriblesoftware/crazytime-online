// Screenshots of the new-rule reveal, the rules column, the rule peek and a zoomed card.
import { launch, hostWithBots, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "rules");
const { browser, page, problems } = await launch();
await hostWithBots(page, "http://localhost:5173/", ["Casual", "Casual", "Casual"]);
await page.getByRole("button", { name: "START GAME" }).click();
await page.waitForTimeout(800);
await send(page, "AddNewRule");
await page.waitForTimeout(200);
await page.screenshot({ path: `${out}/1-reveal-backs.png` });
await page.waitForTimeout(1300);
await page.screenshot({ path: `${out}/2-reveal-fronts.png` });
await page.mouse.click(10, 10);
await page.waitForTimeout(1200);
await page.locator("[data-rule]").last().hover();
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/3-peek.png` });
await page.mouse.move(800, 450);
await send(page, "StartMatch");
await page.waitForFunction(() => globalThis.__session.model.lobby?.game?.match?.round, null, { timeout: 15000 });
for (let i = 0; i < 30; i++) {
  await page.waitForTimeout(150);
  const zoomed = await page.evaluate(() => globalThis.__table?.tweens() > 0);
  if (zoomed && i > 4) break;
}
await page.screenshot({ path: `${out}/4-card.png` });
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
