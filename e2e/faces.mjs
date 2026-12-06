// Draws every card face in the browser (canvas path, no Pixi) and screenshots the sheet.
import { launch, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "faces");
const { browser, page, problems } = await launch({ width: 1300, height: 1100 });
await page.goto("http://localhost:5173/");
await page.waitForTimeout(800);
await page.evaluate(async () => {
  const art = await import("/src/theme/art/scans.ts");
  await art.preloadCardArt();
  const deck = {
    Sun: ["One", "Three", "Four", "Five", "Six", "SevenThirty", "Eleven", "Twelve"],
    Hourglass: ["One", "Two", "Three", "Four", "Five", "Six", "Ten", "Eleven"],
    Chinese: ["One", "Two", "Four", "Five", "Six", "Seven", "EightThirty", "Twelve"],
    Yellow: ["One", "Two", "Three", "Four", "Five", "Nine", "Ten", "Eleven"],
    Purple: ["Two", "Three", "Six", "Seven", "Eight", "Nine", "TenThirty", "Twelve"],
    Watch: ["One", "Two", "Seven", "Eight", "Nine", "Ten", "ElevenThirty", "Twelve"],
    Atomic: ["Two", "Three", "Eight", "Nine", "Ten", "Eleven", "TwelveThirty"],
    TimeMachine: ["One", "Three", "Four", "Five", "Six", "Seven", "Eight", "NineThirty"],
  };
  const sheet = document.createElement("div");
  sheet.style.cssText = "position:fixed;inset:0;z-index:999;background:#2a2040;display:grid;grid-template-columns:repeat(8,150px);gap:6px;padding:6px";
  for (const [clock, times] of Object.entries(deck))
    for (const time of times) {
      const c = art.drawScannedFace({ clock, time });
      if (!c) continue;
      c.style.width = c.style.height = "150px";
      c.title = `${clock}-${time}`;
      sheet.appendChild(c);
    }
  document.body.appendChild(sheet);
});
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/faces.png` });
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
