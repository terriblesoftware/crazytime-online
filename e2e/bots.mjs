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
// Hold skill changes on the wire so a fast local server cannot hide a snap back on release.
const pending = [];
let hold = false;
await page.routeWebSocket("**", (socket) => {
  const server = socket.connectToServer();
  socket.onMessage((data) => {
    if (hold && typeof data === "string" && data.includes('"SetBotSkill"'))
      pending.push(() => server.send(data));
    else server.send(data);
  });
});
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

// ---- classic
const add = page.getByRole("button", { name: "ADD BOT" });
await add.click();
await is("classic: a new bot", ["2.5 2.5"]);
const row = page.locator(".players li").nth(1);
check(
  (await row.locator("[role=slider]").count()) === 1,
  "classic: more than one switch before advanced",
);
const fader = row.locator("[role=slider]");
const track = await row.locator(".slot").boundingBox();
const at = (level) => track.x + track.width * ((level - 0.5) / 6);
const y = track.y + track.height / 2;
hold = true;
await page.mouse.click(at(4), y);
check(
  (await fader.getAttribute("aria-valuenow")) === "4",
  "click snapped back",
);
await page.mouse.move(at(4), y);
await page.mouse.down();
await page.mouse.move(at(2), y, { steps: 5 });
await page.mouse.up();
check((await fader.getAttribute("aria-valuenow")) === "2", "drag snapped back");
hold = false;
check(pending.length === 2, "lost a quick edit");
pending.shift()?.();
await is("classic: first reply", ["4 4"]);
check(
  (await fader.getAttribute("aria-valuenow")) === "2",
  "older reply moved the slider",
);
pending.shift()?.();
await is("classic: second reply", ["2 2"]);
await fader.focus();
await page.keyboard.press("ArrowRight");
await is("classic: keyboard step", ["2.5 2.5"]);
await page.keyboard.press("ArrowRight");
await is("classic: one switch sets both", ["3 3"]);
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
// dragged past the 5, and a click on the lowest mark
const slot = await row.locator(".slot").nth(0).boundingBox();
await page.mouse.move(slot.x + slot.width * 0.3, slot.y + slot.height / 2);
await page.mouse.down();
await page.mouse.move(slot.x + slot.width * 0.6, slot.y + slot.height / 2, {
  steps: 5,
});
check(
  JSON.stringify(await skills()) === '["3 3"]',
  "classic: sent while it is still being dragged",
);
await page.mouse.move(slot.x + slot.width + 20, slot.y + slot.height / 2, {
  steps: 5,
});
await page.mouse.up();
await page.waitForTimeout(150);
await row.locator("[role=slider]").nth(1).focus();
await page.keyboard.press("Home");
await is("classic: set apart", ["Infinite 1"]);
await page.locator(".addbot [role=slider]").nth(1).focus();
await page.keyboard.press("ArrowRight");
await add.click();
await is("classic: a new bot set apart", ["Infinite 1", "2.5 3"]);
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/classic-2.png` });
await advanced.click();
check(
  (await row.locator("[role=slider]").count()) === 2,
  "classic: a bot set apart is not shown so any more",
);
await add.click();
await is("classic: the next bot is even again", [
  "Infinite 1",
  "2.5 3",
  "2.5 2.5",
]);
await page.screenshot({ path: `${out}/classic-3.png` });

// ---- minimal
await settings({ look: "minimal" });
await page.waitForTimeout(500);
const last = page.locator(".player").nth(3);
await last.locator("button.line").click();
const range = (i) => last.locator("input[type=range]").nth(i);
const slide = async (i, to) => {
  await range(i).fill(String(to));
  await range(i).dispatchEvent("change");
};
hold = true;
await slide(0, 4.5);
check(
  (await range(0).getAttribute("aria-valuetext")) === "4.5",
  "minimal: slider snapped back",
);
hold = false;
pending.shift()?.();
await is("minimal: one level sets both", ["Infinite 1", "2.5 3", "4.5 4.5"]);
await page.screenshot({ path: `${out}/minimal-1.png` });
await last.getByRole("checkbox").check();
await range(1).focus();
await page.keyboard.press("Home");
await is("minimal: set apart", ["Infinite 1", "2.5 3", "4.5 1"]);
check(
  (await last.innerText()).includes("accuracy 4.5, speed 1.0"),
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
  ) === "ACCURACY SPEED 1.0",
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
