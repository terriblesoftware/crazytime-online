// Switching between the classic and minimal looks keeps what you were doing (D89): the sidebar
// tab, the player picked in the lobby list, the rule being read, the half-typed time. Also the
// minimal look's colours (dark by default; system / dark / light).
// usage: node looks.mjs <out-dir>
import { launch, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "looks");
const fail = [];
const check = (ok, what) => {
  if (!ok) fail.push(what);
};
const { browser, page, problems } = await launch({ width: 1440, height: 900 });
await page.emulateMedia({ colorScheme: "light" });
await page.goto("http://localhost:5173/");
await page.waitForTimeout(800);
const look = (l) => page.evaluate((v) => globalThis.__session.saveSettings({ look: v }), l);
const state = () =>
  page.evaluate(() => {
    const panel = globalThis.__panel;
    const play = globalThis.__play;
    return { chosen: panel.chosen, picked: panel.picked, rule: panel.rule, clock: JSON.stringify(play.clock) };
  });
const selectedTab = async () => (await page.locator('[role=tab][aria-selected=true]').first().getAttribute("title")) ??
  (await page.locator('[role=tab][aria-selected=true]').first().innerText());

// dark by default, whatever the system says
await look("minimal");
await page.waitForTimeout(300);
const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
check((await bg()) === "rgb(22, 17, 48)", `minimal should start dark, got ${await bg()}`);
await page.evaluate(() => globalThis.__session.saveSettings({ theme: "system" }));
await page.waitForTimeout(100);
check((await bg()) === "rgb(238, 233, 252)", `system (light) should be light, got ${await bg()}`);
await page.evaluate(() => globalThis.__session.saveSettings({ theme: "light" }));
await page.emulateMedia({ colorScheme: "dark" });
await page.waitForTimeout(100);
check((await bg()) === "rgb(238, 233, 252)", `light should stay light on a dark system, got ${await bg()}`);
await page.evaluate(() => globalThis.__session.saveSettings({ theme: "system" }));
await page.waitForTimeout(100);
check((await bg()) === "rgb(22, 17, 48)", `system (dark) should be dark, got ${await bg()}`);
await page.evaluate(() => globalThis.__session.saveSettings({ theme: "dark" }));

// a lobby with bots, played in the classic look
await look("classic");
await page.getByRole("button", { name: "HOST GAME" }).click();
await page.locator(".square").waitFor();
for (let i = 0; i < 3; i++) {
  await page.evaluate(() => globalThis.__session.addBot("Level2"));
  await page.waitForTimeout(120);
}
const lobby = await page.evaluate(() => globalThis.__session.model.lobby);
await send(page, { SetSettings: { ...lobby.settings, action_timeout_rate: 120000 } });

/** what the minimal look calls a tab (the classic one: SETUP, or its own name) */
const minimalName = (tab) => ({ settings: "setup", client: "device" })[tab] ?? tab;
// every tab, both ways
for (const tab of ["match", "log", "lobby", "settings", "client"]) {
  await look("classic");
  await page.locator(".square").waitFor();
  await page.locator(`.side [role=tab][title="${tab === "settings" ? "SETUP" : tab.toUpperCase()}"]`).click();
  await look("minimal");
  await page.locator(".table").waitFor();
  const shown = await page.locator(".side [role=tab][aria-selected=true]").innerText();
  check(shown.trim().toLowerCase() === minimalName(tab), `classic ${tab} → minimal showed ${shown}`);
  await page.locator(".side [role=tab]", { hasText: minimalName(tab) }).click();
  await look("classic");
  await page.locator(".square").waitFor();
  const back = await page.locator(".side [role=tab][aria-selected=true]").getAttribute("title");
  check(back === (tab === "settings" ? "SETUP" : tab.toUpperCase()), `minimal ${tab} → classic showed ${back}`);
}

// the picked player and the rule in the reader carry over
await page.locator(`.side [role=tab][title="LOBBY"]`).click();
await page.locator(".players li").nth(1).click();
await page.locator(".rack [data-rule]").first().click();
await page.waitForTimeout(600);
const before = await state();
await look("minimal");
await page.locator(".table").waitFor();
await page.waitForTimeout(300);
const after = await state();
check(before.picked !== null && after.picked === before.picked, `picked player lost: ${before.picked} → ${after.picked}`);
check(before.rule !== null && after.rule === before.rule, `rule in the reader lost: ${before.rule} → ${after.rule}`);
check((await page.locator("li.picked").count()) === 1, "minimal does not show the picked player");
check((await page.locator(".rule.on .then").count()) === 1, "minimal does not show the rule being read");
await page.screenshot({ path: `${out}/1-minimal-carried.png` });

// a half-typed time carries over mid-round
await send(page, "StartMatch");
await page.waitForFunction(() => globalThis.__session.model.lobby.game?.match?.round, null, { timeout: 8000 });
await page.waitForTimeout(800);
await page.keyboard.press("1");
await page.keyboard.press("3");
await look("classic");
await page.locator(".square").waitFor();
await page.waitForTimeout(300);
const typed = await state();
check(typed.clock.includes('"digits":"13"'), `typed time lost switching looks: ${typed.clock}`);
await page.screenshot({ path: `${out}/2-classic-typed.png` });
await look("minimal");
await page.waitForTimeout(300);
check((await page.locator("output.time").innerText()).includes("01:30"), "minimal display lost the typed time");
await page.screenshot({ path: `${out}/3-minimal-typed.png` });

for (const p of problems) fail.push(p);
console.log(fail.length ? `FAIL looks\n${fail.join("\n")}` : "PASS looks");
await browser.close();
