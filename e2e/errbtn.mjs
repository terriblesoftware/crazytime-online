// Close-ups of the ERROR button: resting, hovered (glass up), and pressed.
import { launch, hostWithBots, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "errbtn");
const { browser, page, problems } = await launch({ width: 1600, height: 900 });
await page.emulateMedia({ reducedMotion: "no-preference" });
await hostWithBots(page, "http://localhost:5173/", ["Rookie", "Rookie"]);
await page.getByRole("button", { name: "START GAME" }).click();
await page.waitForTimeout(600);
await send(page, "StartMatch");
await page.waitForFunction(() => globalThis.__session.model.lobby?.game?.match?.round, null, { timeout: 15000 });
const unit = page.locator(".unit");
const b = await unit.boundingBox();
const clip = { x: b.x - 30, y: b.y - 30, width: b.width + 60, height: b.height + 60 };
await page.mouse.move(10, 10);
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/1-rest.png`, clip });
await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
await page.waitForTimeout(450);
await page.screenshot({ path: `${out}/2-hover.png`, clip });
await page.mouse.down();
await page.waitForTimeout(120);
await page.screenshot({ path: `${out}/3-pressed.png`, clip });
await page.mouse.up();

// F still hits while the clock is open mid-typing, and closes the clock
// the press above reported an error and ended the round: wait for the next one
await page.waitForFunction(() => !globalThis.__session.model.lobby?.game?.match?.round, null, { timeout: 15000 });
await page.waitForFunction(() => globalThis.__session.model.lobby?.game?.match?.round, null, { timeout: 15000 });
await page.evaluate(() => document.activeElement?.blur());
await page.mouse.move(10, 10);
// no Space needed: typing a digit opens the clock
await page.keyboard.press("1");
const opened = await page.locator(".clock").getAttribute("class");
console.log(opened.includes("on") ? "PASS" : "FAIL", "typing a digit opens the clock");
const before = await page.evaluate(() => globalThis.__session.log.filter((e) => e.text.startsWith("Player #1: hit")).length);
await page.keyboard.press("s");
await page.waitForTimeout(400);
const after = await page.evaluate(() => globalThis.__session.log.filter((e) => e.text.startsWith("Player #1: hit")).length);
const lcd = await page.locator(".clock").getAttribute("class");
console.log(after > before ? "PASS" : "FAIL", "S hits (one hand) while typing in the clock");
console.log(lcd.includes("on") ? "FAIL" : "PASS", "the clock closes after the hit");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
