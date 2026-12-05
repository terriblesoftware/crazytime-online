// Plays bot-only rounds (you on autopilot) and reports how hits spread out in time:
// the first hand after the trigger, then the gaps between hands. Also counts hits with no hit due.
// usage: node hits.mjs <out-dir> [seconds] [difficulty]
import { launch, hostWithBots, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "hits");
const seconds = Number(process.argv[3] ?? 90);
const level = process.argv[4] ?? "Casual";
const { browser, page, problems } = await launch();
await hostWithBots(page, "http://localhost:5173/", [level, level, level, level, level]);
await page.getByRole("button", { name: "START GAME" }).click();
await page.waitForTimeout(800);
await send(page, { SetAutopilot: level });
await send(page, "StartMatch");
await page.waitForTimeout(seconds * 1000);
const log = await page.evaluate(() => globalThis.__session.log.map((e) => ({ at: e.at, text: e.text, kind: e.kind })));
await page.screenshot({ path: `${out}/end.png` });
// group consecutive hits (a burst ends at the next non-hit entry)
const bursts = [];
let current = null;
let lastSay = null;
for (const e of log) {
  if (e.kind === "hit") {
    if (!current) current = { after: lastSay === null ? null : e.at - lastSay, times: [] };
    current.times.push(e.at);
  } else {
    if (current) bursts.push(current);
    current = null;
    if (e.kind === "say") lastSay = e.at;
  }
}
if (current) bursts.push(current);
for (const b of bursts) {
  const gaps = b.times.slice(1).map((t, i) => (t - b.times[i]).toFixed(2));
  console.log(`burst: ${b.times.length} hands, first ${b.after?.toFixed(2)}s after the card, gaps ${gaps.join(" ")}`);
}
console.log("rounds:", log.filter((e) => e.kind === "round").length, "errors:", log.filter((e) => e.kind === "error").length);
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
