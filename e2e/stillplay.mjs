// Playing with animations off (the performance setting): everything a player sees must stay up as
// long as with animations on, just without motion. Checks the round banner, how long a revealed
// card is shown zoomed, that speech bubbles stay, and that the background is still; screenshots
// each part.
import { launch, hostWithBots, send, outDir } from "./lib.mjs";

process.env.STILL = "1";
const out = outDir(process.argv[2] ?? "stillplay");
const { browser, page, problems } = await launch({ width: 1600, height: 900 });
const fail = (m) => problems.push(m);
await page.goto("http://localhost:5173/");
await page.waitForTimeout(1200);
const settings = await page.evaluate(() => ({ ...globalThis.__session.settings }));
if (settings.animations !== false) fail("animations should be off");
if (!(await page.evaluate(() => document.documentElement.classList.contains("still")))) fail("page not still");
await page.screenshot({ path: `${out}/1-start.png` });
const toggles = await page.locator(".perf [role=switch]").evaluateAll((els) => els.map((e) => [e.getAttribute("aria-checked"), e.getAttribute("aria-disabled")]));
if (toggles[0]?.[0] !== "false" || toggles[0]?.[1] !== "true") fail(`background switch should show off and locked: ${JSON.stringify(toggles)}`);
if (await page.evaluate(() => document.querySelector(".space canvas")?.classList.contains("live"))) fail("background should be still");

await hostWithBots(page, "http://localhost:5173/", ["Casual", "Casual", "Casual"]);
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/2-lobby.png` });
await send(page, { SetAutopilot: "Casual" });
await send(page, "StartMatch");
await page.waitForFunction(() => globalThis.__session.model.lobby?.game?.match?.round, null, { timeout: 15000 });
// the round banner stays up about a second
await page.waitForTimeout(400);
const banner = await page.evaluate(() => {
  const el = document.querySelector(".round-banner");
  return el ? getComputedStyle(el).opacity : null;
});
if (banner !== "1") fail(`the NEW ROUND banner should be showing 0.4 s in, opacity ${banner}`);
await page.screenshot({ path: `${out}/3-round-start.png` });

// watch reveals and bubbles for a while: a revealed card is up (zoomed) ~ as long as with animations
const watched = await page.evaluate(async () => {
  const t = globalThis.__table;
  const up = new Map();
  const spans = [];
  let bubbleMax = 0;
  const start = performance.now();
  while (performance.now() - start < 9000) {
    const now = performance.now();
    const revealing = new Set(t.revealing());
    for (const p of revealing) if (!up.has(p)) up.set(p, now);
    for (const [p, since] of [...up]) if (!revealing.has(p)) { spans.push(now - since); up.delete(p); }
    bubbleMax = Math.max(bubbleMax, t.bubbles());
    await new Promise((r) => setTimeout(r, 20));
  }
  return { spans, bubbleMax };
});
console.log("reveal spans (ms):", watched.spans.map((s) => Math.round(s)).join(", "), "| bubbles at once (max):", watched.bubbleMax);
if (watched.spans.length === 0) fail("no card was revealed");
else if (Math.max(...watched.spans) < 800) fail("revealed cards should stay up (zoomed) about a second, not flash");
if (watched.bubbleMax === 0) fail("no speech bubble stayed on the table");
await page.screenshot({ path: `${out}/4-playing.png` });
// a card lifted by hovering, a reveal mid-way, the verdict when a round ends
await page.waitForFunction(() => globalThis.__table.revealing().length > 0, null, { timeout: 10000, polling: 20 }).catch(() => undefined);
await page.waitForTimeout(150);
await page.screenshot({ path: `${out}/5-reveal.png` });
await page
  .waitForFunction(() => globalThis.__session.model.lobby?.game?.match?.lastRoundEnd, null, { timeout: 60000 })
  .catch(() => fail("no round ended within a minute"));
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/6-round-end.png` });
console.log(problems.length ? "FAIL" : "PASS", "playing with animations off");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
