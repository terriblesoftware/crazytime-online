// A long exploratory session in the minimal look, screenshotting everything a player can reach.
// Not a pass/fail test: it records problems (console errors, failed expectations) and leaves
// screenshots to look through.
// usage: node qa-minimal.mjs <out-dir> [width] [height]
import { launch, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "qa-minimal");
const width = Number(process.argv[3] ?? 390);
const height = Number(process.argv[4] ?? 844);
const notes = [];
const note = (ok, what) => {
  if (!ok) notes.push(what);
};
let n = 0;
const shot = async (page, name) => {
  n++;
  await page.screenshot({ path: `${out}/${String(n).padStart(2, "0")}-${name}.png` });
};

const { browser, page, problems } = await launch({ width, height });
await page.addInitScript(() => {
  if (!localStorage.getItem("chaoz.settings")) localStorage.setItem("chaoz.settings", JSON.stringify({ look: "minimal" }));
});
await page.goto("http://localhost:5173/");
await page.waitForTimeout(900);
const tall = height > width;
const openMenu = async () => {
  if (await page.getByRole("button", { name: "Menu" }).count()) await page.getByRole("button", { name: "Menu" }).first().click();
  await page.waitForTimeout(250);
};
const closeMenu = async () => {
  const close = page.locator(".sheet").getByRole("button", { name: "Close" });
  if (await close.count()) await close.click();
  await page.waitForTimeout(200);
};
const tab = async (name) => {
  await page.locator("[role=tab]", { hasText: name }).first().click();
  await page.waitForTimeout(250);
};

// ---- start screen: a bad code, the settings sheet
await page.locator("#m-code").fill("ab0");
await page.getByRole("button", { name: "JOIN" }).click();
await page.waitForTimeout(200);
await shot(page, "start-bad-code");
note((await page.locator(".hint").innerText()).length > 0, "start: no hint for a bad code");
await page.getByRole("button", { name: "CLIENT SETTINGS" }).click();
await page.waitForTimeout(200);
await shot(page, "start-settings");
await page.locator(".sheet").getByRole("button", { name: "Close" }).click();
await page.locator("#m-code").fill("");

// ---- host, alone
await page.getByRole("button", { name: "HOST GAME" }).click();
await page.waitForFunction(() => globalThis.__session.model.lobby !== null);
await page.waitForTimeout(500);
await shot(page, "lobby-alone");

// the invite opens over the table and closes again
await page.getByRole("button", { name: "INVITE" }).first().click();
await page.waitForTimeout(200);
await shot(page, "lobby-invite");
await page.locator(".invite-pop").getByRole("button", { name: "Close" }).click();
const cloth = () => page.evaluate(() => document.querySelector(".dial")?.getBoundingClientRect().width);
const lobbyCloth = await cloth();

// ---- bots from the menu
await openMenu();
if (!tall || true) await tab("LOBBY");
for (let i = 0; i < 4; i++) {
  await page.getByRole("button", { name: "Add a bot" }).click();
  await page.waitForTimeout(150);
}
await page.waitForTimeout(300);
await shot(page, "menu-lobby-bots");
note((await page.evaluate(() => globalThis.__session.model.lobby.players.length)) === 5, "adding 4 bots did not give 5 players");
// change a bot's level, pick and kick another
await page.locator(".player .line").nth(1).click();
await page.locator(".player").nth(1).locator("input[type=range]").fill("4.5");
await page.locator(".player").nth(1).locator("input[type=range]").dispatchEvent("change");
await page.waitForTimeout(300);
note(
  (await page.evaluate(() => JSON.stringify(globalThis.__session.model.lobby.players[1].bot))) === '{"accuracy":4.5,"speed":4.5}',
  "a bot's level 4.5 did not stick",
);
await page.locator(".player .line").nth(4).click();
await page.waitForTimeout(150);
await shot(page, "menu-lobby-picked");
await page.getByRole("button", { name: "Kick" }).click();
await page.waitForTimeout(400);
note((await page.evaluate(() => globalThis.__session.model.lobby.players.length)) === 4, "kick did not remove the picked bot");
// rename, skin (under your own name)
await page.locator(".player .line").nth(0).click();
await page.getByRole("button", { name: "Change name" }).first().click();
await page.locator("input[aria-label='YOUR NAME']").fill("Tester");
await page.getByRole("button", { name: "Save" }).click();
await page.waitForTimeout(300);
note((await page.evaluate(() => globalThis.__session.model.lobby.players[0].name)) === "Tester", "rename failed");
await page.getByRole("button", { name: "Skin tone 4" }).click();
await page.waitForTimeout(300);
await shot(page, "menu-lobby-you");

// lobby settings: a long turn timeout, auto rounds quick
await tab("SETUP");
await page.locator("label", { hasText: "Time for a turn" }).locator("input").fill("60");
await page.locator("label", { hasText: "Next round" }).locator("input").fill("2");
await shot(page, "menu-setup");
await page.getByRole("button", { name: "Apply" }).click();
await page.waitForTimeout(300);
note(
  (await page.evaluate(() => globalThis.__session.model.lobby.settings.action_timeout_rate)) === 60000,
  "settings apply did not reach the server",
);
await tab("DEVICE");
await shot(page, "menu-client");
await tab("MATCH");
await shot(page, "menu-match-empty");
await closeMenu();

// ---- play: start the match, play some turns by hand, then let the server play for you
await page.getByRole("button", { name: "START MATCH" }).click();
await page.waitForFunction(() => globalThis.__session.model.lobby.game?.match?.round);
await page.waitForTimeout(1300);
await shot(page, "round-start");
note(Math.abs((await cloth()) - lobbyCloth) < 1, `the table changed size when the match started: ${lobbyCloth} → ${await cloth()}`);
// tapping your pile does nothing in the minimal look; LAY lays
await page.locator(".seat.you .slot").click();
await page.waitForTimeout(300);
note((await page.evaluate(() => globalThis.__session.log.filter((e) => e.text.startsWith("Tester: laid")).length)) === 0, "tapping the pile laid a card");
await page.getByRole("button", { name: "Lay a card only" }).click();
await page.waitForTimeout(250);
await shot(page, "card-popped-up");
await page.waitForTimeout(600);
await shot(page, "laid-by-pile");
await page.getByRole("button", { name: "The name of this rule" }).click();
await page.waitForTimeout(150);
await shot(page, "rule-name-typed");
await page.getByRole("button", { name: "Delete a digit" }).click();
await page.waitForTimeout(500);

await send(page, { SetAutopilot: "Level2" });
const seen = new Set();
for (let i = 0; i < 40; i++) {
  await page.waitForTimeout(1500);
  const state = await page.evaluate(() => {
    const s = globalThis.__session.model.lobby;
    const p = globalThis.__play;
    return {
      verdict: p.showVerdict,
      reveal: p.reveals.length > 0,
      splash: p.splash !== null,
      match: s.game?.match !== null,
      round: s.game?.match?.round !== null,
    };
  });
  const key = state.reveal ? "reveal" : state.splash ? "splash" : state.verdict ? "verdict" : !state.match ? "between-matches" : state.round ? "round" : "between-rounds";
  if (!seen.has(key) || i % 8 === 0) {
    seen.add(key);
    await shot(page, `auto-${key}`);
  }
  if (state.reveal) {
    await page.locator(".reveal").click();
  }
  if (!state.match && i > 6) break;
}
note(seen.has("verdict"), "never saw a verdict in 60 s of play");
await send(page, { SetAutopilot: null });

// ---- the menu during a match, every tab
await openMenu();
for (const name of ["MATCH", "LOG", "LOBBY", "SETUP", "DEVICE"]) {
  await tab(name);
  await shot(page, `menu-${name.toLowerCase()}`);
}
await closeMenu();

// ---- a second player joins mid-match and watches
const code = await page.evaluate(() => globalThis.__session.model.lobby.code);
const second = await launch({ width, height });
await second.page.addInitScript(() => localStorage.setItem("chaoz.settings", JSON.stringify({ look: "minimal" })));
await second.page.goto(`http://localhost:5173/#${code}`);
await second.page.waitForFunction(() => globalThis.__session?.model.lobby !== null, null, { timeout: 8000 });
await second.page.waitForTimeout(1200);
await second.page.screenshot({ path: `${out}/${String(++n).padStart(2, "0")}-second-player.png` });
for (const p of second.problems) notes.push(`second: ${p}`);
await second.browser.close();

// ---- leave
await openMenu();
await page.getByRole("button", { name: "LEAVE LOBBY" }).click();
await page.waitForTimeout(150);
await shot(page, "leave-ask");
await page.getByRole("button", { name: "Leave", exact: true }).click();
await page.waitForTimeout(600);
await shot(page, "left");
note((await page.evaluate(() => globalThis.__session.model.lobby)) === null, "leaving did not leave");

for (const p of problems) notes.push(p);
console.log(notes.length ? `NOTES\n${notes.join("\n")}` : "no notes");
await browser.close();
