// Hovering a revealed card on the table lifts it up to read (upright, at the reveal's size);
// moving away puts it back.
import { launch, hostWithBots, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "peek");
const { browser, page, problems } = await launch({ width: 1600, height: 900 });
const fail = (m) => problems.push(m);
await hostWithBots(page, "http://localhost:5173/", ["Casual", "Casual", "Casual"]);
await page.waitForTimeout(600);
await send(page, { SetAutopilot: "Casual" });
await send(page, "StartMatch");
// wait until some player has a revealed card on the table
const player = await page
  .waitForFunction(
    () => {
      const round = globalThis.__session.model.lobby?.game?.match?.round;
      if (!round) return null;
      const entry = Object.entries(round.revealed).find(([, cards]) => cards.length > 0);
      return entry ? Number(entry[0]) : null;
    },
    null,
    { timeout: 45000 },
  )
  .then((h) => h.jsonValue());
await send(page, { SetAutopilot: null });
await page.waitForTimeout(1500);
const at = await page.evaluate((p) => globalThis.__table.revealedAt(p), player);
await page.mouse.move(at.x, at.y);
await page.waitForTimeout(350);
if ((await page.evaluate(() => globalThis.__table.lifted())) === null) fail("hovering did not lift the card");
await page.screenshot({ path: `${out}/lifted.png` });
await page.mouse.move(5, 5);
await page.waitForTimeout(400);
if ((await page.evaluate(() => globalThis.__table.lifted())) !== null) fail("moving away did not put it back");
await page.screenshot({ path: `${out}/back.png` });
console.log(problems.length ? "FAIL" : "PASS", "peek at a revealed card");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
