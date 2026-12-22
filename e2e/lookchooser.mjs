// The choice of look (D89): asked on the first start (shown here with ?choose-look, as automation
// is otherwise never asked), not again once chosen, and again from either look's "switch theme".
// usage: node lookchooser.mjs <out-dir>
import { launch, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "lookchooser");
const fail = [];
const check = (ok, what) => {
  if (!ok) fail.push(what);
};
const { browser, page, problems } = await launch({ width: 1440, height: 900 });
const chooser = page.locator("[aria-labelledby=look-title]");

await page.goto("http://localhost:5173/?choose-look");
await page.waitForTimeout(800);
check((await chooser.count()) === 1, "the first start does not ask for a look");
check((await chooser.getByText("Keep the current look").count()) === 0, "the first time should have no way round choosing");
await page.screenshot({ path: `${out}/1-first-start.png` });
await page.mouse.click(20, 450);
await page.keyboard.press("Escape");
check((await chooser.count()) === 1, "the first time a click beside it closed it");
await chooser.locator("button.minimal").click();
await page.waitForTimeout(300);
check((await chooser.count()) === 0, "picking did not close the chooser");
check((await page.locator("html.min").count()) === 1, "picking Minimal did not switch the look");

await page.goto("http://localhost:5173/?choose-look");
await page.waitForTimeout(800);
check((await chooser.count()) === 0, "asked again after choosing");

// from the minimal look's settings
await page.getByRole("button", { name: "CLIENT SETTINGS" }).click();
await page.getByRole("button", { name: "Switch theme" }).click();
await page.waitForTimeout(200);
check((await chooser.count()) === 1, "minimal's Switch theme did not ask");
await page.screenshot({ path: `${out}/2-asked-again.png` });
await chooser.getByText("Keep the current look").click();
check((await chooser.count()) === 0, "keeping the look did not close");
await page.getByRole("button", { name: "Switch theme" }).click();
await chooser.locator("button.classic").click();
await page.waitForTimeout(500);
check((await page.locator("html.min").count()) === 0, "picking Classic did not switch the look");

// and from the classic look's corner panel
await page.goto("http://localhost:5173/");
await page.waitForTimeout(900);
await page.getByRole("button", { name: "SWITCH THEME" }).click();
await page.waitForTimeout(200);
check((await chooser.count()) === 1, "classic's switch theme did not ask");
await page.screenshot({ path: `${out}/3-from-classic.png` });
await chooser.locator("h2").click();
check((await chooser.count()) === 1, "a click on the popup itself closed it");
await page.mouse.click(20, 450);
check((await chooser.count()) === 0, "a click beside it did not close it");
await page.getByRole("button", { name: "SWITCH THEME" }).click();
await page.keyboard.press("Escape");
check((await chooser.count()) === 0, "Escape did not close it");

for (const p of problems) fail.push(p);
console.log(fail.length ? `FAIL look chooser\n${fail.join("\n")}` : "PASS look chooser");
await browser.close();
