// Full-resolution screenshots of every state of the minimal look, for a close look at each:
// start, lobby, invite, rules, a round, hits, the verdict, a new rule, a won match, the menu.
// usage: node ux.mjs <out-dir> [width] [height] [scheme: dark|light]
import { launch, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "ux");
const width = Number(process.argv[3] ?? 390);
const height = Number(process.argv[4] ?? 844);
const theme = process.argv[5] ?? "dark";
const { browser, page, problems } = await launch({ width, height });
await page.addInitScript((th) => {
  localStorage.setItem("chaoz.settings", JSON.stringify({ look: "minimal", theme: th, name: "Ana" }));
}, theme);
let n = 0;
const shot = async (name) => {
  await page.screenshot({ path: `${out}/${String(++n).padStart(2, "0")}-${name}.png` });
};
const wait = (ms) => page.waitForTimeout(ms);
const menu = async (tab) => {
  // a phone's menu opens as a sheet (once); wide screens show the tabs beside the table
  const button = page.getByRole("button", { name: "Menu" });
  if ((await page.locator(".sheet").count()) === 0 && (await page.locator(".side").count()) === 0 && (await button.count()))
    await button.first().click();
  await page.locator("[role=tab]", { hasText: tab }).first().click();
  await wait(250);
};
const closeMenu = async () => {
  const close = page.locator(".sheet").getByRole("button", { name: "Close" });
  if (await close.count()) await close.click();
  await wait(200);
};

await page.goto("http://localhost:5173/");
await wait(900);
await shot("start");
await page.getByRole("button", { name: "HOST GAME" }).click();
await page.waitForFunction(() => globalThis.__session.model.lobby !== null);
await wait(700);
await shot("lobby-alone");
for (let i = 0; i < 4; i++) {
  await page.evaluate(() => globalThis.__session.addBot("Level2"));
  await wait(150);
}
await wait(400);
await shot("lobby-five");
await page.getByRole("button", { name: "INVITE" }).first().click();
await wait(200);
await shot("lobby-invite");
await page.locator(".invite-pop").getByRole("button", { name: "Close" }).click();

// rules: open the bar (phones) and a rule
const strip = page.locator("button.strip");
if (await strip.count()) await strip.click();
await wait(250);
await page.locator(".rule .row").first().click();
await wait(300);
await shot("rules-open");
await page.locator(".rule.on .row").click();
if (await strip.count()) await strip.click();

// a new rule arrives (the host adds one)
await send(page, "AddNewRule");
await wait(900);
await shot("new-rule");
await page.locator(".reveal").click();
await wait(400);

// a short match: two cards each, quick rounds
const lobby = await page.evaluate(() => globalThis.__session.model.lobby);
await send(page, {
  SetSettings: { ...lobby.settings, n_cards_per_player: 2, auto_start_round: 1500, action_timeout_rate: 60000 },
});
await wait(200);
await send(page, "StartMatch");
await page.waitForFunction(() => globalThis.__session.model.lobby.game?.match?.round);
await wait(1300);
await shot("round-start");
await page.keyboard.press("1");
await page.keyboard.press("3");
await wait(150);
await shot("typed");
await page.keyboard.press("n");
await wait(150);
await shot("typed-phrase");
await page.keyboard.press("Escape");
await page.evaluate(() => globalThis.__session.act({ Hit: "UpsideDown" }));
await wait(350);
await shot("hit-palm-up");

// the server plays for you until the match ends
await send(page, { SetAutopilot: "Level2" });
let shotVerdict = false;
let shotReveal = false;
for (let i = 0; i < 80; i++) {
  await wait(500);
  const s = await page.evaluate(() => ({
    verdict: globalThis.__play.showVerdict,
    reveal: Object.keys(document.querySelectorAll(".pop")).length > 0,
    match: globalThis.__session.model.lobby.game?.match !== null,
    newRule: globalThis.__play.reveals.length > 0,
  }));
  if (s.reveal && !shotReveal) {
    shotReveal = true;
    await shot("card-up");
  }
  if (s.verdict && !shotVerdict) {
    shotVerdict = true;
    await shot("verdict");
  }
  if (s.newRule) {
    await shot("match-won-new-rule");
    await page.locator(".reveal").click();
    await wait(400);
  }
  if (!s.match) break;
}
await send(page, { SetAutopilot: null });
await wait(600);
await shot("match-over");

for (const tab of ["MATCH", "LOG", "LOBBY", "SETUP", "DEVICE"]) {
  await menu(tab);
  await shot(`menu-${tab.toLowerCase()}`);
}
await closeMenu();
console.log(problems.length ? problems.join("\n") : "no problems");
await browser.close();
