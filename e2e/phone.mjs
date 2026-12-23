// On a phone (touch, small screen), held up and sideways: the first start goes straight into the
// minimal look without asking; the app is never taller than what is visible; the classic look can
// be left again from its start screen and from a lobby, with a key big enough to hit; and there the
// chooser recommends Minimal. A desktop is still asked, with Classic recommended.
// usage: node phone.mjs [out-dir]
import { launch, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "phone");
const URL_WEB = process.env.URL_WEB ?? "http://localhost:5173/";
const fail = [];
const check = (ok, what) => ok || fail.push(what);

const {
  browser,
  page: first,
  problems,
} = await launch({ width: 1440, height: 900 });
await first.addInitScript(() => localStorage.removeItem("chaoz.settings"));
await first.goto(`${URL_WEB}?choose-look`);
const dialog = (page) => page.locator("[aria-labelledby=look-title]");
await dialog(first).waitFor();
check(
  (await dialog(first).locator(".classic-wrap .tape").innerText()) ===
    "Recommended",
  "desktop: Classic is recommended",
);
await first.close();

for (const [shape, viewport] of [
  ["upright", { width: 390, height: 780 }],
  ["sideways", { width: 844, height: 340 }],
]) {
  const context = await browser.newContext({
    viewport,
    screen: viewport,
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => problems.push(`${shape}: ${e.message}`));
  // (only the endpoint, if the environment names one: everything else as on a first start)
  if (process.env.ENDPOINT)
    await page.addInitScript((endpoint) => {
      if (!localStorage.getItem("chaoz.settings"))
        localStorage.setItem("chaoz.settings", JSON.stringify({ endpoint }));
    }, process.env.ENDPOINT);
  await page.goto(`${URL_WEB}?choose-look`);
  await page.waitForTimeout(1200);
  check(
    (await page.locator("html.min").count()) === 1,
    `${shape}: does not start in the minimal look`,
  );
  check((await dialog(page).count()) === 0, `${shape}: asks for a look`);
  /** the app fills what is visible, no more: also when the browser's bars take some of it */
  const fits = async (what) => {
    const { app, seen } = await page.evaluate(() => ({
      app: document.querySelector(".app").getBoundingClientRect().height,
      seen: innerHeight,
    }));
    check(
      Math.abs(app - seen) <= 1,
      `${shape}, ${what}: the app is ${app}px tall, ${seen}px are visible`,
    );
  };
  await fits("start");
  await page.setViewportSize({
    width: viewport.width,
    height: viewport.height - 60,
  });
  await page.waitForTimeout(300);
  await fits("start, address bar in");
  await page.setViewportSize(viewport);
  await page.waitForTimeout(300);

  /** the key back is there, big enough, on the screen and on top */
  const back = page.getByRole("button", { name: "SWITCH THEME" }).last();
  const wayBack = async (what) => {
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${out}/${shape}-${what}.png` });
    const box = await back.boundingBox();
    check(
      box && box.height >= 40 && box.width >= 80,
      `${shape}, ${what}: the key back is too small (${JSON.stringify(box)})`,
    );
    check(
      box &&
        box.x >= 0 &&
        box.y >= 0 &&
        box.x + box.width <= viewport.width &&
        box.y + box.height <= viewport.height,
      `${shape}, ${what}: the key back is off the screen`,
    );
    await back.tap({ timeout: 4000 });
    await dialog(page).waitFor({ timeout: 4000 });
  };
  await page.evaluate(() =>
    globalThis.__session.saveSettings({ look: "classic", lookChosen: false }),
  );
  await wayBack("classic-start");
  check(
    (await dialog(page).locator(".minimal-wrap .tape").innerText()) ===
      "Recommended",
    `${shape}: Minimal is not recommended`,
  );
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${shape}-chooser.png` });
  check(
    (await dialog(page).getByText("Keep the current look").count()) === 1,
    `${shape}: no way out of the chooser`,
  );
  await dialog(page).locator("button.minimal").tap();
  await page.waitForTimeout(300);
  check(
    (await page.locator("html.min").count()) === 1,
    `${shape}: did not go back to minimal`,
  );

  await page.evaluate(() => globalThis.__session.host());
  await page.waitForFunction(
    () => globalThis.__session.model.lobby !== null,
    null,
    { timeout: 15000 },
  );
  await fits("lobby");
  await page.evaluate(() => {
    for (let i = 0; i < 4; i++) globalThis.__session.addBot("Level2");
    globalThis.__session.saveSettings({ look: "classic" });
  });
  await page.waitForTimeout(1500);
  await wayBack("classic-lobby");
  await dialog(page).locator("button.minimal").tap();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/${shape}-back.png` });
  check(
    (await page.locator("html.min").count()) === 1,
    `${shape}: did not go back from the lobby`,
  );
  await context.close();
}
await browser.close();
for (const p of problems) fail.push(p);
console.log(fail.length ? `FAIL phone\n${fail.join("\n")}` : "PASS phone");
process.exit(fail.length ? 1 : 0);
