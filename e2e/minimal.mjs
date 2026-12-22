// The minimal look (D89) on a phone held upright, a phone on its side and a desktop: start screen,
// lobby, a match played from the on-screen keypad, the menu sheet and its tabs, a reported mistake.
// usage: node minimal.mjs <out-dir> [scheme: dark|light] [shape: phone|desktop|side, else all]
import { launch, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "minimal");
const scheme = process.argv[3] ?? "dark";
const fail = [];
const check = (ok, what) => {
  if (!ok) fail.push(what);
};

async function open(viewport, name) {
  const { browser, page, problems } = await launch(viewport);
  await page.emulateMedia({ colorScheme: scheme });
  await page.addInitScript(() => {
    localStorage.setItem("chaoz.settings", JSON.stringify({ look: "minimal" }));
  });
  await page.goto("http://localhost:5173/");
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/${name}-1-start.png` });
  check((await page.locator("html.min").count()) === 1, `${name}: html.min missing`);
  await page.getByRole("button", { name: "HOST GAME" }).click();
  await page.waitForFunction(() => globalThis.__session.model.lobby !== null, null, { timeout: 5000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/${name}-2-lobby-alone.png` });
  for (const level of ["Level2", "Level2", "Level2", "Level2", "Level2"]) {
    await page.evaluate((l) => globalThis.__session.addBot(l), level);
    await page.waitForTimeout(120);
  }
  // slow bots, a long turn timeout and no automatic next round, so the checks below happen mid-round
  await page.waitForTimeout(400);
  return { browser, page, problems };
}

async function play(page, name) {
  const lobby = await page.evaluate(() => globalThis.__session.model.lobby);
  await send(page, { SetSettings: { ...lobby.settings, action_timeout_rate: 120000, auto_start_round: null } });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/${name}-3-lobby.png` });
  await send(page, "StartMatch");
  await send(page, "StartRound");
  await page.waitForFunction(() => globalThis.__session.model.lobby.game?.match?.round, null, { timeout: 8000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${name}-4-round.png` });
  // type on the keypad: 1, 3 → 01:30, then SAY
  await page.getByRole("button", { name: "1", exact: true }).click();
  await page.getByRole("button", { name: "3", exact: true }).click();
  const shown = await page.locator("output.time").textContent();
  check(shown?.includes("01:30"), `${name}: typed 13 should show 01:30, got ${shown}`);
  await page.screenshot({ path: `${out}/${name}-5-typed.png` });
  const before = await page.evaluate(() => globalThis.__session.log.length);
  await page.getByRole("button", { name: "Say the time only" }).click();
  // (no pause here: a bot may report the wrong time, which ends the round before the hit below)
  const said = await page
    .waitForFunction((n) => globalThis.__session.log.slice(n).some((e) => e.text.includes("said 01:30")), before, { timeout: 3000 })
    .then(() => true, () => false);
  check(said, `${name}: SAY did not reach the server`);
  // a hit, so a hand lands on the stop card
  await page.getByRole("button", { name: "Hit with both hands" }).click();
  // (looked for at once: a bot's report turns the table red, which hides the hands for a second)
  const hands = await page
    .waitForFunction(() => document.querySelectorAll(".hand").length >= 2, null, { timeout: 3000 })
    .then(() => true, () => false);
  check(hands, `${name}: both hands should show on the stop card`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${name}-6-hit.png` });
  // report an error: the table turns red, then the verdict lies over the keys
  await page.keyboard.press("e");
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${name}-7-splash.png` });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${name}-8-verdict.png` });
  check((await page.locator(".verdict").count()) === 1, `${name}: no verdict popup`);
  await page.locator(".dismiss").click();
  await page.waitForTimeout(300);
}

async function rules(page, name) {
  const strip = page.locator("button.strip");
  if ((await strip.count()) > 0) {
    await strip.click();
    await page.waitForTimeout(300);
  }
  await page.locator(".rule .row").first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${name}-9-rules.png` });
  check((await page.locator(".then").count()) === 1, `${name}: opening a rule does not turn up its second card`);
  await page.locator(".rule.on .row").click();
  if ((await strip.count()) > 0) await strip.click();
  await page.waitForTimeout(200);
}

async function menu(page, name) {
  const button = page.getByRole("button", { name: "Menu" });
  if ((await button.count()) > 0) await button.first().click();
  await page.waitForTimeout(300);
  for (const tab of ["LOG", "LOBBY", "SETUP", "DEVICE", "MATCH"]) {
    await page.getByRole("tab", { name: tab }).click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${out}/${name}-10-menu-${tab.toLowerCase()}.png` });
  }
  const close = page.locator(".sheet").getByRole("button", { name: "Close" });
  if ((await close.count()) > 0) await close.first().click();
}

// switch to the classic look mid-match from the menu, and back: the game carries on
async function switchLooks(page, name) {
  if (name !== "desktop") return;
  const inMatch = () => page.evaluate(() => globalThis.__session.model.lobby?.game?.match !== null);
  await page.getByRole("tab", { name: "DEVICE" }).click();
  await page.getByRole("button", { name: "Switch theme" }).click();
  await page.locator("button.classic").click();
  // the classic table's first mount sets up its renderer: give it time under load
  await page.locator(".square").waitFor({ timeout: 25000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/${name}-11-classic.png` });
  check((await page.locator("html.min").count()) === 0, "classic: html.min still set");
  check(await inMatch(), "switching looks lost the match");
  await page.evaluate(() => globalThis.__session.saveSettings({ look: "minimal" }));
  await page.locator(".table").waitFor({ timeout: 10000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${name}-12-back.png` });
  check(await inMatch(), "switching back lost the match");
}

for (const [name, viewport] of [
  ["phone", { width: 390, height: 844 }],
  ["desktop", { width: 1440, height: 900 }],
  ["side", { width: 844, height: 390 }],
]) {
  if (process.argv[4] && process.argv[4] !== name) continue;
  const { browser, page, problems } = await open(viewport, name);
  await play(page, name);
  await rules(page, name);
  await menu(page, name);
  await switchLooks(page, name);
  for (const p of problems) fail.push(`${name}: ${p}`);
  await browser.close();
}

console.log(fail.length ? `FAIL minimal\n${fail.join("\n")}` : "PASS minimal");
