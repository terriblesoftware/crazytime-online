// The hatch in the rules wall: the host picks a green and a red card behind it and makes a rule of them.
// Checks opening and leaving, the piles, the slots, ADD RULE (against the server's rules), that removed
// rules' cards come back, and that nobody but the host gets in.
import { launch, hostWithBots, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "hatch");
const url = "http://localhost:5173/";
const { browser, page, problems } = await launch({ width: 1440, height: 960 });
const fail = (m) => problems.push(m);
const rules = () =>
  page.evaluate(() => globalThis.__session.model.lobby.game.rules.map((r) => [r.id, r.criteria.english, r.rule.english]));
const keyhole = async (p) => {
  const b = await p.locator(".lockplate").boundingBox();
  await p.mouse.click(b.x + b.width / 2, b.y + b.height * 0.35);
};
const inside = (p, timeout = 10000) =>
  p.waitForSelector(".cabinet-in.there", { timeout }).then(() => true, () => false);
const outside = () =>
  page.waitForSelector(".hatch .door", { timeout: 10000 }).then(() => true, () => false);
const count = (side) => page.locator(`.pile.${side} .card`).count();
/** the card at this height of a pile (0 top .. 1 bottom) into its slot; returns its text */
async function pick(side, height) {
  const b = await page.locator(`.pile.${side}`).boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height * height, { steps: 6 });
  await page.waitForTimeout(150);
  const label = await page.locator(`.pile.${side}`).getAttribute("aria-label");
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(250);
  if ((await page.locator(`.tray.${side} .put`).count()) !== 1) fail(`no ${side} card in its slot`);
  return label.replace(/^[^:]*: /, "");
}

/** the first key opens the doors at once, the next one goes past them */
async function skipArrival(p) {
  await p.waitForTimeout(500);
  await p.keyboard.press("Shift");
  await p.waitForTimeout(100);
  await p.keyboard.press("Shift");
  await p.waitForSelector(".arrival", { state: "detached", timeout: 15000 });
  await p.waitForTimeout(500);
}

await hostWithBots(page, url, ["Level2", "Level2"]);
await skipArrival(page);
await page.screenshot({ path: `${out}/1-shut.png` });

for (let i = 0; i < 4; i++) {
  await keyhole(page);
  if (!(await inside(page))) fail(`the hatch did not open (${i + 1})`);
  await page.keyboard.press("Escape");
  if (!(await outside())) fail(`the hatch did not shut (${i + 1})`);
}
if (await page.evaluate(() => document.querySelector(".app").style.transform !== "")) fail("the screen is still zoomed");

await keyhole(page);
await inside(page);
// as many as the server has (server/src/rules.rs)
const GREEN = 18;
const RED = 21;
const [greens, reds] = [await count("criteria"), await count("effect")];
if (greens !== GREEN || reds !== RED) fail(`${GREEN} green and ${RED} red cards should lie there, not ${greens} and ${reds}`);
await page.locator(".dispenser .bar").click();
await page.waitForTimeout(300);
if ((await rules()).length !== 2) fail("a rule was added without picking cards");

const made = [];
for (const [a, b] of [
  [0.6, 0.9],
  [0.95, 0.55],
]) {
  const pair = [await pick("criteria", a), await pick("effect", b)];
  await page.screenshot({ path: `${out}/2-picked-${made.length + 1}.png` });
  await page.locator(".dispenser .bar").click();
  const n = made.push(pair);
  await page
    .waitForFunction((n) => globalThis.__session.model.lobby.game.rules.length === n, 2 + n, { timeout: 5000 })
    .catch(() => fail("ADD RULE added nothing"));
  await page.waitForTimeout(500);
  if ((await count("criteria")) !== GREEN - n || (await count("effect")) !== RED - n) fail("the used cards should be gone");
}
const now = (await rules()).slice(2);
if (JSON.stringify(now.map((r) => r.slice(1))) !== JSON.stringify(made))
  fail(`wrong rules: ${JSON.stringify(now)} instead of ${JSON.stringify(made)}`);
if ((await page.locator(".reveal").count()) !== 0) fail("the host's own rules need no show");

// picked but not added, then put back
await pick("criteria", 0.8);
await page.locator(".tray.criteria .put").click();
await page.waitForTimeout(200);
if ((await count("criteria")) !== GREEN - 2) fail("the card did not go back on its pile");
await page.screenshot({ path: `${out}/3-inside.png` });

// a card that is in play is refused by the server
await send(page, { AddChosenRule: { criteria: made[0][0], rule: "next player is skipped in turn" } });
await page.waitForTimeout(400);
if ((await rules()).length !== 4) fail("a card was used twice");

// removed rules' cards lie on the piles again
await send(page, "ResetRules");
await page.waitForTimeout(3200);
if ((await count("criteria")) !== GREEN || (await count("effect")) !== RED) fail("the cards of removed rules should be back");
await page.keyboard.press("Escape");
await outside();
await page.waitForTimeout(200);
await page.screenshot({ path: `${out}/4-left.png` });

// somebody who is not the host
const code = await page.evaluate(() => globalThis.__session.model.lobby.code);
const guest = await (await browser.newContext({ viewport: { width: 1440, height: 960 } })).newPage();
await guest.addInitScript((s) => localStorage.setItem("chaoz.settings", s), await page.evaluate(() => localStorage.getItem("chaoz.settings") ?? "{}"));
await guest.goto(`${url}#${code}`);
await guest.locator(".lockplate").waitFor({ timeout: 15000 });
await skipArrival(guest);
await keyhole(guest);
if (await inside(guest, 2500)) fail("only the host may open the hatch");

console.log(problems.length ? "FAIL" : "PASS", "hatch");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
