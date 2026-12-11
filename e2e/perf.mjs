// Performance controls: the background slide switch (3D space / painted art / still picture) and
// the animations rocker, on the start screen's corner; settings persist across reloads.
import { launch, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "perf");
const { browser, page, problems } = await launch({ width: 1600, height: 900 });
const fail = (m) => problems.push(m);
await page.goto("http://localhost:5173/");
await page.waitForSelector(".perf [role=slider][aria-label=BACKGROUND]");
await page.waitForTimeout(1500);
const view = () =>
  page.evaluate(() => ({
    space: document.querySelectorAll(".space .space-canvas").length,
    painted: document.querySelector(".space canvas.painted")?.classList.contains("live") ?? false,
    level: document.querySelector(".perf [role=slider][aria-label=BACKGROUND]")?.getAttribute("aria-valuenow"),
  }));
let v = await view();
if (v.space !== 1 || v.level !== "1") fail(`3D space should be the default: ${JSON.stringify(v)}`);
await page.screenshot({ path: `${out}/space.png` });

const slider = page.locator(".perf [role=slider][aria-label=BACKGROUND]");
await slider.press("ArrowRight");
await page.waitForTimeout(600);
v = await view();
if (v.space !== 0 || !v.painted || v.level !== "2") fail(`painted level wrong: ${JSON.stringify(v)}`);
await page.screenshot({ path: `${out}/painted.png` });

await slider.press("ArrowRight");
await page.locator(".perf [role=switch]").click();
await page.waitForTimeout(300);
v = await view();
if (v.space !== 0 || v.painted || v.level !== "3") fail(`still level wrong: ${JSON.stringify(v)}`);
if (!(await page.evaluate(() => document.documentElement.classList.contains("still")))) fail("no still class");
await page.screenshot({ path: `${out}/still.png` });

await page.reload();
await page.waitForSelector(".perf [role=slider][aria-label=BACKGROUND]");
const animations = await page.locator(".perf [role=switch]").getAttribute("aria-checked");
if ((await slider.getAttribute("aria-valuenow")) !== "3" || animations !== "false") fail("not persisted");

// back to the defaults for other scripts
await page.locator(".perf [role=switch]").click();
await slider.press("ArrowLeft");
await slider.press("ArrowLeft");
await page.waitForTimeout(300);
if ((await view()).space !== 1) fail("3D space should come back");
console.log(problems.length ? "FAIL" : "PASS", "performance switches");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
