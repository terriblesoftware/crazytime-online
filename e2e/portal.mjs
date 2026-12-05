// Renders the portal clock at the concept's animation states side by side, 3× enlarged.
import { launch, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "portal");
const { browser, page, problems } = await launch({ width: 1800, height: 520 });
await page.goto("http://localhost:5173/");
await page.waitForTimeout(600);
await page.evaluate(async () => {
  const art = await import("/src/theme/art/portal.ts");
  const sheet = document.createElement("div");
  sheet.style.cssText = "position:fixed;inset:0;z-index:999;background:#0d0a16;display:flex;gap:10px;padding:10px;align-items:flex-start";
  for (const u of [0, 0.5, 0.75, 0.9, 0.95, 1]) {
    const c = document.createElement("canvas");
    c.width = art.PORTAL_W;
    c.height = art.PORTAL_H;
    c.style.cssText = `width:${art.PORTAL_W * 3}px;height:${art.PORTAL_H * 3}px;image-rendering:pixelated`;
    art.paintPortal(c.getContext("2d"), { angle: -128, swirl: u < 0.85 ? 0 : -(u - 0.85) * 8, urgency: u, time: 1.3 });
    sheet.appendChild(c);
  }
  document.body.appendChild(sheet);
});
await page.waitForTimeout(200);
await page.screenshot({ path: `${out}/states.png` });
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
