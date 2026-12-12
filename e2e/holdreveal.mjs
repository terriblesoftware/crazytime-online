// While a player's card is being revealed, hovering their pile keeps that card up (zoomed) instead
// of lifting their previous card; leaving the pile lets it land. (Everyone plays on autopilot; we
// hover a bot's pile and wait for its next reveal.)
import { launch, hostWithBots, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "holdreveal");
const { browser, page, problems } = await launch({ width: 1600, height: 900 });
const fail = (m) => problems.push(m);
const table = (fn, arg) => page.evaluate(([f, a]) => globalThis.__table[f](a), [fn, arg]);
await hostWithBots(page, "http://localhost:5173/", ["Level4", "Level4", "Level4"]);
await page.waitForTimeout(600);
await send(page, { SetAutopilot: "Level4" });
await send(page, "StartMatch");
// a bot with a card on the table
const bot = await page
  .waitForFunction(
    () => {
      const lobby = globalThis.__session.model.lobby;
      const round = lobby?.game?.match?.round;
      if (!round) return null;
      const entry = Object.entries(round.revealed).find(
        ([id, cards]) => cards.length > 0 && Number(id) !== lobby.you,
      );
      return entry ? Number(entry[0]) : null;
    },
    null,
    { timeout: 30000 },
  )
  .then((h) => h.jsonValue());
const at = await table("revealedAt", bot);
await page.mouse.move(at.x, at.y);
// its next card: wait for the reveal to start, then check it is still up after the usual time
await page
  .waitForFunction((b) => globalThis.__table.revealing().includes(b), bot, { timeout: 30000, polling: 20 })
  .catch(() => fail("the bot did not reveal a card in time"));
if ((await table("lifted")) === bot) fail("its old card should not be up while the new one is revealed");
await page.waitForTimeout(1500); // the reveal itself takes 950 ms
await page.screenshot({ path: `${out}/held.png` });
const roundOn = await page.evaluate(() => !!globalThis.__session.model.lobby.game.match?.round);
if (roundOn && !(await table("revealing")).includes(bot)) fail("the revealing card should stay up while its pile is hovered");
await page.mouse.move(5, 450);
// it lands within moments (a fast bot may already be revealing its next card, so watch for the gap)
await page
  .waitForFunction((b) => !globalThis.__table.revealing().includes(b), bot, { timeout: 1000, polling: 10 })
  .catch(() => fail("leaving the pile should let the card land"));
console.log(problems.length ? "FAIL" : "PASS", "hovering holds a revealing card", roundOn ? "" : "(round ended meanwhile)");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
