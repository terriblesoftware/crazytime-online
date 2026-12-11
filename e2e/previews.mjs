// Screenshots of each look in the middle of a match, for the look chooser's previews
// (web/public/art/looks; scaled down to 400×250, the reference screen's proportions). usage: node previews.mjs <out-dir>
import { launch, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "previews");
for (const look of ["classic", "minimal"]) {
  // the UI's reference screen (web/src/ui/zoom): every screen of this shape looks like this
  const { browser, page } = await launch({ width: 1600, height: 1000 });
  await page.addInitScript((l) => {
    localStorage.setItem("chaoz.settings", JSON.stringify({ look: l, lookChosen: true, name: "You" }));
  }, look);
  await page.goto("http://localhost:5173/");
  await page.waitForTimeout(900);
  await page.getByRole("button", { name: /HOST GAME/i }).click();
  await page.waitForFunction(() => globalThis.__session.model.lobby !== null);
  for (let i = 0; i < 4; i++) {
    await page.evaluate(() => globalThis.__session.addBot("Casual"));
    await page.waitForTimeout(150);
  }
  const lobby = await page.evaluate(() => globalThis.__session.model.lobby);
  await send(page, { SetSettings: { ...lobby.settings, action_timeout_rate: 60000 } });
  await send(page, "StartMatch");
  await page.waitForFunction(() => globalThis.__session.model.lobby.game?.match?.round);
  await send(page, { SetAutopilot: "Casual" });
  // a few cards in, with something happening on the table
  await page.waitForFunction(
    () => Object.values(globalThis.__session.model.lobby.game?.match?.round?.revealed ?? {}).flat().length >= 5,
    null,
    { timeout: 30000 },
  );
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${look}.png` });
  await browser.close();
}
console.log("done");
