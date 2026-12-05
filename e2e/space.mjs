// Frames of the moving space backdrop at fixed moments (to judge motion and clock fly-bys).
import { launch, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "space");
const { browser, page, problems } = await launch({ width: 1600, height: 1000 });
await page.goto("http://localhost:5173/");
await page.waitForTimeout(800);
await page.evaluate(async () => {
  const { startSpaceShader } = await import("/src/theme/art/spaceShader.ts");
  const { SPACE_ART_URL } = await import("/src/theme/art/space.ts");
  const sheet = document.createElement("div");
  sheet.style.cssText = "position:fixed;inset:0;z-index:999;background:#000;display:grid;grid-template-columns:repeat(4,1fr);gap:4px";
  document.body.appendChild(sheet);
  for (let i = 0; i < 12; i++) {
    const c = document.createElement("canvas");
    c.style.cssText = "width:100%;aspect-ratio:16/10;display:block";
    sheet.appendChild(c);
    startSpaceShader(c, { imageUrl: SPACE_ART_URL, time: 300 + i * 5, scale: 1 });
  }
});
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/frames.png` });
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
