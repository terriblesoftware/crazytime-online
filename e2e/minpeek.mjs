// The minimal look: a revealed pile's top card lifts up to read while hovered (mouse), or after
// a tap until tapped again or anywhere else (touch). usage: node minpeek.mjs [out-dir]
import { launch, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "minpeek");
const { browser, page, problems } = await launch({ width: 1440, height: 900 }, { touch: true });
const fail = (m) => problems.push(m);
await page.addInitScript(() =>
  localStorage.setItem("chaoz.settings", JSON.stringify({ look: "minimal", lookChosen: true })),
);
await page.goto("http://localhost:5173/");
await page.waitForTimeout(800);
await page.getByRole("button", { name: /HOST GAME/i }).click();
await page.waitForFunction(() => globalThis.__session.model.lobby !== null);
for (let i = 0; i < 3; i++) {
  await page.evaluate(() => globalThis.__session.addBot("Level2"));
  await page.waitForTimeout(120);
}
const lobby = await page.evaluate(() => globalThis.__session.model.lobby);
// slow rounds, so the cards stay on the table while we read them
await send(page, { SetSettings: { ...lobby.settings, action_timeout_rate: 60000 } });
await send(page, "StartMatch");
// the server plays your seat too (if you start the round, nobody else may reveal)
await send(page, { SetAutopilot: "Level2" });
const held = () => page.locator(".held").count();
let read = null;
for (let attempt = 0; attempt < 8 && !read; attempt++) {
  await page.waitForTimeout(1500);
  const buttons = page.locator("button.read");
  if ((await buttons.count()) > 0) read = buttons.first();
}
if (!read) fail("no revealed pile to read");
else {
  await read.hover();
  await page.waitForTimeout(300);
  if ((await held()) !== 1) fail("hovering did not lift the card");
  await page.screenshot({ path: `${out}/hover.png` });
  await page.mouse.move(5, 5);
  await page.waitForTimeout(200);
  if ((await held()) !== 0) fail("moving away did not put it back");
  // touch: a tap holds it up, another puts it back; a tap elsewhere too
  const box = await read.boundingBox();
  if (box) {
    const tap = (x, y) => page.touchscreen.tap(x, y);
    await tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(250);
    if ((await held()) !== 1) fail("a tap did not lift the card");
    await tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(250);
    if ((await held()) !== 0) fail("a second tap did not put it back");
    await tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(250);
    await tap(20, 450);
    await page.waitForTimeout(250);
    if ((await held()) !== 0) fail("a tap elsewhere did not put it back");
  }
}
console.log(problems.length ? "FAIL" : "PASS", "reading a pile in the minimal look");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
