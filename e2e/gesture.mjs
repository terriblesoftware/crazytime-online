// Hit gesture zones and the in-game leave button, in a real browser.
import { launch, hostWithBots, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "gesture");
const { browser, page, problems } = await launch();
const check = (label, ok) => {
  console.log(ok ? "PASS" : "FAIL", label);
  if (!ok) process.exitCode = 1;
};
await hostWithBots(page, "http://localhost:5173/", ["Level1", "Level1"]);
// (nothing reaches the table before you have arrived)
await page.waitForFunction(() => document.querySelector(".arrival") === null, null, { timeout: 40000 });
// a long turn timeout: on a software GPU the checks below take a while, and the round must not
// time out (closing the hands) before they are done
await page.evaluate(() => {
  const settings = globalThis.__session.model.lobby.settings;
  globalThis.__session.send({ SetSettings: { ...settings, action_timeout_rate: 120000 } });
});
await page.waitForTimeout(300);
await send(page, "StartMatch");
await page.waitForFunction(() => globalThis.__session.model.lobby?.game?.match?.round, null, { timeout: 15000 });
await page.waitForTimeout(600);

const box = await page.locator(".square").boundingBox();
const at = (x, y) => page.mouse.move(box.x + box.width * x, box.y + box.height * y, { steps: 8 });
const state = () =>
  page.evaluate(() => {
    const el = document.querySelector(".hands");
    return !el?.classList.contains("open") ? "closed" : el.classList.contains("palm") ? "palm" : el.classList.contains("double") ? "double" : "single";
  });

await at(0.85, 0.5);
await at(0.85, 0.99);
check("going straight down to the clock does not raise the hands", (await state()) === "closed");
await page.screenshot({ path: `${out}/1-clock-reach.png` });

await at(0.55, 0.5);
await at(0.55, 0.99);
check("one hand opens in the middle", (await state()) === "single");
await at(0.85, 0.97);
check("sliding right turns the palm up", (await state()) === "palm");
await page.screenshot({ path: `${out}/2-palm.png` });
await at(0.3, 0.97);
check("sliding left gives both hands", (await state()) === "double");

// the own pile sits around 72-80% down; rising to 82% keeps it open, 70% closes it
await at(0.55, 0.82);
check("stays open below your pile", (await state()) !== "closed");
await at(0.55, 0.7);
check("closes once above your pile", (await state()) === "closed");

await page.getByRole("button", { name: "LEAVE LOBBY" }).click();
await page.screenshot({ path: `${out}/3-leave-confirm.png` });
await page.getByRole("button", { name: "LEAVE", exact: true }).click();
await page.getByRole("button", { name: "HOST GAME" }).waitFor({ timeout: 5000 });
check("leaving from the game returns to the start screen", true);
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
