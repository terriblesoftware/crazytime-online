// The host turns the log off in the lobby settings (both looks), through the form itself: the Log
// tab stays where it is, says so and lists nothing; turned on again, what happened meanwhile is not
// told. Nothing in the tab row moves. usage: node nolog.mjs [out-dir]
import { launch, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "nolog");
const run = async (look) => {
  const { browser, page, problems } = await launch({
    width: 1440,
    height: 960,
  });
  const fail = (m) => problems.push(m);
  await page.addInitScript((l) => {
    const old = JSON.parse(localStorage.getItem("chaoz.settings") ?? "{}");
    localStorage.setItem(
      "chaoz.settings",
      JSON.stringify({ ...old, look: l, lookChosen: true, backdrop: "painted" }),
    );
  }, look);
  await page.goto("http://localhost:5173/");
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: /HOST GAME/i }).click();
  await page.waitForFunction(() => globalThis.__session.model.lobby !== null);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => globalThis.__session.addBot("Infinite"));
    await page.waitForTimeout(120);
  }
  const settings = await page.evaluate(
    () => globalThis.__session.model.lobby.settings,
  );
  if (settings.match_log !== true) fail("the log is not on by default");
  await send(page, {
    SetSettings: {
      ...settings,
      action_timeout_rate: 2000,
      auto_start_round: 1000,
    },
  });

  const lines = () => page.locator(".log > *").count();
  const kept = () => page.evaluate(() => globalThis.__session.log.length);
  const tab = (id) => page.evaluate((t) => globalThis.__panel.pick(t), id);
  const row = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("[role=tab]")]
        .map((el) => {
          const r = el.getBoundingClientRect();
          return [r.x, r.y, r.width, r.height].map(Math.round).join();
        })
        .join(" "),
    );
  // through the form, as a player would
  const setLog = async (on) => {
    await tab("settings");
    if (look === "classic") {
      await page.getByLabel("Log tab").selectOption(on ? "on" : "off");
      await page.screenshot({ path: `${out}/${look}-setup-${on}.png` });
      await page.getByRole("button", { name: "APPLY" }).click();
    } else {
      await page.getByRole("switch", { name: "Log" }).setChecked(on);
      await page.screenshot({ path: `${out}/${look}-setup-${on}.png` });
      await page.getByRole("button", { name: /^Apply/ }).click();
    }
    await page.waitForFunction(
      (v) => globalThis.__session.model.lobby.settings.match_log === v,
      on,
    );
  };

  await send(page, "StartMatch");
  await page.waitForFunction(() => globalThis.__session.log.length > 3, null, {
    timeout: 20000,
  });
  await tab("log");
  await page.waitForTimeout(200);
  if ((await lines()) === 0) fail("the log is empty while it is on");
  const before = await row();

  await setLog(false);
  await tab("log");
  await page.waitForTimeout(200);
  const atOff = await kept();
  await page.waitForTimeout(6000);
  await page.screenshot({ path: `${out}/${look}-off.png` });
  if ((await lines()) !== 0) fail("the log still lists what happened");
  if (!(await page.getByText("The host turned the log off.").isVisible()))
    fail("the tab does not say it is off");
  if ((await kept()) !== atOff)
    fail("lines are still written down while it is off");
  if ((await row()) !== before) fail("the tabs moved");

  await setLog(true);
  await tab("log");
  await page.waitForFunction(
    (n) => globalThis.__session.log.length > n,
    atOff,
    { timeout: 20000 },
  );
  if ((await lines()) === 0) fail("the log does not come back");
  await page.screenshot({ path: `${out}/${look}-on-again.png` });
  await browser.close();
  return problems.map((p) => `${look}: ${p}`);
};
const problems = (await Promise.all(["classic", "minimal"].map(run))).flat();
console.log(
  problems.length === 0
    ? "PASS the host can turn the log off"
    : `FAIL\n${problems.join("\n")}`,
);
process.exit(problems.length === 0 ? 0 : 1);
