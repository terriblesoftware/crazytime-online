// The Lobby tab's pickers for your hands: a fantasy tone and an accessory, screenshot the tab.
import { launch, hostWithBots, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "skins");
const { browser, page, problems } = await launch();
await hostWithBots(page, "http://localhost:5173/", ["Level2"]);
await page.getByRole("button", { name: "Skin tone 4" }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: "Next accessory" }).click();
await page.waitForTimeout(400);
const skin = await page.evaluate(() => {
  const l = globalThis.__session.model.lobby;
  return JSON.stringify(l.players.find((p) => p.id === l.you).skin);
});
console.log("my skin:", skin);
if (skin !== '{"Human":{"tone":3,"accessory":"OvenMitt"}}')
  problems.push(`picked something else: ${skin}`);
const side = await page.locator("aside.side").boundingBox();
await page.screenshot({ path: `${out}/tab.png`, clip: side });
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
