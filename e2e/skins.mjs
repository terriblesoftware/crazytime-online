// The Lobby tab's skin picker: pick a fantasy tone and a sleeve, screenshot the tab.
import { launch, hostWithBots, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "skins");
const { browser, page, problems } = await launch();
await hostWithBots(page, "http://localhost:5173/", ["Casual"]);
await page.getByRole("button", { name: "Skin tone 4" }).click();
await page.getByRole("button", { name: "Sleeve colour 5" }).click();
await page.waitForTimeout(400);
const skin = await page.evaluate(() => {
  const l = globalThis.__session.model.lobby;
  return JSON.stringify(l.players.find((p) => p.id === l.you).skin);
});
console.log("my skin:", skin);
const side = await page.locator("aside.side").boundingBox();
await page.screenshot({ path: `${out}/tab.png`, clip: side });
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
