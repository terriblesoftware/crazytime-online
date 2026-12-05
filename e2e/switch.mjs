// Hitting twice (one hand, then palm up) shows one hand per player: the latest.
import { launch, hostWithBots, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "switch");
const { browser, page, problems } = await launch();
await hostWithBots(page, "http://localhost:5173/", ["Rookie", "Rookie"]);
await page.getByRole("button", { name: "START GAME" }).click();
await page.waitForTimeout(600);
await send(page, "StartMatch");
await page.waitForFunction(() => globalThis.__session.model.lobby?.game?.match?.round, null, { timeout: 15000 });
await page.waitForTimeout(400);
await page.mouse.move(10, 10);
await page.keyboard.press("s");
await page.waitForTimeout(350);
await page.keyboard.press("d");
await page.waitForTimeout(300);
const box = await page.locator(".square").boundingBox();
await page.screenshot({
  path: `${out}/switch.png`,
  clip: { x: box.x + box.width * 0.3, y: box.y + box.height * 0.3, width: box.width * 0.4, height: box.height * 0.45 },
});
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
