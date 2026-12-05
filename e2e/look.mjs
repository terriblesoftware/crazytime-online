// Screenshots of the game table mid-round (calm and with the portal melting) for visual review.
import { launch, hostWithBots, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "look");
const { browser, page, problems } = await launch({ width: Number(process.env.VW ?? 1600), height: Number(process.env.VH ?? 900) });
await hostWithBots(page, "http://localhost:5173/", ["Casual", "Casual", "Casual", "Casual", "Casual"]);
await page.getByRole("button", { name: "START GAME" }).click();
await page.waitForTimeout(800);
await send(page, "AddNewRule");
await send(page, "AddNewRule");
await page.waitForTimeout(300);
await page.mouse.click(5, 5);
await page.waitForTimeout(800);
await send(page, { SetAutopilot: "Casual" });
await send(page, "StartMatch");
await page.waitForFunction(() => globalThis.__session.model.lobby?.game?.match?.round, null, { timeout: 15000 });
await page.waitForTimeout(5200);
await page.screenshot({ path: `${out}/calm.png` });
await page.evaluate(() => globalThis.__table.urgency(0.95));
await page.waitForTimeout(120);
const box = await page.locator(".square").boundingBox();
await page.screenshot({ path: `${out}/melt.png`, clip: { x: box.x, y: box.y, width: box.width * 0.35, height: box.height * 0.35 } });
await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.88);
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/error-hover.png`, clip: { x: box.x, y: box.y + box.height * 0.65, width: box.width * 0.4, height: box.height * 0.35 } });
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
