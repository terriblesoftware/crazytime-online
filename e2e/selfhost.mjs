// The one-process setup: the game server serving the web client it was built with
// (CRAZYTIME_WEB_DIR, `nix run`). A production build, so only through the screen: host, add two
// bots, start, and see the cards dealt and a round begin. The server needs CRAZYTIME_DEV_BOTS=1.
// usage: node selfhost.mjs [url]
import { launch } from "./lib.mjs";

const url = process.argv[2] ?? "http://localhost:1313/";
const { browser, page, problems } = await launch({ width: 1440, height: 900 });
const fail = (m) => problems.push(m);
await page.addInitScript(() => localStorage.setItem("chaoz.settings", JSON.stringify({ look: "minimal", lookChosen: true })));
await page.goto(url);
await page.waitForTimeout(1200);
await page.getByRole("button", { name: /HOST GAME/i }).click();
// in a lobby: its code is shown (the server answered over the WebSocket of this same address)
await page.locator("[role=tab]", { hasText: "LOBBY" }).first().click();
const add = page.getByRole("button", { name: "Add", exact: true });
await add.waitFor({ timeout: 10000 }).catch(() => fail("never got into a lobby"));
for (let i = 0; i < 2; i++) {
  await add.click();
  await page.waitForTimeout(300);
}
await page.getByRole("button", { name: "START MATCH" }).click();
await page.waitForTimeout(2500);
const counts = await page.locator(".table .count").allTextContents();
if (counts.length !== 3 || counts.some((c) => Number(c) <= 0)) fail(`cards not dealt: ${JSON.stringify(counts)}`);
// the stored settings keep no server address of their own (the build's default is used)
const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("chaoz.settings") ?? "{}"));
if ("endpoint" in stored) fail(`the default server address was stored: ${stored.endpoint}`);
await page.screenshot({ path: `${process.argv[3] ?? "."}/selfhost.png` });
console.log(problems.length ? "FAIL" : "PASS", "the server serves a playable client");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
