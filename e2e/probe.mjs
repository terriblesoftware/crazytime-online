import { chromium } from "playwright-core";
import { readdirSync } from "node:fs";
const browsers = process.env.PLAYWRIGHT_BROWSERS_PATH;
const shell = browsers && readdirSync(browsers).find((d) => d.startsWith("chromium_headless_shell-"));
const browser = await chromium.launch({ executablePath: `${browsers}/${shell}/chrome-headless-shell-linux64/chrome-headless-shell` });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on("pageerror", (e) => console.log("pageerror", e.message));
page.on("console", (m) => { if (m.type() === "error") console.log("console", m.text()); });
await page.goto("http://localhost:5173/");
await page.waitForTimeout(800);
await page.getByRole("button", { name: "HOST GAME" }).click();
await page.getByText("LOBBY CODE").waitFor();
for (let i = 0; i < 3; i++) { await page.getByRole("button", { name: "ADD BOT" }).click(); await page.waitForTimeout(100); }
await page.getByRole("button", { name: "START GAME" }).click();
await page.waitForTimeout(600);
await page.getByRole("button", { name: "START MATCH" }).click();
await page.waitForTimeout(5000);
const state = await page.evaluate(() => {
  const s = globalThis.__session;
  const m = s.model.lobby?.game?.match;
  return { status: s.status.kind, you: s.model.lobby?.you, seats: m?.seats, round: m?.round && { starter: m.round.starter, actions: m.round.actions.length }, nextRoundAt: m?.nextRoundAt, log: s.log.slice(-6).map((l) => l.text) };
});
console.log(JSON.stringify(state));
const dom = async () => page.evaluate(() => ({
  between: !!document.querySelector(".between"),
  lcdSvg: !!document.querySelector(".lcd svg"),
  errorDisabled: document.querySelector(".error-button")?.disabled,
  canvases: document.querySelectorAll(".stage canvas").length,
  active: document.activeElement?.tagName,
}));
console.log("before", JSON.stringify(await dom()));
await page.keyboard.press(" ");
await page.waitForTimeout(200);
console.log("after space", JSON.stringify(await dom()));
await page.keyboard.type("1");
await page.keyboard.press("Enter");
await page.waitForTimeout(500);
for (let i = 0; i < 6; i++) {
  console.log("table", JSON.stringify(await page.evaluate(() => ({ f: globalThis.__table?.frames(), t: globalThis.__table?.tweens(), s: globalThis.__table?.started() }))));
  await page.waitForTimeout(700);
}
await page.screenshot({ path: process.argv[2] ?? "probe.png" });
const scene = await page.evaluate(() => {
  const c = document.querySelector(".stage canvas");
  return c ? { w: c.width, h: c.height, cssW: c.clientWidth, cssH: c.clientHeight } : null;
});
console.log("canvas", JSON.stringify(scene));
await browser.close();
