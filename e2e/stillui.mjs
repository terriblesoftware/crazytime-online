// Animations off, in both looks: what is only on the screen for a while is there at once, in its place and
// for its whole time (NEW ROUND, the error report, the warning that time runs out), nothing waits for a
// move that is not made (the screws of the sidebar's panel), and the arrival ends when the animations or the
// 3D space are switched off under it. usage: node stillui.mjs <out-dir>
import { launch, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "stillui");
const { browser, problems } = await launch({ width: 1440, height: 900 });
const URL = "http://localhost:5173/";
const fail = (m) => problems.push(m);
const given = { lookChosen: true, name: "Ana", ...(process.env.ENDPOINT && { endpoint: process.env.ENDPOINT }) };

async function open(settings) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("pageerror", (e) => fail(`pageerror: ${e.message}`));
  await page.addInitScript((s) => localStorage.setItem("chaoz.settings", JSON.stringify(s)), { ...given, ...settings });
  await page.goto(URL);
  await page.waitForFunction(() => globalThis.__session.status.kind === "open");
  return page;
}
const host = (page) => page.locator('[data-tutorial="host"]').click();

async function play(look) {
  const page = await open({ look, animations: false, backdrop: "painted" });
  await host(page);
  await page.waitForFunction(() => globalThis.__session.model.lobby !== null);
  for (let i = 0; i < 2; i++) await page.evaluate(() => globalThis.__session.addBot("Level1"));
  if (look === "classic") {
    for (let i = 0; i < 4; i++) {
      await page.getByRole("button", { name: "Screw" }).first().click({ force: true });
      await page.waitForTimeout(80);
    }
    await page.getByRole("button", { name: "Take the panel off" }).click({ force: true, timeout: 1000 });
    await page.waitForTimeout(80);
    if ((await page.getByRole("button", { name: "Put the panel back" }).count()) !== 1) fail("the panel should be off at once");
  }
  await page.evaluate(() => {
    const { settings } = globalThis.__session.model.lobby;
    globalThis.__session.send({ SetSettings: { ...settings, action_timeout_rate: 8000 } });
  });
  await send(page, "StartMatch");

  const banner = page.locator(look === "classic" ? ".round-banner" : ".banner.timed");
  await banner.waitFor({ timeout: 15000 });
  await page.waitForTimeout(60);
  const at = await page.evaluate((l) => {
    const middle = (e) => {
      const r = e.getBoundingClientRect();
      return r.left + r.width / 2;
    };
    const sign = document.querySelector(l === "classic" ? ".round-banner" : ".banner.timed");
    const flaps = [...sign.querySelectorAll(".flap b")].filter((b) => getComputedStyle(b).transform !== "none").length;
    return { off: Math.abs(middle(sign) - middle(document.querySelector(l === "classic" ? ".square" : ".dial"))), flaps };
  }, look);
  if (at.off > 2) fail(`${look}: NEW ROUND is ${at.off} px beside the middle`);
  if (at.flaps > 0) fail(`${look}: ${at.flaps} letters of NEW ROUND are not there yet`);
  await page.screenshot({ path: `${out}/${look}-1-round.png` });

  // the last seconds of a turn (a bot may play first: then of yours)
  await page.waitForFunction(() => globalThis.__play.urgency > 0.3, null, { timeout: 25000 });
  const warned = await page.evaluate(
    (l) =>
      l === "classic"
        ? getComputedStyle(document.querySelector(".square"), "::after").boxShadow !== "none"
        : document.querySelector("circle.left") !== null,
    look,
  );
  if (!warned) fail(`${look}: nothing warns that the time runs out`);
  await page.screenshot({ path: `${out}/${look}-2-late.png` });

  await page.waitForFunction(() => globalThis.__play.canAct, null, { timeout: 15000 });
  await page.keyboard.press("e");
  const report = page.locator(look === "classic" ? ".ink" : ".moment.error").first();
  await report.waitFor({ timeout: 2000 });
  for (const ms of [50, 500]) {
    await page.waitForTimeout(ms);
    const seen = await report.evaluate((e) => getComputedStyle(e).opacity).catch(() => "gone");
    if (seen !== "1") fail(`${look}: the error report should be up: ${seen}`);
  }
  if ((await banner.count()) > 0) fail(`${look}: NEW ROUND lies over the error report`);
  await page.screenshot({ path: `${out}/${look}-3-report.png` });
  await page.close();
}

/** the settings change while the saucer is on its way */
async function arrival(change) {
  const page = await open({ look: "classic", animations: true, backdrop: "space" });
  for (const again of [false, true]) {
    await host(page);
    await page.locator(".arrival").waitFor({ timeout: 5000 });
    if (again) break; // left in the middle, and hosted again: an arrival like the first
    await page.waitForTimeout(700);
    await send(page, "LeaveLobby");
    await page.locator('[data-tutorial="host"]').waitFor({ timeout: 5000 });
  }
  await page.waitForTimeout(1500);
  await page.evaluate((c) => globalThis.__session.saveSettings(c), change);
  await page
    .waitForFunction(() => !document.querySelector(".arrival") && document.querySelector(".square"), null, { timeout: 12000 })
    .catch(() => fail(`the arrival does not end after ${JSON.stringify(change)}`));
  await page.screenshot({ path: `${out}/arrival-${Object.keys(change)[0]}.png` });
  await page.close();
}

const tasks = [play("classic"), play("minimal"), arrival({ backdrop: "painted" }), arrival({ animations: false })];
for (const result of await Promise.allSettled(tasks))
  if (result.status === "rejected") fail(result.reason.message.split("\n")[0]);
console.log(problems.length ? "FAIL" : "PASS", "animations off, in both looks");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
process.exit(problems.length ? 1 : 0);
