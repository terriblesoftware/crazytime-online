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
// the bots keep playing (and rounds end, taking the cards away): hover a pile that is on the
// table right now, and try again if a round end takes it first
const revealedNow = () =>
  page.evaluate(() => {
    const round = globalThis.__session.model.lobby?.game?.match?.round;
    const entry = round && Object.entries(round.revealed).find(([, cards]) => cards.length > 0);
    return entry ? Number(entry[0]) : null;
  });
let lifted = false;
for (let attempt = 0; attempt < 6 && !lifted; attempt++) {
  await page.waitForFunction(
    () => {
      const round = globalThis.__session.model.lobby?.game?.match?.round;
      return round && Object.values(round.revealed).some((cards) => cards.length > 0);
    },
    null,
    { timeout: 45000 },
  );
  // let a card being revealed settle on its pile
  await page.waitForTimeout(1100);
  const player = await revealedNow();
  if (player === null) continue;
  const at = await page.evaluate((p) => globalThis.__table.revealedAt(p), player);
  await page.mouse.move(at.x, at.y);
  await page.waitForTimeout(350);
  lifted = (await page.evaluate(() => globalThis.__table.lifted())) !== null;
  if (!lifted) await page.mouse.move(5, 5);
}
if (!lifted) fail("hovering did not lift the card");
await page.screenshot({ path: `${out}/lifted.png` });
await page.mouse.move(5, 5);
await page.waitForTimeout(400);
if ((await page.evaluate(() => globalThis.__table.lifted())) !== null) fail("moving away did not put it back");
await page.screenshot({ path: `${out}/back.png` });
// a card held up when the round ends is put away with its pile (it used to stay frozen in the air)
lifted = false;
for (let attempt = 0; attempt < 6 && !lifted; attempt++) {
  await page.waitForFunction(
    () => {
      const round = globalThis.__session.model.lobby?.game?.match?.round;
      return round && Object.values(round.revealed).some((cards) => cards.length > 0);
    },
    null,
    { timeout: 45000 },
  );
  await page.waitForTimeout(1100);
  const player = await revealedNow();
  if (player === null) continue;
  const at = await page.evaluate((p) => globalThis.__table.revealedAt(p), player);
  await page.mouse.move(at.x, at.y);
  await page.waitForTimeout(350);
  lifted = (await page.evaluate(() => globalThis.__table.lifted())) !== null;
}
if (lifted) {
  // end the round while the card is held (the mouse stays where it is)
  await send(page, { PerformAction: "ReportError" });
  await page.waitForFunction(() => !globalThis.__session.model.lobby?.game?.match?.round, null, { timeout: 10000 });
  await page.waitForTimeout(600);
  if ((await page.evaluate(() => globalThis.__table.lifted())) !== null) fail("a card held when the round ended stayed up");
  await page.screenshot({ path: `${out}/round-ended.png` });
} else fail("could not hold a card up to end the round on");
console.log(problems.length ? "FAIL" : "PASS", "peek at a revealed card");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
