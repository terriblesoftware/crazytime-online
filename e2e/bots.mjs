// How well bots play, in both looks: one level sets accuracy and speed together until the advanced
// switch is on, then each is set by itself; a bot set apart stays shown that way (and in words in
// the match tab) with the switch off again; the new-bot row does not move when switching.
// usage: node bots.mjs [out-dir]
import { launch, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "bots");
const URL_WEB = process.env.URL_WEB ?? "http://localhost:5173/";
const fail = [];
const check = (ok, what) => ok || fail.push(what);
const { browser, page, problems } = await launch({ width: 1600, height: 1000 });
await page.goto(URL_WEB);
await page.waitForTimeout(1200);
const settings = (s) =>
  page.evaluate((v) => globalThis.__session.saveSettings(v), s);
await settings({
  look: "classic",
  lookChosen: true,
  backdrop: "painted",
  animations: false,
});
await page.evaluate(() => globalThis.__session.host());
await page.waitForFunction(() => globalThis.__session.model.lobby !== null);
await page.waitForTimeout(1500);
const skills = () =>
  page.evaluate(() =>
    globalThis.__session.model.lobby.players
      .filter((p) => p.bot)
      .map((p) => `${p.bot.accuracy} ${p.bot.speed}`),
  );
const is = async (what, want) => {
  await page.waitForTimeout(250);
  const got = JSON.stringify(await skills());
  check(
    got === JSON.stringify(want),
    `${what}: ${got}, not ${JSON.stringify(want)}`,
  );
};
const box = (sel) =>
  page
    .locator(sel)
    .first()
    .evaluate((e) => JSON.stringify(e.getBoundingClientRect()));

/** two steps; each waits for the server's answer, like a person would */
const twice = async (key) => {
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press(key);
    await page.waitForTimeout(150);
  }
};

// ---- classic
const add = page.getByRole("button", { name: "ADD BOT" });
await add.click();
await is("classic: a new bot", ["Level2 Level2"]);
const row = page.locator(".players li").nth(1);
check(
  (await row.locator("[role=slider]").count()) === 1,
  "classic: more than one switch before advanced",
);
await row.locator("[role=slider]").focus();
await page.keyboard.press("ArrowRight");
await is("classic: one switch sets both", ["Level3 Level3"]);
await page.screenshot({ path: `${out}/classic-1.png` });
const before = [
  await box(".addbot"),
  await box(".addbot .key"),
  await box(".you"),
];
const advanced = page.getByRole("switch", { name: "ADVANCED" });
await advanced.click();
const after = [
  await box(".addbot"),
  await box(".addbot .key"),
  await box(".you"),
];
check(
  JSON.stringify(before) === JSON.stringify(after),
  "classic: things moved when switching to advanced",
);
check(
  (await row.locator("[role=slider]").count()) === 2,
  "classic: advanced does not show two switches",
);
await row.locator("[role=slider]").nth(0).focus();
await twice("ArrowRight");
await row.locator("[role=slider]").nth(1).focus();
await twice("ArrowLeft");
await is("classic: set apart", ["Infinite Level1"]);
await page.locator(".addbot [role=slider]").nth(1).focus();
await page.keyboard.press("ArrowRight");
await add.click();
await is("classic: a new bot set apart", ["Infinite Level1", "Level2 Level3"]);
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/classic-2.png` });
await advanced.click();
check(
  (await row.locator("[role=slider]").count()) === 2,
  "classic: a bot set apart is not shown so any more",
);
await add.click();
await is("classic: the next bot is even again", [
  "Infinite Level1",
  "Level2 Level3",
  "Level2 Level2",
]);
await page.screenshot({ path: `${out}/classic-3.png` });

// ---- minimal
await settings({ look: "minimal" });
await page.waitForTimeout(500);
const last = page.locator(".player").nth(3);
await last.locator("button.line").click();
await last.getByRole("radio", { name: "4" }).click();
await is("minimal: one level sets both", [
  "Infinite Level1",
  "Level2 Level3",
  "Level4 Level4",
]);
await page.screenshot({ path: `${out}/minimal-1.png` });
await last.getByRole("checkbox").check();
await last
  .locator("[role=radiogroup]")
  .nth(1)
  .getByRole("radio", { name: "1" })
  .click();
await is("minimal: set apart", [
  "Infinite Level1",
  "Level2 Level3",
  "Level4 Level1",
]);
check(
  (await last.innerText()).includes("accuracy 4, speed 1"),
  "minimal: the bot does not say its levels",
);
await page.screenshot({ path: `${out}/minimal-2.png` });
await page.setViewportSize({ width: 360, height: 740 });
await page.waitForTimeout(500);
await page.getByRole("button", { name: "Menu" }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/minimal-phone.png` });

// ---- the match tab, in both looks
await page.setViewportSize({ width: 1600, height: 1000 });
await page.evaluate(() => globalThis.__session.send("StartMatch"));
await page.waitForFunction(() => globalThis.__session.model.lobby.game.match);
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/minimal-match.png` });
await settings({ look: "classic" });
await page.waitForTimeout(1200);
check(
  (await page.locator(".plays:has([aria-label='∞'])").innerText()).replace(
    /\s+/g,
    " ",
  ) === "ACCURACY SPEED 1",
  "classic: the match tab does not say the levels",
);
await page.screenshot({ path: `${out}/classic-match.png` });
await page
  .locator(".plays")
  .first()
  .evaluate((e) => e.closest("ol, ul").setAttribute("id", "seats"));
await page.locator("#seats").screenshot({ path: `${out}/classic-seats.png` });
await browser.close();
for (const p of problems) fail.push(p);
console.log(fail.length ? `FAIL bots\n${fail.join("\n")}` : "PASS bots");
process.exit(fail.length ? 1 : 0);
