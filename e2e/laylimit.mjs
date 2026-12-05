// The anti-dump rules in a real game: one card per second, and dumped cards come back.
import { launch, hostWithBots, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "laylimit");
const { browser, page, problems } = await launch();
const check = (label, ok) => {
  console.log(ok ? "PASS" : "FAIL", label);
  if (!ok) process.exitCode = 1;
};
const mine = () =>
  page.evaluate(() => {
    const lobby = globalThis.__session.model.lobby;
    return lobby.game.match.seats.find((s) => s.id === lobby.you).hidden;
  });
const myLays = () =>
  page.evaluate(() => globalThis.__session.log.filter((e) => e.text.startsWith("Player #1: said") || e.text.startsWith("Player #1: laid")).length);

await hostWithBots(page, "http://localhost:5173/", ["Rookie", "Rookie", "Rookie"]);
await page.getByRole("button", { name: "START GAME" }).click();
await page.waitForTimeout(600);
await send(page, "StartMatch");
await page.waitForFunction(() => globalThis.__session.model.lobby?.game?.match?.round, null, { timeout: 15000 });
await page.mouse.move(10, 10);

// 1. two lays in quick succession: the second is refused
const before = await myLays();
await page.keyboard.type("5");
await page.keyboard.press("Enter");
await page.keyboard.type("6");
await page.keyboard.press("Enter");
await page.waitForTimeout(500);
check("only one of two quick lays goes through", (await myLays()) - before === 1);
check("the refusal is explained", await page.getByText("One card at a time").isVisible());
await page.screenshot({ path: `${out}/refused.png` });

// 2. dump cards out of turn, one per 1.1 s; after the round ends they all come back
await page.waitForFunction(() => !globalThis.__session.model.lobby?.game?.match?.round, null, { timeout: 20000 });
await page.waitForFunction(() => globalThis.__session.model.lobby?.game?.match?.round, null, { timeout: 20000 });
await page.waitForTimeout(300);
const pile = await mine();
let dumped = 0;
for (let i = 0; i < 6; i++) {
  const ok = await page.evaluate(() => Boolean(globalThis.__session.model.lobby?.game?.match?.round));
  if (!ok) break;
  await send(page, { PerformAction: { Move: "LayCard" } });
  dumped++;
  await page.waitForTimeout(1100);
}
await page.waitForFunction(() => !globalThis.__session.model.lobby?.game?.match?.round, null, { timeout: 20000 });
await page.waitForTimeout(2500);
const after = await mine();
console.log(`pile ${pile} -> dumped ${dumped} -> ${after}`);
check("the dumped cards came back (pile not smaller than before)", after >= pile);
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
