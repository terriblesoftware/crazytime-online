// Performance profile of a running game: frame times, main-thread time split (script, layout,
// style, paint) and the JavaScript functions with the most self time, in several scenarios.
import { launch, hostWithBots, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "perfprofile");
const SECONDS = Number(process.env.SECONDS ?? 6);
const { browser, page, problems } = await launch({ width: 1600, height: 900 });
const cdp = await page.context().newCDPSession(page);
await cdp.send("Performance.enable");
await cdp.send("Profiler.enable");
await cdp.send("Profiler.setSamplingInterval", { interval: 200 });

await hostWithBots(page, "http://localhost:5173/", ["Level2", "Level2", "Level2", "Level2", "Level2"]);
await page.waitForTimeout(800);
await send(page, { SetAutopilot: "Level2" });
await send(page, "StartMatch");
await page.waitForFunction(() => globalThis.__session.model.lobby?.game?.match?.round, null, { timeout: 15000 });
await page.waitForTimeout(1500);

const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));

async function measure(name) {
  await page.evaluate((s) => {
    globalThis.__frames = [];
    let last = performance.now();
    const end = last + s * 1000;
    const tick = (now) => {
      globalThis.__frames.push(now - last);
      last = now;
      if (now < end) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, SECONDS);
  const before = await metrics();
  await cdp.send("Profiler.start");
  await page.waitForTimeout(SECONDS * 1000 + 200);
  const { profile } = await cdp.send("Profiler.stop");
  const after = await metrics();
  const frames = await page.evaluate(() => globalThis.__frames.slice(1));
  frames.sort((a, b) => a - b);
  const pct = (p) => frames[Math.min(frames.length - 1, Math.floor(frames.length * p))].toFixed(1);
  const d = (k) => (((after[k] ?? 0) - (before[k] ?? 0)) * 1000) / SECONDS;
  // self time per function
  const dt = profile.timeDeltas;
  const self = new Map();
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  profile.samples.forEach((id, i) => {
    const n = byId.get(id);
    const f = n.callFrame;
    const file = f.url.split("/").pop()?.split("?")[0] || "";
    const key = `${f.functionName || "(anon)"} ${file}:${f.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + (dt[i] ?? 0) / 1000);
  });
  const total = [...self.values()].reduce((a, b) => a + b, 0);
  const top = [...self.entries()]
    .filter(([k]) => !k.startsWith("(idle)") && !k.startsWith("(program)"))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14);
  console.log(`\n=== ${name}`);
  console.log(`frames ${frames.length} in ${SECONDS}s (${(frames.length / SECONDS).toFixed(0)} fps) · median ${pct(0.5)} ms · p95 ${pct(0.95)} ms · max ${frames.at(-1).toFixed(1)} ms`);
  console.log(`main thread per second: task ${d("TaskDuration").toFixed(0)} ms · script ${d("ScriptDuration").toFixed(0)} · layout ${d("LayoutDuration").toFixed(0)} · style ${d("RecalcStyleDuration").toFixed(0)}`);
  console.log(`sampled ${(total / SECONDS).toFixed(0)} ms/s, of which (program) ${(((self.get("(program) :0") ?? 0)) / SECONDS).toFixed(0)} · (garbage collector) ${(((self.get("(garbage collector) :0") ?? 0)) / SECONDS).toFixed(0)}`);
  for (const [k, ms] of top) console.log(`  ${(ms / SECONDS).toFixed(1).padStart(6)} ms/s  ${k}`);
}

await measure("game running, reader empty (CRT off)");
await page.locator(".rack [data-rule]").first().click();
await page.mouse.move(800, 450);
await page.waitForTimeout(500);
await measure("game running, card in the reader (CRT on)");
await page.evaluate(() => globalThis.__table.urgency(0.95));
await measure("CRT on + portal clock melting (urgency 0.95)");
await page.evaluate(() => globalThis.__table.urgency(null));
await page.evaluate(() => globalThis.__session.saveSettings({ backdrop: "painted" }));
await page.waitForTimeout(300);
await measure("CRT on, painted background");
await page.evaluate(() => globalThis.__session.saveSettings({ backdrop: "space" }));
console.log("\nproblems:", problems.length ? problems.join("\n") : "none");
await browser.close();
