// The rules wall: rack, dispenser, card reader + CRT, shredder. Screenshots each state and
// checks the interactions (click to read, click the wall to eject, dispense, drag to read and shred).
import { launch, hostWithBots, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "rules");
const { browser, page, problems } = await launch({ width: 1600, height: 900 });
const fail = (m) => problems.push(m);
const ruleCount = () => page.evaluate(() => globalThis.__session.model.lobby?.game?.rules.length ?? 0);
const centre = async (locator) => {
  const b = await locator.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
async function dragTo(from, to, shot) {
  const a = await centre(from);
  const b = await centre(to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(a.x + ((b.x - a.x) * i) / 12, a.y + ((b.y - a.y) * i) / 12);
  if (shot) await page.screenshot({ path: `${out}/${shot}.png`, clip: { x: 0, y: 0, width: 400, height: 900 } });
  if ((await page.locator(".lifted").count()) !== 1) fail("the card should follow the pointer");
  await page.mouse.up();
}

await hostWithBots(page, "http://localhost:5173/", ["Level2", "Level2", "Level2"]);
await page.waitForTimeout(800);
const wall = page.locator(".wall");
await wall.screenshot({ path: `${out}/1-idle.png` });

const before = await ruleCount();
await page.locator(".wall .bar").click();
await page.waitForTimeout(450);
await wall.screenshot({ path: `${out}/2-dispensing.png` });
await page.waitForFunction((n) => globalThis.__session.model.lobby.game.rules.length === n + 1, before, { timeout: 5000 }).catch(() => fail("dispense did not add a rule"));
await page.waitForTimeout(1800);
// while the reveal shows the new rule, its rack slot is there but empty (never two copies)
const arrivingId = await page.evaluate(() => String(globalThis.__session.model.lobby.game.rules.at(-1).id));
if ((await page.locator(`.rack [data-slot="${arrivingId}"]`).count()) !== 1) fail("no slot for the new rule");
if ((await page.locator(`.rack [data-slot="${arrivingId}"] [data-rule]`).count()) !== 0) fail("the new rule is in the rack before it lands");
await page.mouse.click(800, 450); // dismiss the reveal: its card flies into the rack
await page.waitForTimeout(200);
await page.screenshot({ path: `${out}/2b-flying.png`, clip: { x: 0, y: 0, width: 800, height: 900 } });
await page.waitForTimeout(1000);
const newest = await page.evaluate(() => String(globalThis.__session.model.lobby.game.rules.at(-1).id));
if ((await page.locator(".reader [data-rule]").count()) !== 0) fail("a new rule should not go into the reader");
if ((await page.locator(`.rack [data-rule="${newest}"]`).count()) !== 1) fail("a new rule should land in the rack");
await wall.screenshot({ path: `${out}/2c-new-in-rack.png` });

// hovering does nothing; clicking puts the card in the reader and empties its rack spot
await page.locator(".rack [data-rule]").last().hover();
await page.waitForTimeout(200);
if ((await page.locator(".reader [data-rule]").count()) !== 0) fail("hover should not read a card");
await page.locator(".rack [data-rule]").last().click();
await page.mouse.move(800, 450);
await page.waitForTimeout(700);
if ((await page.locator(".reader [data-rule]").count()) !== 1) fail("card not in the reader");
const screenBefore = await page.locator(".funnel").boundingBox();
await wall.screenshot({ path: `${out}/3-reading.png` });

// the screen never changes size; a click on the bare wall ejects the card
const box = await page.locator(".rack").boundingBox();
await page.mouse.click(box.x + box.width - 6, box.y + box.height - 6);
await page.waitForTimeout(110);
await page.locator(".funnel").screenshot({ path: `${out}/3b-shutdown.png` });
await page.waitForTimeout(800);
await page.locator(".funnel").screenshot({ path: `${out}/3c-off.png` });
if ((await page.locator(".reader [data-rule]").count()) !== 0) fail("wall click did not eject");
const screenAfter = await page.locator(".funnel").boundingBox();
if (Math.abs(screenAfter.height - screenBefore.height) > 0.5) fail(`screen changed size ${screenBefore.height} → ${screenAfter.height}`);

// drag a card into the reader, then the built-in one into the shredder (refused)
await dragTo(page.locator(".rack [data-rule]").first(), page.locator(".reader"), "4-dragging");
await page.waitForTimeout(400);
if ((await page.locator(".reader [data-rule]").getAttribute("data-rule")) !== "0") fail("drag to reader failed");
await dragTo(page.locator(".reader [data-rule]"), page.locator(".shredder"));
await page.waitForTimeout(900);
if ((await ruleCount()) !== before + 1) fail("a built-in rule was shredded");

// dropping the dispensed rule in asks first (and nothing on the wall moves); keeping it puts it back
const layout = () => page.evaluate(() => [".rack", ".shredder", ".grille"].map((q) => document.querySelector(q).getBoundingClientRect().y.toFixed(1)).join());
const steady = await layout();
await dragTo(page.locator(".rack [data-rule]").last(), page.locator(".shredder"), "5-to-shredder");
await page.waitForTimeout(300);
if ((await page.locator(".shredder .yn").count()) !== 1) fail("no confirmation before shredding");
if ((await layout()) !== steady) fail("the wall moved when the confirm keys appeared");
await wall.screenshot({ path: `${out}/6-confirm.png` });
await page.locator(".shredder .key.no").click();
await page.waitForTimeout(300);
if ((await ruleCount()) !== before + 1) fail("KEEP still shredded");
// clicking the shredder feeds it the card in the reader; SHRED chews it up
await page.locator(".rack [data-rule]").last().click();
await page.waitForTimeout(300);
await page.locator(".shredder").click();
await page.waitForTimeout(250);
const cellsBefore = await page.locator(".rack .cell[data-slot]").count();
await page.locator(".shredder .key.yes").click();
await page.waitForTimeout(80);
if ((await page.locator(".rack .cell[data-slot]").count()) !== cellsBefore - 1) fail("the rack slot should go as soon as shredding starts");
await page.waitForTimeout(420);
await wall.screenshot({ path: `${out}/7-chewing.png` });
await page.waitForTimeout(800);
await wall.screenshot({ path: `${out}/8-chewing.png` });
await page.waitForFunction((n) => globalThis.__session.model.lobby.game.rules.length === n, before, { timeout: 5000 }).catch(() => fail("shred did not remove the rule"));
await page.waitForTimeout(500);

// any number of cards stand in the slot, in layers; one confirmation shreds them all
const PILE = 7;
for (let i = 0; i < PILE; i++) {
  await send(page, "AddNewRule");
  await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(700);
}
const three = await ruleCount();
// wait for the dismissed reveals' cards to fly in and land in the rack (slow on a software GPU)
await page
  .waitForFunction((n) => document.querySelectorAll(".rack [data-rule]").length === n, three, { timeout: 15000 })
  .catch(() => fail("the new rules never landed in the rack"));
for (let i = 0; i < PILE; i++) {
  await dragTo(page.locator(".rack [data-rule]").last(), page.locator(".shredder"));
  await page.waitForTimeout(250);
}
if ((await page.locator(".shredder .feeder").count()) !== PILE) fail("all of the cards should wait in the slot");
await wall.screenshot({ path: `${out}/10-pile.png` });
// a shredded card never shows up in the rack again, not even for a moment
await page.evaluate(() => {
  const racked = () => [...document.querySelectorAll(".rack .cell[data-slot]")].map((c) => c.dataset.slot);
  const seen = { fewest: racked().length, back: false };
  globalThis.__racked = seen;
  const look = () => {
    const n = racked().length;
    if (n > seen.fewest) seen.back = true;
    seen.fewest = Math.min(seen.fewest, n);
    requestAnimationFrame(look);
  };
  look();
});
await page.locator(".shredder .key.yes").click();
await page.waitForFunction((n) => globalThis.__session.model.lobby.game.rules.length === n, three - PILE, { timeout: 6000 }).catch(() => fail("not all of them were shredded"));
await page.waitForFunction(() => !document.querySelector(".shredder .feeder"), null, { timeout: 6000 }).catch(() => fail("cards stuck in the shredder"));
await page.waitForTimeout(500);
if (await page.evaluate(() => globalThis.__racked.back)) fail("a shredded card came back to the rack");
await page.screenshot({ path: `${out}/9-page.png` });
console.log(problems.length ? "FAIL" : "PASS", "rules wall");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
