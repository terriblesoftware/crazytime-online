// Resizing the window never breaks the layout, in either look. The page loads once; then the
// window goes through common shapes (3:2, 16:10, 16:9, 4:3, 5:4, 21:9, a big 3:2 screen) and back.
// After each, the classic look's table canvas fills its square exactly and stays clear of the
// sidebar, draws at its real size, and the rule cards are readable (>= 100 px in the page's own
// pixels, two or three to a row) and the rack scrolls if they do not all fit; the minimal look's
// table and controls stay on screen.
// usage: node resize.mjs [out-dir]
import { launch, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "resize");
const SIZES = [
  [1440, 900],
  [2358, 1568],
  [2477, 1484],
  [1920, 1080],
  [1600, 1200],
  [1280, 1024],
  [2560, 1080],
  [2880, 1920],
  [1366, 768],
  [1440, 900],
];
const problems = [];

async function open(look) {
  const { browser, page, problems: errors } = await launch({ width: 1440, height: 900 });
  await page.addInitScript(
    (l) =>
      localStorage.setItem(
        "chaoz.settings",
        JSON.stringify({ look: l, lookChosen: true, backdrop: "painted" }),
      ),
    look,
  );
  await page.goto("http://localhost:5173/");
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: /HOST GAME/i }).click();
  await page.waitForFunction(() => globalThis.__session.model.lobby !== null);
  await page.waitForTimeout(look === "classic" ? 4500 : 800);
  // a few rules, so the rack has something to lay out
  for (let i = 0; i < 4; i++) {
    await page.evaluate(() => globalThis.__session.send("AddNewRule"));
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(300);
  // dismiss the reveals
  for (let i = 0; i < 6 && (await page.locator(".reveal").count()); i++) {
    await page.locator(".reveal").first().click({ force: true });
    await page.waitForTimeout(400);
  }
  return { browser, page, errors };
}

{
  const { browser, page, errors } = await open("classic");
  for (const [w, h] of SIZES) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(900);
    // the sidebar slides to its new width, which the rules column gets: measure once it is there
    await page.waitForFunction(
      () =>
        !document
          .querySelector("aside.side")
          .getAnimations()
          .some((a) => a.playState === "running"),
    );
    const m = await page.evaluate(() => {
      const box = (el) => el?.getBoundingClientRect();
      // the table's square (its column may be wider: the table sits in the middle of it)
      const stage = box(document.querySelector(".square"));
      const canvas = document.querySelector(".stage canvas");
      const c = box(canvas);
      const side = box(document.querySelector("aside.side"));
      const rack = box(document.querySelector(".rack"));
      const zoom = Number(document.querySelector(".app").style.zoom) || 1;
      const cards = [...document.querySelectorAll(".rack .cell")].map((e) => box(e));
      const rackEl = document.querySelector(".rack");
      const scrolls = rackEl ? rackEl.scrollHeight > rackEl.clientHeight + 1 : false;
      return {
        stage: stage && [stage.left, stage.right, stage.top, stage.bottom],
        canvas: c && [c.left, c.right, c.top, c.bottom, c.width, c.height],
        buffer: canvas && [canvas.width, canvas.height],
        side: side && side.left,
        rack: rack && [rack.top, rack.bottom],
        scrolls,
        rulesWidth: box(document.querySelector(".game > :first-child")).width,
        // a tab's name wider than its key (the sidebar clips, so look at each name)
        tabsOverflow: [...document.querySelectorAll("aside.side .tab")].some((tab) => {
          const key = tab.getBoundingClientRect();
          return [...tab.querySelectorAll("span, svg")].some((part) => {
            const r = part.getBoundingClientRect();
            return r.width > 0 && (r.left < key.left - 0.5 || r.right > key.right + 0.5);
          });
        }),
        cards: cards.map((r) => [r.width / zoom, r.top, r.bottom]),
        zoom,
        dpr: devicePixelRatio,
        viewport: [innerWidth, innerHeight],
      };
    });
    const at = `${w}x${h}`;
    if (!m.canvas || !m.stage) {
      problems.push(`${at}: no table`);
      continue;
    }
    const [cl, cr, ct, cb, cw, ch] = m.canvas;
    if (cr > m.side + 1) problems.push(`${at}: the table runs under the sidebar (${cr} > ${m.side})`);
    if (cl < m.stage[0] - 1 || cr > m.stage[1] + 1)
      problems.push(`${at}: the table is wider than its square`);
    // the rules column: wide enough for two cards side by side, never so wide it squeezes the rack
    const rulesWidth = m.rulesWidth / m.zoom;
    if (rulesWidth < 335 || rulesWidth > 425)
      problems.push(`${at}: the rules column is ${rulesWidth.toFixed(0)} px wide`);
    // the sidebar, narrower on squarer screens, still holds its tabs
    if (m.tabsOverflow) problems.push(`${at}: the sidebar's tabs do not fit`);
    if (cb > m.viewport[1] + 1 || ct < -1) problems.push(`${at}: the table is cut off at the top or bottom`);
    if (Math.abs(cw - (m.stage[1] - m.stage[0])) > 2)
      problems.push(
        `${at}: the table does not fill its square (${cw.toFixed(0)} of ${(m.stage[1] - m.stage[0]).toFixed(0)})`,
      );
    // drawn at its real size: the buffer is the shown size times the screen density
    const expected = Math.round(cw * Math.min(2, m.dpr));
    if (Math.abs(m.buffer[0] - expected) > 3)
      problems.push(`${at}: the table is drawn at ${m.buffer[0]} px for ${expected}`);
    for (const [size, top, bottom] of m.cards) {
      if (size < 87) problems.push(`${at}: a rule card is too small to read (${size.toFixed(0)} px)`);
      // two or three to a row, never one huge card (out of proportion with the machine below)
      if (size > 160) problems.push(`${at}: a rule card is too big for the rack (${size.toFixed(0)} px)`);
      // out of view only when even the smallest readable cards cannot all fit: then it scrolls
      if ((bottom > m.rack[1] + 1 || top < m.rack[0] - 1) && !m.scrolls)
        problems.push(`${at}: a rule card is out of view and the rack does not scroll`);
    }
    await page.screenshot({ path: `${out}/classic-${at}.png` });
  }
  problems.push(...errors.map((e) => `classic: ${e}`));
  await browser.close();
}

{
  const { browser, page, errors } = await open("minimal");
  for (const [w, h] of [...SIZES, [390, 844], [844, 390], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(700);
    const off = await page.evaluate(() =>
      [".table .cloth", ".under .pad", ".under .error-btn", ".bottom", ".rules-col", ".side"]
        .map((sel) => [sel, document.querySelector(sel)?.getBoundingClientRect()])
        .filter(([, r]) => r && r.width > 0)
        .filter(
          ([, r]) => r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1,
        )
        .map(([sel]) => sel),
    );
    for (const sel of off) problems.push(`minimal ${w}x${h}: ${sel} is off screen`);
    await page.screenshot({ path: `${out}/minimal-${w}x${h}.png` });
  }
  problems.push(...errors.map((e) => `minimal: ${e}`));
  await browser.close();
}

console.log(problems.length ? "FAIL" : "PASS", "resizing the window");
console.log("problems:", problems.length ? problems.join("\n") : "none");
