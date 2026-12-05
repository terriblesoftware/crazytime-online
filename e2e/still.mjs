// screenshot a single page: node still.mjs <file> [url] [width] [height]
import { launch } from "./lib.mjs";
const [file, url = "http://localhost:5173/", w = "1600", h = "900"] = process.argv.slice(2);
const { browser, page, problems } = await launch({ width: Number(w), height: Number(h) });
await page.goto(url);
await page.waitForTimeout(1200);
await page.screenshot({ path: file });
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
