// The game keys keep working after the settings were used, in both looks: with the focus still on a
// volume slider, a slide switch or a list, and after applying the lobby settings with Enter.
// usage: node focus.mjs [url]
import { launch, send } from "./lib.mjs";
const url = process.argv[2] ?? "http://localhost:5173/";
let failed = false;
for (const look of ["classic", "minimal"]) {
  const { browser, page, problems } = await launch({ width: 1440, height: 960 });
  await page.addInitScript(
    (l) => localStorage.setItem("chaoz.settings", JSON.stringify({ look: l, lookChosen: true })),
    look,
  );
  await page.goto(url);
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "HOST GAME" }).click();
  await page.waitForFunction(() => globalThis.__session.model.lobby);
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => globalThis.__session.addBot("Level1"));
    await page.waitForTimeout(100);
  }
  await page.evaluate(() => {
    const s = globalThis.__session;
    s.send({ SetSettings: { ...s.model.lobby.settings, action_timeout_rate: 120000 } });
  });
  await send(page, "StartMatch");
  await page.waitForFunction(() => globalThis.__session.model.lobby.game.match?.round, null, { timeout: 15000 });
  const t = async (what) => {
    await page.keyboard.press("1");
    await page.waitForTimeout(60);
    const r = await page.evaluate(() => [
      globalThis.__play.clock.digits ?? "-",
      document.activeElement.tagName +
        ":" +
        (document.activeElement.type ?? document.activeElement.getAttribute("role")),
    ]);
    if (r[0] !== "1") failed = true;
    console.log(r[0] === "1" ? "ok  " : "FAIL", look, what, r.join(" "));
    await page.evaluate(() => globalThis.__play.apply({ type: "off" }));
  };
  await page.evaluate(() =>
    globalThis.__panel.show ? globalThis.__panel.show("client") : (globalThis.__panel.chosen = "client"),
  );
  await page.waitForTimeout(300);
  const sl = page.locator("input[type=range], [role=slider]");
  const n = await sl.count();
  for (let i = 0; i < n; i++) {
    await sl
      .nth(i)
      .focus()
      .catch(() => {});
    await t("slider " + i);
  }
  await page.evaluate(() =>
    globalThis.__panel.show ? globalThis.__panel.show("settings") : (globalThis.__panel.chosen = "settings"),
  );
  await page.waitForTimeout(300);
  // the classic form has a list; the minimal look's settings step with buttons
  if (look === "classic") {
    await page.locator("form select").focus();
    await t("select");
  } else {
    await page.getByRole("button", { name: /Cards to start with: less/i }).click();
    await t("stepper");
  }
  const f = page.locator("form input").first();
  await f.click();
  await f.press("Enter");
  await page.waitForTimeout(200);
  await t("settings applied with Enter");
  if (problems.length) {
    failed = true;
    console.log(problems.join("\n"));
  }
  await browser.close();
}
console.log(failed ? "FAIL" : "PASS", "game keys after using the settings");
