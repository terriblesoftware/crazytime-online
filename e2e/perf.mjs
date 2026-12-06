// Performance switches: the start-screen corner turns the shader off (still picture) and
// animations off; the settings persist and show again in the sidebar's client tab.
import { launch, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "perf");
const { browser, page, problems } = await launch({ width: 1600, height: 900 });
const fail = (m) => problems.push(m);
await page.goto("http://localhost:5173/");
await page.waitForSelector(".perf [role=switch]");
await page.waitForTimeout(1500);
const live = () => page.evaluate(() => document.querySelector(".space canvas")?.classList.contains("live"));
if (!(await live())) fail("shader should be live by default");
await page.screenshot({ path: `${out}/start.png` });
const toggles = page.locator(".perf [role=switch]");
await toggles.nth(0).click();
await toggles.nth(1).click();
await page.waitForTimeout(300);
if (await live()) fail("shader still live after switching it off");
if (!(await page.evaluate(() => document.documentElement.classList.contains("still")))) fail("no still class");
await page.screenshot({ path: `${out}/start-off.png` });
await page.reload();
await page.waitForSelector(".perf [role=switch]");
const checked = await page.locator(".perf [role=switch]").evaluateAll((els) => els.map((e) => e.getAttribute("aria-checked")));
if (checked.join() !== "false,false") fail(`not persisted: ${checked}`);
// with animations off the background switch is locked (the background is still anyway)
if ((await page.locator(".perf [role=switch]").nth(0).getAttribute("aria-disabled")) !== "true") fail("background switch should be locked while animations are off");
// back on, so other scripts see the defaults: animations first, which unlocks the background
await page.locator(".perf [role=switch]").nth(1).click();
await page.locator(".perf [role=switch]").nth(0).click();
console.log(problems.length ? "FAIL" : "PASS", "performance switches");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
