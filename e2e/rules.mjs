// The rules wall: rack, dispenser, card reader + CRT, shredder. Screenshots each state and
// checks the interactions (click to read, click the wall to eject, dispense, shred).
import { launch, hostWithBots, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "rules");
const { browser, page, problems } = await launch({ width: 1600, height: 900 });
const fail = (m) => problems.push(m);
const ruleCount = () => page.evaluate(() => globalThis.__session.model.lobby?.game?.rules.length ?? 0);
await hostWithBots(page, "http://localhost:5173/", ["Casual", "Casual", "Casual"]);
await page.waitForTimeout(800);
const wall = page.locator(".wall");
await wall.screenshot({ path: `${out}/1-idle.png` });

// dispense: the button below the dispenser slot adds a rule (the reveal still shows)
const before = await ruleCount();
await page.locator(".wall .push").click();
await page.waitForTimeout(250);
await wall.screenshot({ path: `${out}/2-dispensing.png` });
await page.waitForFunction((n) => globalThis.__session.model.lobby.game.rules.length === n + 1, before, { timeout: 5000 }).catch(() => fail("dispense did not add a rule"));
await page.waitForTimeout(1800);
await page.mouse.click(800, 450); // dismiss the reveal
await page.waitForTimeout(1200);

// hover previews on the screen; click puts the card in the reader and empties its rack spot
await page.locator(".rack [data-rule]").last().hover();
await page.waitForTimeout(200);
await wall.screenshot({ path: `${out}/3-hover.png` });
await page.locator(".rack [data-rule]").last().click();
await page.mouse.move(800, 450);
await page.waitForTimeout(400);
if ((await page.locator(".rack .hollow").count()) !== 1) fail("rack spot should be empty");
if ((await page.locator(".reader [data-rule]").count()) !== 1) fail("card not in the reader");
await wall.screenshot({ path: `${out}/4-reading.png` });

// another rule swaps in; a click on the bare wall ejects it
await page.locator(".rack [data-rule]").first().click();
await page.waitForTimeout(300);
const inReader = await page.locator(".reader [data-rule]").getAttribute("data-rule");
if (inReader !== "0") fail(`expected rule 0 in the reader, got ${inReader}`);
const shredLabel = await page.locator(".shred").textContent();
if (!/LOCKED/.test(shredLabel ?? "")) fail(`built-in rule should be locked, shows ${shredLabel}`);
const box = await page.locator(".rack").boundingBox();
await page.mouse.click(box.x + box.width - 6, box.y + box.height - 6);
await page.waitForTimeout(300);
if ((await page.locator(".reader [data-rule]").count()) !== 0) fail("wall click did not eject");

// shred the dispensed rule: two presses
await page.locator(".rack [data-rule]").last().click();
await page.waitForTimeout(300);
await page.locator(".shred").click();
if ((await page.locator(".shred").textContent())?.trim() !== "SHRED?") fail("first press should arm the shredder");
await page.locator(".shred").click();
await page.waitForTimeout(250);
await wall.screenshot({ path: `${out}/6-shredding.png` });
await page.waitForFunction((n) => globalThis.__session.model.lobby.game.rules.length === n, before, { timeout: 5000 }).catch(() => fail("shred did not remove the rule"));
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/7-page.png` });
console.log(problems.length ? "FAIL" : "PASS", "rules wall");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
