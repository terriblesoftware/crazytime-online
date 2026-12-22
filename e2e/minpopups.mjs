// The minimal look's popups (verdict, rule reveal, spectate warning) cover the game view only on
// wide screens: the rules column and the menu stay visible and usable. On a phone they cover all.
// usage: node minpopups.mjs [out-dir]
import { launch, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "minpopups");
const { browser, page, problems } = await launch({ width: 1440, height: 900 });
const fail = (m) => problems.push(m);
await page.addInitScript(() =>
  localStorage.setItem(
    "chaoz.settings",
    JSON.stringify({ look: "minimal", lookChosen: true }),
  ),
);
await page.goto("http://localhost:5173/");
await page.waitForTimeout(800);
await page.getByRole("button", { name: /HOST GAME/i }).click();
await page.waitForFunction(() => globalThis.__session.model.lobby !== null);
for (let i = 0; i < 3; i++) {
  await page.evaluate(() => globalThis.__session.addBot("Level2"));
  await page.waitForTimeout(120);
}
/** what is on top in the middle of an element (the sidebars must not be covered) */
const onTop = (selector) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return "missing";
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(
      r.left + r.width / 2,
      r.top + r.height / 2,
    );
    return hit && el.contains(hit) ? "free" : "covered";
  }, selector);
const sidesFree = async (state) => {
  for (const sel of [".rules-col", ".side [role=tab]"]) {
    const v = await onTop(sel);
    if (v !== "free") fail(`${state}: ${sel} is ${v}`);
  }
  if ((await onTop(".table")) !== "covered")
    fail(`${state}: the table is not under the popup`);
};

// a rule reveal (the host adds a rule)
await send(page, "AddNewRule");
await page.waitForSelector(".reveal");
await page.waitForTimeout(500);
await sidesFree("rule reveal");
await page.screenshot({ path: `${out}/reveal.png` });
// the menu works meanwhile
await page.locator(".side [role=tab]", { hasText: "LOG" }).click();
if (
  (await page
    .locator(".side [role=tab][aria-selected=true]", { hasText: "LOG" })
    .count()) !== 1
)
  fail("a tab could not be picked during the rule reveal");
await page.locator(".reveal").click();

// the verdict: a round ends on a faulty report
await send(page, "StartMatch");
await page.waitForFunction(
  () => globalThis.__session.model.lobby.game.match?.round,
  null,
  { timeout: 15000 },
);
await page.waitForTimeout(500);
await send(page, { PerformAction: "ReportError" });
await page.waitForSelector(".verdict", { timeout: 5000 });
// the result comes up in front of the table (D106): the sides and the keys stay free, and the red
// error is gone
await page.waitForTimeout(500);
for (const sel of [".rules-col", ".side [role=tab]", ".pad"])
  if ((await onTop(sel)) !== "free") fail(`verdict: ${sel} is covered`);
if ((await page.locator(".table-area .result.over-table").count()) !== 1)
  fail("verdict: not in front of the table");
if ((await page.locator(".pad button", { hasText: "Start" }).count()) !== 0)
  fail("verdict: a second Start key under it");
if ((await page.locator(".moment").count()) !== 0)
  fail("the red error table does not go away");
await page.screenshot({ path: `${out}/verdict.png` });

// the spectate warning
await page.getByRole("button", { name: "SPECTATE" }).click();
await page.waitForSelector("[role=alertdialog]");
await sidesFree("spectate warning");
await page.getByRole("button", { name: "KEEP PLAYING" }).click();

// a phone: a popup covers everything
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(400);
await send(page, "AddNewRule");
await page.waitForSelector(".reveal");
await page.waitForTimeout(400);
const phone = await page.evaluate(() => {
  const r = document.querySelector(".reveal").getBoundingClientRect();
  return r.width >= innerWidth - 1 && r.height >= innerHeight - 30;
});
if (!phone) fail("on a phone the rule reveal does not cover the screen");
await page.screenshot({ path: `${out}/phone-reveal.png` });

console.log(
  problems.length ? "FAIL" : "PASS",
  "minimal popups cover the game view only",
);
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
