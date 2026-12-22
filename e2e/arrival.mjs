// Joining (hosting) plays the arrival. With the 3D space background: you look up at the saucer in
// that space, are beamed up into it, then the bay door slides open onto the lobby. With a lighter
// background: only the door. Frames at fixed moments.
import { launch, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "arrival");
const problems = [];
const fail = (m) => problems.push(m);
let browser;
let page;

/** host with this background; wait through the stages (in order), a screenshot at each */
async function host(backdrop, stages) {
  await browser?.close();
  ({ browser, page } = await launch({ width: 1600, height: 900 }));
  await page.goto("http://localhost:5173/");
  await page.waitForTimeout(1200);
  await page.evaluate((backdrop) => globalThis.__session.saveSettings({ backdrop }), backdrop);
  await page.getByRole("button", { name: "HOST GAME" }).click();
  for (const [selector, name, state = "attached"] of stages) {
    // software GPUs (CI) render the 3D space slowly: wait for each stage rather than timing it
    const ok = await page
      .waitForSelector(selector, { state, timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    if (!ok) fail(`${backdrop}: never reached ${name} (${selector} ${state})`);
    await page.screenshot({ path: `${out}/${backdrop}-${name}.png` });
  }
}

await host("space", [
  [".arrival .space-canvas", "1-abduction"],
  [".arrival .door canvas", "2-door"],
  [".arrival.opening", "3-opening"],
  [".arrival", "4-lobby", "detached"],
]);
if ((await page.locator(".square .space-canvas").count()) !== 1) fail("3D: the lobby should show the 3D space");

await host("painted", [
  [".arrival .door canvas", "1-door"],
  [".arrival", "2-lobby", "detached"],
]);
if ((await page.locator(".square").count()) !== 1) fail("painted: the lobby should be showing");

console.log(problems.length ? "FAIL" : "PASS", "arrival cutscene");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
