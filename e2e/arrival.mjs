// Joining (hosting) plays the arrival: the saucer beams you up, then the bay door slides open onto
// the lobby. Frames at fixed moments; a key skips it.
import { launch, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "arrival");
const { browser, page, problems } = await launch({ width: 1600, height: 900 });
const fail = (m) => problems.push(m);
await page.goto("http://localhost:5173/");
await page.waitForTimeout(1200);
await page.getByRole("button", { name: "HOST GAME" }).click();
const t0 = Date.now();
for (const [ms, name] of [
  [500, "1-swoop"],
  [1250, "2-beam"],
  [1650, "3-flash"],
  [2000, "4-door"],
  [2400, "5-unlock"],
  [2900, "6-opening"],
  [5400, "7-lobby"],
]) {
  const wait = ms - (Date.now() - t0);
  if (wait > 0) await page.waitForTimeout(wait);
  await page.screenshot({ path: `${out}/${name}.png` });
}
if ((await page.locator(".arrival").count()) !== 0) fail("the arrival should be over after ~5 s");
if ((await page.locator(".square").count()) !== 1) fail("the lobby should be showing");
console.log(problems.length ? "FAIL" : "PASS", "arrival cutscene");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
