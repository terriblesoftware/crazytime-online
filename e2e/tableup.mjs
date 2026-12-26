// The classic table is there whatever happens to the page: reloaded at any moment of a match, with a
// stalled or missing card picture, a font that fails, the graphics context lost and given back, and
// the window resized, minimised to nothing, or zoomed. "There" is measured on the picture itself: the
// felt, the rim and the piles are drawn, not only a canvas in the page.
// usage: node tableup.mjs [out-dir] [chromium|firefox] [case,...]
import { launch, launchFirefox, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "tableup");
const which = process.argv[3] ?? "chromium";
const only = process.argv[4]?.split(",");
const URL_WEB = process.env.URL_WEB ?? "http://localhost:5173/";
const { browser, page, problems } = await (
  which === "firefox" ? launchFirefox : launch
)({
  width: 1440,
  height: 960,
});
const context = page.context();
await page.addInitScript(() => {
  const old = JSON.parse(localStorage.getItem("chaoz.settings") ?? "{}");
  localStorage.setItem(
    "chaoz.settings",
    JSON.stringify({
      ...old,
      look: "classic",
      lookChosen: true,
      backdrop: "painted",
    }),
  );
});
// how many graphics contexts the page asks for: a browser takes the oldest away past about 16
await page.addInitScript(() => {
  const seen = new Set();
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
    if (/webgl/.test(kind)) seen.add(this);
    return get.call(this, kind, ...rest);
  };
  globalThis.__contexts = () => seen.size;
});
const fail = (m) => problems.push(m);

/** how much of the table's picture is drawn (0..1), or null with no canvas */
const drawn = async () => {
  const canvas = page.locator(".square .stage canvas");
  if ((await canvas.count()) === 0) return null;
  return page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => {
          const c = document.querySelector(".square .stage canvas");
          const box = c.parentElement.getBoundingClientRect();
          const r = c.getBoundingClientRect();
          if (
            Math.abs(r.width - box.width) > 2 ||
            Math.abs(r.height - box.height) > 2
          )
            return done(-1);
          const small = document.createElement("canvas");
          small.width = small.height = 50;
          const ctx = small.getContext("2d");
          globalThis.__table.render?.();
          // (the canvas fills the room between the panels: only the square with the table in it)
          const table = document.querySelector(".square").getBoundingClientRect();
          const k = c.width / r.width;
          ctx.drawImage(
            c,
            (table.left - r.left) * k,
            (table.top - r.top) * k,
            table.width * k,
            table.height * k,
            0,
            0,
            50,
            50,
          );
          const px = ctx.getImageData(0, 0, 50, 50).data;
          let full = 0;
          for (let i = 3; i < px.length; i += 4) if (px[i] > 200) full++;
          done(full / 2500);
        }),
      ),
  );
};
/** waits until the table is drawn; returns how long it took, or null */
const up = async (within) => {
  const start = Date.now();
  while (Date.now() - start < within) {
    const part = await drawn().catch(() => null);
    if (part !== null && part > 0.4) return Date.now() - start;
    await page.waitForTimeout(100);
  }
  return null;
};
const check = async (name, within) => {
  const took = await up(within);
  if (took === null) {
    fail(
      `${name}: no table within ${within} ms (drawn: ${await drawn().catch(String)})`,
    );
    await page.screenshot({
      path: `${out}/${which}-${name.replace(/\W+/g, "-")}.png`,
    });
  } else console.log(`  ${name}: ${took} ms`);
};
const cases = {
  async reloads() {
    for (let i = 0; i < 6; i++) {
      await page.waitForTimeout(300 + i * 450);
      await page.reload();
      await page.waitForFunction(
        () => globalThis.__session?.model.lobby,
        null,
        { timeout: 15000 },
      );
      await check(`reload ${i + 1}`, 5000);
    }
  },
  async stalled() {
    let held = [];
    await context.route("**/art/cards/{back,Sun-One}.webp", (route) =>
      held.push(route),
    );
    await page.reload();
    await check("a card picture stalls", 5000);
    for (const route of held) await route.continue();
    await context.unroute("**/art/cards/{back,Sun-One}.webp");
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${out}/${which}-stalled-then-there.png` });
  },
  async missing() {
    await context.route("**/art/cards/{back,Sun-One}.webp", (route) =>
      route.abort(),
    );
    await page.reload();
    await check("a card picture fails", 5000);
    await context.unroute("**/art/cards/{back,Sun-One}.webp");
  },
  async font() {
    await context.route(/silkscreen.*\.woff2?/i, (route) => route.abort());
    await page.reload();
    await check("a font fails", 5000);
    await context.unroute(/silkscreen.*\.woff2?/i);
  },
  async context() {
    await page.reload();
    await check("before losing the context", 5000);
    await page.evaluate(async () => {
      const c = document.querySelector(".square .stage canvas");
      const gl = c.getContext("webgl2") ?? c.getContext("webgl");
      const lose = gl.getExtension("WEBGL_lose_context");
      lose.loseContext();
      await new Promise((done) => setTimeout(done, 300));
      lose.restoreContext();
    });
    await page.waitForTimeout(300);
    await check("the context came back", 4000);
  },
  async resized() {
    for (const [w, h] of [
      [900, 600],
      [2200, 700],
      [300, 200],
      [1440, 960],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      await check(`${w}x${h}`, 2000);
    }
    // the window's edge dragged back and forth for a while
    const before = await page.evaluate(() => globalThis.__contexts());
    for (let i = 0; i < 20; i++) {
      await page.setViewportSize({
        width: 1440 - (i % 5) * 60,
        height: 960 - (i % 4) * 50,
      });
      await page.waitForTimeout(350);
    }
    const made = (await page.evaluate(() => globalThis.__contexts())) - before;
    console.log(
      `  graphics contexts: ${before}, and ${made} more after 20 sizes`,
    );
    if (made > 2) fail(`resizing made ${made} new graphics contexts`);
    // hidden for a while (a zero-sized box), then back
    await page.evaluate(
      () => (document.querySelector(".app").style.display = "none"),
    );
    await page.waitForTimeout(300);
    await page.evaluate(
      () => (document.querySelector(".app").style.display = ""),
    );
    await check("shown again", 2000);
  },
};

await page.goto(URL_WEB);
await page.waitForTimeout(1200);
await page.getByRole("button", { name: "HOST GAME" }).click({ timeout: 20000 });
await page.waitForFunction(() => globalThis.__session.model.lobby !== null);
for (let i = 0; i < 9; i++)
  await page.evaluate(() => globalThis.__session.addBot("Level2"));
await page.waitForTimeout(400);
await page.evaluate(() => {
  const s = globalThis.__session;
  s.send({
    SetSettings: {
      ...s.model.lobby.settings,
      action_timeout_rate: 3000,
      auto_start_round: 1500,
    },
  });
  s.send("StartMatch");
});
await page.waitForTimeout(1500);
for (const [name, go] of Object.entries(cases))
  if (!only || only.includes(name))
    await go().catch((e) => fail(`${name}: ${String(e).split("\n")[0]}`));
await browser.close();
// (the pictures and fonts held back here are meant to fail)
const real = problems.filter(
  (p) => !/ERR_FAILED|Failed to load resource|downloadable font/.test(p),
);
console.log(
  real.length === 0
    ? `PASS the table is always there (${which})`
    : `FAIL (${which})\n${real.join("\n")}`,
);
process.exit(real.length === 0 ? 0 : 1);
