import { chromium, firefox } from "playwright-core";
import { mkdirSync, readdirSync } from "node:fs";

/**
 * launches the nix-provided headless chromium (whatever its build number); `touch` gives the page
 * a touch screen as well as the mouse (for page.touchscreen); `scrollbars` shows them, taking up
 * room as they do on most desktops (headless Chromium hides them)
 */
export async function launch(
  viewport = { width: 1600, height: 900 },
  { touch = false, scrollbars = false } = {},
) {
  const browsers = process.env.PLAYWRIGHT_BROWSERS_PATH;
  const shell =
    browsers &&
    readdirSync(browsers).find((d) => d.startsWith("chromium_headless_shell-"));
  const executablePath = shell
    ? `${browsers}/${shell}/chrome-headless-shell-linux64/chrome-headless-shell`
    : undefined;
  // software WebGL (SwiftShader), so the space shader renders in headless runs too; a desktop
  // Wayland session makes ANGLE ask for a Wayland surface it cannot get, so hide it
  const browser = await chromium.launch({
    executablePath,
    ignoreDefaultArgs: scrollbars ? ["--hide-scrollbars"] : [],
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    env: {
      ...process.env,
      WAYLAND_DISPLAY: "",
      XDG_SESSION_TYPE: "",
      DISPLAY: "",
    },
  });
  const page = await browser.newPage({ viewport, hasTouch: touch });
  // STILL=1: the player has turned animations off (performance setting), from the first page load
  if (process.env.STILL) {
    await page.addInitScript(() => {
      if (!localStorage.getItem("chaoz.settings"))
        localStorage.setItem(
          "chaoz.settings",
          JSON.stringify({ animations: false }),
        );
    });
  }
  const problems = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") problems.push(`console: ${msg.text()}`);
  });
  page.on("pageerror", (err) =>
    problems.push(`pageerror: ${err.stack ?? err.message}`),
  );
  return { browser, page, problems };
}

/** launches the nix-provided headless Firefox, with the same checks for errors */
export async function launchFirefox(viewport = { width: 1600, height: 900 }) {
  const browsers = process.env.PLAYWRIGHT_BROWSERS_PATH;
  const build = readdirSync(browsers).find((d) => d.startsWith("firefox-"));
  const browser = await firefox.launch({
    executablePath: `${browsers}/${build}/firefox/firefox`,
  });
  const page = await browser.newPage({ viewport });
  const problems = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") problems.push(`console: ${msg.text()}`);
  });
  page.on("pageerror", (err) =>
    problems.push(`pageerror: ${err.stack ?? err.message}`),
  );
  return { browser, page, problems };
}

export function outDir(dir) {
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** hosts a lobby with bots; returns once the game screen is up */
export async function hostWithBots(page, url, bots) {
  await page.goto(url);
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: "HOST GAME" }).click();
  // hosting seats you straight at the table; bots join from the Lobby tab (here: by message)
  await page.locator(".square").waitFor();
  // (the arrival lies over it and takes the pointer until its doors are open)
  await page.locator(".arrival").waitFor({ state: "detached", timeout: 30000 });
  for (const level of bots) {
    await page.evaluate((l) => globalThis.__session.addBot(l), level);
    await page.waitForTimeout(120);
  }
}

export const send = (page, message) =>
  page.evaluate((m) => globalThis.__session.send(m), message);
