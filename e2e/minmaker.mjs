// Making your own rule in the minimal look, on a desktop, a phone and a phone on its side: every card is
// there, a pick is read out and moves nothing, the server gets exactly that rule, its cards leave the
// lists and come back when it is removed, and only the host has the key.
// usage: node minmaker.mjs [out-dir]
import { launch, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "minmaker");
// as many as the server has (server/src/rules.rs)
const [GREEN, RED] = [18, 21];
const run = async (name, width, height) => {
  const { browser, page, problems } = await launch({ width, height });
  const fail = (m) => problems.push(m);
  await page.addInitScript(() => {
    const old = JSON.parse(localStorage.getItem("chaoz.settings") ?? "{}");
    localStorage.setItem(
      "chaoz.settings",
      JSON.stringify({ ...old, look: "minimal", lookChosen: true }),
    );
  });
  await page.goto("http://localhost:5173/");
  await page.waitForTimeout(800);
  await page
    .getByRole("button", { name: "Host game" })
    .click({ timeout: 20000 });
  await page.waitForFunction(() => globalThis.__session.model.lobby !== null);
  const rules = () =>
    page.evaluate(() =>
      globalThis.__session.model.lobby.game.rules.map(
        (r) => `${r.criteria.english} > ${r.rule.english}`,
      ),
    );
  const open = async () => {
    if (width < height)
      await page.getByRole("button", { name: "Show all rules" }).click();
    await page.waitForTimeout(250);
    if (width >= height || name === "phone")
      await page.screenshot({ path: `${out}/${name}-list.png` });
    await page.getByRole("button", { name: "Make your own rule" }).click();
    await page.locator(".maker").waitFor();
    await page.waitForTimeout(300);
  };
  const count = (side) => page.locator(`.maker .cards.${side} .pick`).count();
  const places = () =>
    page.evaluate(() =>
      [
        ...document.querySelectorAll(
          ".maker header, .maker section, .maker .pick, .maker footer, .maker footer .m-btn",
        ),
      ]
        .map((el) => {
          const r = el.getBoundingClientRect();
          return [r.x, r.y, r.width, r.height].map((v) => v.toFixed(1)).join();
        })
        .join(" "),
    );
  await open();
  if ((await count("criteria")) !== GREEN || (await count("effect")) !== RED)
    fail(
      `${await count("criteria")} green and ${await count("effect")} red cards`,
    );
  const add = page.getByRole("button", { name: "Add this rule" });
  if (await add.isEnabled()) fail("a rule can be added without cards");
  // (a card is scrolled into view before it is clicked)
  for (const side of ["criteria", "effect"])
    await page
      .locator(`.maker .cards.${side} .pick`)
      .nth(3)
      .scrollIntoViewIfNeeded();
  const before = await places();
  const picked = [];
  for (const side of ["criteria", "effect"]) {
    const card = page.locator(`.maker .cards.${side} .pick`).nth(3);
    picked.push(await card.getAttribute("aria-label"));
    await card.click();
    if ((await card.getAttribute("aria-pressed")) !== "true")
      fail(`the ${side} card is not picked`);
  }
  await page.waitForTimeout(200);
  if ((await places()) !== before) fail("picking moved something");
  // every wording fits the room it is read out in
  const cut = await page.evaluate(async () => {
    const bad = [];
    for (const side of ["criteria", "effect"])
      for (const pick of document.querySelectorAll(
        `.maker .cards.${side} .pick`,
      )) {
        if (pick.getAttribute("aria-pressed") !== "true") pick.click();
        await new Promise((done) => requestAnimationFrame(done));
        for (const row of document.querySelectorAll(".maker dl div"))
          if (row.scrollHeight > row.clientHeight + 1)
            bad.push(row.textContent.trim());
      }
    return [...new Set(bad)];
  });
  if (cut.length > 0) fail(`cut off: ${cut.join(" / ")}`);
  for (const side of ["criteria", "effect"])
    await page
      .locator(`.maker .cards.${side} .pick`)
      .nth(3)
      .evaluate(
        (el) => el.getAttribute("aria-pressed") !== "true" && el.click(),
      );
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${out}/${name}-picked.png` });
  await add.click();
  await page.waitForFunction(
    () => globalThis.__session.model.lobby.game.rules.length === 3,
  );
  if ((await rules()).at(-1) !== picked.join(" > "))
    fail(`made ${(await rules()).at(-1)}, not ${picked.join(" > ")}`);
  if (
    (await count("criteria")) !== GREEN - 1 ||
    (await count("effect")) !== RED - 1
  )
    fail("the cards are still there");
  if (await page.locator(".reveal").count())
    fail("the host is shown the rule they just made");
  await page.keyboard.press("Escape");
  await page.locator(".maker").waitFor({ state: "detached" });
  // the cards of a removed rule come back (the ones just used are kept apart for 3 s: hatch.svelte.ts)
  await page.waitForTimeout(3000);
  await page.evaluate(() => {
    const s = globalThis.__session;
    s.send({ RemoveRule: s.model.lobby.game.rules.at(-1).id });
  });
  await page.waitForFunction(
    () => globalThis.__session.model.lobby.game.rules.length === 2,
  );
  await open();
  if ((await count("criteria")) !== GREEN || (await count("effect")) !== RED)
    fail("removed cards did not come back");
  await page.locator(".maker .close").click();

  if (name === "desktop") {
    const code = await page.evaluate(
      () => globalThis.__session.model.lobby.code,
    );
    const guest = await browser.newPage({ viewport: { width, height } });
    await guest.addInitScript(
      (settings) => localStorage.setItem("chaoz.settings", settings),
      await page.evaluate(() => localStorage.getItem("chaoz.settings")),
    );
    await guest.goto(`http://localhost:5173/#${code}`);
    await guest.waitForFunction(() => globalThis.__session?.model.lobby, null, {
      timeout: 15000,
    });
    await guest.waitForTimeout(300);
    if (await guest.getByRole("button", { name: "Make your own rule" }).count())
      fail("a guest has the key");
    // bots show their level in the match tab
    for (const level of ["Level3", "Infinite"])
      await page.evaluate((l) => globalThis.__session.addBot(l), level);
    await page.waitForTimeout(300);
    await page.evaluate(() => globalThis.__session.send("StartMatch"));
    await page.waitForFunction(
      () => globalThis.__session.model.lobby.game.match,
    );
    await page.evaluate(() => globalThis.__panel.pick("match"));
    await page.waitForTimeout(300);
    const list = await page.locator(".order").innerText();
    if (!/level 3/.test(list) || !/level ∞/.test(list))
      fail(`no bot levels in the match tab: ${list}`);
    await page.screenshot({ path: `${out}/match.png` });
  }
  await browser.close();
  return problems.map((p) => `${name}: ${p}`);
};
const problems = [];
for (const [name, w, h] of [
  ["desktop", 1440, 960],
  ["phone", 390, 844],
  ["sideways", 844, 390],
])
  problems.push(...(await run(name, w, h)));
console.log(
  problems.length === 0
    ? "PASS making your own rule in the minimal look"
    : `FAIL\n${problems.join("\n")}`,
);
process.exit(problems.length === 0 ? 0 : 1);
