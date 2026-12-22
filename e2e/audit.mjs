// Measures the minimal look for layout slips a screenshot hides at a glance: in every visible
// button, tile and pill, is the content centred, and is any text cut off or spilling out?
// Run at several states and screen shapes. usage: node audit.mjs [width] [height]
import { launch, send } from "./lib.mjs";

const width = Number(process.argv[2] ?? 390);
const height = Number(process.argv[3] ?? 844);
const { browser, page, problems } = await launch({ width, height });
await page.addInitScript(() => localStorage.setItem("chaoz.settings", JSON.stringify({ look: "minimal", name: "Ana" })));
const found = new Set();

async function audit(state) {
  const issues = await page.evaluate(() => {
    const out = [];
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0;
    };
    const label = (el) =>
      `${el.tagName.toLowerCase()}.${[...el.classList].filter((c) => !c.startsWith("svelte-")).join(".")} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 24)}"`;
    for (const el of document.querySelectorAll("button, .m-btn, .tag, .count, .pool, .tile, .box, .chip")) {
      if (!visible(el) || el.closest("[aria-hidden=true]")) continue;
      const r = el.getBoundingClientRect();
      // the content's box: its text and children in the flow (badges placed apart, like a key's
      // letter in the corner, are not content)
      const rects = [];
      for (const node of el.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) {
          if (!node.textContent.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          rects.push(range.getBoundingClientRect());
        } else if (node.nodeType === Node.ELEMENT_NODE && getComputedStyle(node).position !== "absolute" && visible(node)) {
          rects.push(node.getBoundingClientRect());
        }
      }
      if (rects.length === 0) continue;
      const c = {
        left: Math.min(...rects.map((q) => q.left)),
        right: Math.max(...rects.map((q) => q.right)),
        top: Math.min(...rects.map((q) => q.top)),
        bottom: Math.max(...rects.map((q) => q.bottom)),
      };
      c.width = c.right - c.left;
      c.height = c.bottom - c.top;
      if (c.width === 0 || c.height === 0) continue;
      const s = getComputedStyle(el);
      const centredX = s.textAlign !== "left" && s.justifyContent !== "flex-start" && s.justifyContent !== "start";
      const dx = c.left + c.width / 2 - (r.left + r.width / 2);
      const dy = c.top + c.height / 2 - (r.top + r.height / 2);
      // only boxes meant to centre their content (buttons, tiles); a list row is left-aligned
      if (Math.abs(dy) > 3 && r.height > 24) out.push(`off-centre vertically by ${dy.toFixed(0)}px: ${label(el)}`);
      if (centredX && Math.abs(dx) > 3 && r.width < 400 && !el.classList.contains("strip"))
        out.push(`off-centre horizontally by ${dx.toFixed(0)}px: ${label(el)}`);
      if (el.scrollWidth > el.clientWidth + 1 && s.overflow !== "visible")
        out.push(`text cut off (${el.scrollWidth} > ${el.clientWidth}): ${label(el)}`);
      if (c.right > r.right + 1 || c.left < r.left - 1) out.push(`content spills out: ${label(el)}`);
    }
    // the table (seats, names, bubbles, the lobby code on it) never runs into the controls beside it
    const controls = [...document.querySelectorAll(".under .error-btn, .under .pad")].filter(visible);
    const onTable = [...document.querySelectorAll(".table .slot, .table .name, .table .bubble, .middle")].filter(visible);
    for (const a of onTable) {
      const ra = a.getBoundingClientRect();
      for (const b of controls) {
        const rb = b.getBoundingClientRect();
        if (ra.left < rb.right - 1 && ra.right > rb.left + 1 && ra.top < rb.bottom - 1 && ra.bottom > rb.top + 1)
          out.push(`overlaps the controls: ${label(a)} with ${label(b)}`);
      }
    }
    return out;
  });
  for (const i of issues) {
    const key = `${i}`;
    if (!found.has(key)) {
      found.add(key);
      console.log(`[${state}] ${i}`);
    }
  }
}

await page.goto("http://localhost:5173/");
await page.waitForTimeout(900);
await audit("start");
await page.getByRole("button", { name: "HOST GAME" }).click();
await page.waitForFunction(() => globalThis.__session.model.lobby !== null);
await page.waitForTimeout(500);
await audit("lobby-alone");
for (let i = 0; i < 3; i++) {
  await page.evaluate(() => globalThis.__session.addBot("Level2"));
  await page.waitForTimeout(150);
}
await page.waitForTimeout(400);
await audit("lobby");
const strip = page.locator("button.strip");
if (await strip.count()) await strip.click();
await page.waitForTimeout(250);
await page.locator(".rule .row").first().click();
await page.waitForTimeout(600);
await audit("rules-open");
await page.locator(".rule.on .row").click();
if (await strip.count()) await strip.click();
const menuButton = page.getByRole("button", { name: "Menu" });
for (const tab of ["MATCH", "LOG", "LOBBY", "SETUP", "DEVICE"]) {
  if ((await page.locator(".sheet").count()) === 0 && (await page.locator(".side").count()) === 0 && (await menuButton.count()))
    await menuButton.first().click();
  await page.locator("[role=tab]", { hasText: tab }).first().click();
  await page.waitForTimeout(200);
  await audit(`menu-${tab.toLowerCase()}`);
}
const close = page.locator(".sheet").getByRole("button", { name: "Close" });
if (await close.count()) await close.click();
const lobby = await page.evaluate(() => globalThis.__session.model.lobby);
await send(page, { SetSettings: { ...lobby.settings, action_timeout_rate: 60000 } });
await send(page, "StartMatch");
await page.waitForFunction(() => globalThis.__session.model.lobby.game?.match?.round);
await page.waitForTimeout(1200);
await audit("round");
await page.keyboard.press("n");
await page.waitForTimeout(100);
await audit("phrase");
await page.keyboard.press("Escape");
await page.keyboard.press("e");
await page.waitForTimeout(1600);
await audit("verdict");
console.log(found.size === 0 && problems.length === 0 ? "PASS layout audit" : `FAIL layout audit: ${found.size} findings`, problems.join("\n"));
await browser.close();
