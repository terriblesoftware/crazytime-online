// Performance controls: the background slide switch (3D space / painted art) and the animations rocker,
// which stills the background and locks that switch, on the start screen's corner; settings persist
// across reloads.
import { launch, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "perf");
const { browser, page, problems } = await launch({ width: 1600, height: 900 });
const fail = (m) => problems.push(m);
await page.goto("http://localhost:5173/");
await page.waitForSelector(".perf [role=slider][aria-label=BACKGROUND]");
await page.waitForTimeout(1500);
const view = () =>
  page.evaluate(() => ({
    locked: document.querySelector(".perf [role=slider][aria-label=BACKGROUND]")?.getAttribute("aria-disabled") === "true",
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

const rocker = page.locator(".perf [role=switch]");
/** animations off: the still picture, whatever was picked, and the background's switch does not move */
const stilled = async (level) => {
  await rocker.click();
  await page.waitForTimeout(300);
  await slider.press("ArrowRight");
  await slider.press("ArrowLeft");
  await slider.locator(".slot").click({ position: { x: level === "1" ? 30 : 6, y: 6 } });
  const now = await view();
  if (now.space !== 0 || now.painted || now.level !== level || !now.locked) fail(`not stilled: ${JSON.stringify(now)}`);
};
await stilled("2");
if (!(await page.evaluate(() => document.documentElement.classList.contains("still")))) fail("no still class");
await page.screenshot({ path: `${out}/still.png` });

await page.reload();
await page.waitForSelector(".perf [role=slider][aria-label=BACKGROUND]");
v = await view();
if (v.level !== "2" || !v.locked || (await rocker.getAttribute("aria-checked")) !== "false") fail("not persisted");

await rocker.click();
await page.waitForTimeout(600);
v = await view();
if (!v.painted || v.locked) fail(`the painted art should move again: ${JSON.stringify(v)}`);
await slider.press("ArrowLeft");
await page.waitForTimeout(300);
if ((await view()).space !== 1) fail("3D space should come back");
await stilled("1");
await rocker.click();
await page.waitForTimeout(300);
if ((await view()).space !== 1) fail("3D space should come back with the animations");

// the still picture could be picked once: who had it gets the painted art
await page.evaluate(() => {
  const saved = JSON.parse(localStorage.getItem("chaoz.settings") ?? "{}");
  localStorage.setItem("chaoz.settings", JSON.stringify({ ...saved, backdrop: "still" }));
});
await page.reload();
await page.waitForSelector(".perf [role=slider][aria-label=BACKGROUND]");
if ((await view()).level !== "2") fail("a saved still picture should become the painted art");
console.log(problems.length ? "FAIL" : "PASS", "performance switches");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
