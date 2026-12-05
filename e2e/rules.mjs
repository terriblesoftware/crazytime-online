// The rules wall: rack, dispenser, card reader + CRT, shredder. Screenshots each state and
// checks the interactions (click to read, click the wall to eject, dispense, drag to read and shred).
import { launch, hostWithBots, outDir } from "./lib.mjs";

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

await hostWithBots(page, "http://localhost:5173/", ["Casual", "Casual", "Casual"]);
await page.waitForTimeout(800);
const wall = page.locator(".wall");
await wall.screenshot({ path: `${out}/1-idle.png` });

const before = await ruleCount();
await page.locator(".wall .bar").click();
await page.waitForTimeout(450);
await wall.screenshot({ path: `${out}/2-dispensing.png` });
await page.waitForFunction((n) => globalThis.__session.model.lobby.game.rules.length === n + 1, before, { timeout: 5000 }).catch(() => fail("dispense did not add a rule"));
await page.waitForTimeout(1800);
await page.mouse.click(800, 450); // dismiss the reveal: its card flies into the reader
await page.waitForTimeout(200);
await page.screenshot({ path: `${out}/2b-flying.png`, clip: { x: 0, y: 0, width: 800, height: 900 } });
await page.waitForTimeout(1000);
const newest = await page.evaluate(() => String(globalThis.__session.model.lobby.game.rules.at(-1).id));
if ((await page.locator(".reader [data-rule]").getAttribute("data-rule").catch(() => null)) !== newest) fail("a new rule should land in the reader");
await wall.screenshot({ path: `${out}/2c-new-in-reader.png` });
const rackBox = await page.locator(".rack").boundingBox();
await page.mouse.click(rackBox.x + rackBox.width - 6, rackBox.y + rackBox.height - 6);
await page.waitForTimeout(900);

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
await page.locator(".shredder .key.yes").click();
await page.waitForTimeout(500);
await wall.screenshot({ path: `${out}/7-chewing.png` });
await page.waitForTimeout(800);
await wall.screenshot({ path: `${out}/8-chewing.png` });
await page.waitForFunction((n) => globalThis.__session.model.lobby.game.rules.length === n, before, { timeout: 5000 }).catch(() => fail("shred did not remove the rule"));
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/9-page.png` });
console.log(problems.length ? "FAIL" : "PASS", "rules wall");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
