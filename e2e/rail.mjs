// Renders the table rail texture (6 seats) alone, enlarged, for visual review.
import { launch, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "rail");
const { browser, page, problems } = await launch({ width: 1200, height: 1200 });
await page.goto("http://localhost:5173/");
await page.waitForTimeout(600);
await page.evaluate(async () => {
  const { paintRail } = await import("/src/theme/art/rail.ts");
  const { polygon } = await import("/src/scene/geometry.ts");
  const c = paintRail(polygon(42, 6), 2.1 * Math.cos(Math.PI / 6));
  c.style.cssText = "position:fixed;inset:0;z-index:999;width:1200px;height:1200px;image-rendering:pixelated;background:#241a3a";
  document.body.appendChild(c);
});
await page.waitForTimeout(200);
await page.screenshot({ path: `${out}/rail.png`, clip: { x: 0, y: 0, width: 600, height: 600 } });
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
