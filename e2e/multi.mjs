// Two real browser sessions: host, invite-link join, rename, host transfer, kick.
import { chromium } from "playwright-core";
import { readdirSync } from "node:fs";
import { outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "multi");
const url = "http://localhost:5173/";
const browsers = process.env.PLAYWRIGHT_BROWSERS_PATH;
const shell = readdirSync(browsers).find((d) => d.startsWith("chromium_headless_shell-"));
const browser = await chromium.launch({ executablePath: `${browsers}/${shell}/chrome-headless-shell-linux64/chrome-headless-shell` });
const problems = [];
const open = async () => {
  const context = await browser.newContext({ viewport: { width: 1400, height: 820 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => problems.push(e.message));
  return page;
};
const check = (label, ok) => {
  console.log(ok ? "PASS" : "FAIL", label);
  if (!ok) process.exitCode = 1;
};

const host = await open();
await host.goto(url);
await host.waitForTimeout(800);
await host.getByRole("button", { name: "HOST GAME" }).click();
await host.locator(".square").waitFor();
const code = await host.evaluate(() => globalThis.__session.model.lobby.code);
check("host sees its code in the URL", host.url().endsWith(`#${code}`));

const guest = await open();
await guest.goto(`${url}#${code}`);
await guest.locator(".square").waitFor({ timeout: 8000 });
check("guest auto-joined from the invite link", (await guest.evaluate(() => globalThis.__session.model.lobby?.code)) === code);

await guest.evaluate(() => globalThis.__session.rename("Bea"));
await host.waitForTimeout(500);
check("host sees the new name", await host.evaluate(() => globalThis.__session.model.lobby.players.some((p) => p.name === "Bea")));
await host.screenshot({ path: `${out}/1-host-lobby.png` });
await guest.screenshot({ path: `${out}/2-guest-lobby.png` });

const guestId = await guest.evaluate(() => globalThis.__session.model.lobby.you);
await host.evaluate((id) => globalThis.__session.send({ TransferHost: id }), guestId);
await host.waitForTimeout(400);
check("host transfer reaches both", (await host.evaluate(() => globalThis.__session.model.lobby.host)) === guestId && (await guest.evaluate(() => globalThis.__session.model.lobby.host)) === guestId);
const hostId = await host.evaluate(() => globalThis.__session.model.lobby.you);
await guest.evaluate((id) => globalThis.__session.send({ TransferHost: id }), hostId);
await host.waitForTimeout(400);

await host.evaluate((id) => globalThis.__session.send({ KickPlayer: id }), guestId);
await guest.waitForTimeout(600);
check("kicked guest is back on the start screen", await guest.getByRole("button", { name: "HOST GAME" }).isVisible());
check("kicked guest is told why", await guest.getByText("The host removed you").isVisible());
await guest.screenshot({ path: `${out}/3-guest-kicked.png` });

// reconnect: reload keeps the seat
await guest.goto(`${url}#${code}`);
await guest.locator(".square").waitFor({ timeout: 8000 });
await guest.reload();
await guest.locator(".square").waitFor({ timeout: 8000 });
const players = await host.evaluate(() => globalThis.__session.model.lobby.players.length);
check("a reload reconnects to the same seat (no duplicate player)", players === 2);

console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
