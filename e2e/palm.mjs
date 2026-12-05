// Screenshots a palm-up hit and a flat-hand hit on the stop card, and the hand menu.
import { launch, hostWithBots, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "palm");
const { browser, page, problems } = await launch();
const shot = async (name, hit) => {
  await hostWithBots(page, "http://localhost:5173/", ["Rookie", "Rookie", "Rookie"]);
  await page.getByRole("button", { name: "START GAME" }).click();
  await page.waitForTimeout(600);
  await send(page, "StartMatch");
  await page.waitForFunction(() => globalThis.__session.model.lobby?.game?.match?.round, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  await send(page, { PerformAction: { Hit: hit } });
  await page.waitForTimeout(450);
  const box = await page.locator(".square").boundingBox();
  await page.screenshot({ path: `${out}/${name}.png`, clip: { x: box.x + box.width * 0.3, y: box.y + box.height * 0.3, width: box.width * 0.4, height: box.height * 0.45 } });
  await send(page, "LeaveLobby");
  await page.waitForTimeout(500);
};
await shot("palm", "UpsideDown");
await shot("flat", "Single");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
