// Drives a real browser through host → lobby → bots → game and saves screenshots.
// usage: node shots.mjs <out-dir> [url]
import { chromium } from "playwright-core";
import { mkdirSync, readdirSync } from "node:fs";

const out = process.argv[2] ?? "shots";
const url = process.argv[3] ?? "http://localhost:5173/";
mkdirSync(out, { recursive: true });

// use the headless shell that ships with the nix dev shell (whatever its build number)
const browsers = process.env.PLAYWRIGHT_BROWSERS_PATH;
const shell = browsers && readdirSync(browsers).find((d) => d.startsWith("chromium_headless_shell-"));
const executablePath = shell ? `${browsers}/${shell}/chrome-headless-shell-linux64/chrome-headless-shell` : undefined;
const browser = await chromium.launch({ executablePath });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const problems = [];
page.on("console", (msg) => {
  if (msg.type() === "error" || msg.type() === "warning") problems.push(`${msg.type()}: ${msg.text()}`);
});
page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));

const shot = async (name) => {
  await page.screenshot({ path: `${out}/${name}.png` });
  const t = await page.evaluate(() => globalThis.__table && { f: globalThis.__table.frames(), t: globalThis.__table.tweens() });
  console.log("shot", name, t ? JSON.stringify(t) : "");
};
const wait = (ms) => page.waitForTimeout(ms);

await page.goto(url);
await wait(1200);
await shot("01-start");

await page.getByRole("button", { name: "HOST GAME" }).click();
await page.getByText("LOBBY CODE").waitFor();
await wait(500);
await shot("02-lobby-empty");

await page.locator("select").first().selectOption("Sharp");
for (let i = 0; i < 5; i++) {
  await page.getByRole("button", { name: "ADD BOT" }).click();
  await wait(150);
}
await wait(500);
await shot("03-lobby-bots");

await page.getByRole("button", { name: "START GAME" }).click();
await wait(1200);
await shot("04-game-waiting");

await page.getByRole("button", { name: "START MATCH" }).click();
await wait(1500);
await shot("05-match-countdown");
await wait(2500);
await shot("06-round-start");

// play: our turn may or may not be first; try a move and watch the bots
await page.keyboard.press("Space");
await wait(200);
await page.keyboard.type("1");
await wait(300);
await shot("07-clock-typing");
await page.keyboard.press("Enter");
await wait(450);
await shot("08-reveal-zoom");
for (let i = 0; i < 6; i++) {
  await wait(1500);
  await shot(`09-play-${i}`);
}

// hover the bottom to raise the hands, then palm-up zone
const box = await page.locator(".square").boundingBox();
if (box) {
  await page.mouse.move(box.x + box.width * 0.56, box.y + box.height * 0.99);
  await wait(400);
  await shot("10-hands-single");
  await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.9);
  await wait(500);
  await shot("11-hands-palm");
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.9);
  await wait(500);
  await shot("12-hands-double");
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.3);
}

await page.keyboard.press("e");
await wait(700);
await shot("13-error-splash");
await wait(1600);
await shot("14-verdict");
await wait(2500);
await shot("15-after-pickup");

// rules peek
const firstRule = page.locator("[data-rule]").first();
await firstRule.hover();
await wait(300);
await shot("16-rule-peek");

for (const tab of ["LOG", "SETTINGS", "CLIENT"]) {
  await page.getByRole("tab", { name: tab }).click();
  await wait(250);
  await shot(`17-tab-${tab.toLowerCase()}`);
}

console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
