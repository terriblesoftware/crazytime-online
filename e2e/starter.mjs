// Screenshot right after a round starts: the starter's pile should be framed.
import { launch, hostWithBots, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "starter");
const { browser, page, problems } = await launch();
await hostWithBots(page, "http://localhost:5173/", ["Rookie", "Rookie", "Rookie", "Rookie"]);
await page.getByRole("button", { name: "START GAME" }).click();
await page.waitForTimeout(600);
await send(page, "StartMatch");
await page.waitForFunction(() => globalThis.__session.model.lobby?.game?.match?.round, null, { timeout: 15000 });
await page.waitForTimeout(250);
const box = await page.locator(".square").boundingBox();
await page.screenshot({ path: `${out}/start.png`, clip: box });
console.log("starter:", await page.evaluate(() => globalThis.__session.model.lobby.game.match.round.starter));
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
