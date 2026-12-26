// Records a stretch of play frame by frame (CDP screencast) in a given look, so animations can be
// checked one frame at a time: a card being revealed, hits, the round end.
// usage: node frames.mjs <out-dir> <classic|minimal> [width] [height] [what: reveal|hit|end]
import { writeFileSync } from "node:fs";
import { launch, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "frames");
const look = process.argv[3] ?? "minimal";
const width = Number(process.argv[4] ?? 1440);
const height = Number(process.argv[5] ?? 900);
const what = process.argv[6] ?? "reveal";
const { browser, page, problems } = await launch({ width, height });
await page.addInitScript((l) => {
  localStorage.setItem("chaoz.settings", JSON.stringify({ look: l, backdrop: "painted" }));
}, look);
await page.goto("http://localhost:5173/");
await page.waitForTimeout(800);
await page.getByRole("button", { name: /HOST GAME/i }).click();
await page.waitForFunction(() => globalThis.__session.model.lobby !== null);
for (let i = 0; i < 3; i++) {
  await page.evaluate(() => globalThis.__session.addBot("Level2"));
  await page.waitForTimeout(120);
}
const lobby = await page.evaluate(() => globalThis.__session.model.lobby);
await send(page, { SetSettings: { ...lobby.settings, action_timeout_rate: 120000 } });
await page.waitForTimeout(200);
await send(page, "StartMatch");
await page.waitForFunction(() => globalThis.__session.model.lobby.game?.match?.round);
await page.waitForTimeout(1500);

const cdp = await page.context().newCDPSession(page);
const frames = [];
cdp.on("Page.screencastFrame", async (f) => {
  frames.push({ t: f.metadata.timestamp, data: f.data });
  await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
});
await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
await page.waitForTimeout(150);
if (what === "reveal") {
  // you start (or not): lay a card yourself, the server plays the others
  await page.evaluate(() => globalThis.__session.act({ Move: "LayCard" }));
  await page.waitForTimeout(1400);
} else if (what === "hit") {
  await page.evaluate(() => globalThis.__session.act({ Hit: "Double" }));
  await page.waitForTimeout(900);
} else {
  await page.evaluate(() => globalThis.__session.act("ReportError"));
  await page.waitForTimeout(2600);
}
await cdp.send("Page.stopScreencast");
const t0 = frames[0]?.t ?? 0;
frames.forEach((f, i) => {
  writeFileSync(`${out}/${String(i).padStart(3, "0")}-${Math.round((f.t - t0) * 1000)}ms.png`, Buffer.from(f.data, "base64"));
});
console.log(`${frames.length} frames`, problems.length ? problems.join("\n") : "");
await browser.close();
