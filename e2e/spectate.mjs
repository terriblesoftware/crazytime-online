// Spectating, in both looks: SPECTATE above LEAVE LOBBY; mid-match it warns first, then gives up
// the seat (no error button, no clock or keypad, the table seats only the players); JOIN NEXT
// MATCH deals you in again from the next match. usage: node spectate.mjs [out-dir]
import { launch, send, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "spectate");
const problems = [];
for (const look of ["classic", "minimal"]) {
  const { browser, page, problems: pageProblems } = await launch({ width: 1440, height: 900 });
  const fail = (m) => problems.push(`${look}: ${m}`);
  await page.addInitScript((l) => localStorage.setItem("chaoz.settings", JSON.stringify({ look: l, lookChosen: true, backdrop: "painted" })), look);
  await page.goto("http://localhost:5173/");
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: /HOST GAME/i }).click();
  await page.waitForFunction(() => globalThis.__session.model.lobby !== null);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => globalThis.__session.addBot("Level2"));
    await page.waitForTimeout(120);
  }
  const lobby = await page.evaluate(() => globalThis.__session.model.lobby);
  await send(page, { SetSettings: { ...lobby.settings, action_timeout_rate: 60000, auto_start_round: null } });
  await send(page, "StartMatch");
  await page.waitForFunction(() => globalThis.__session.model.lobby.game.match);
  const seated = () =>
    page.evaluate(() => {
      const l = globalThis.__session.model.lobby;
      return Boolean(l.game.match?.seats.some((s) => s.id === l.you));
    });
  const spectating = () =>
    page.evaluate(() => {
      const l = globalThis.__session.model.lobby;
      return l.players.find((p) => p.id === l.you).spectating;
    });
  if (!(await seated())) fail("not dealt in at first");

  // mid-match: the warning first; "keep playing" changes nothing
  const toggle = page.getByRole("button", { name: /^(SPECTATE|JOIN NEXT MATCH)$/i });
  await toggle.click();
  const dialog = page.getByRole("alertdialog");
  if (!(await dialog.isVisible())) fail("no warning before giving up the seat");
  await page.screenshot({ path: `${out}/${look}-warning.png` });
  await dialog.getByRole("button", { name: "KEEP PLAYING" }).click();
  await page.waitForTimeout(300);
  if ((await spectating()) || !(await seated())) fail("keep playing still gave up the seat");

  // watch: the seat is gone, the controls too
  await toggle.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "WATCH" }).click();
  await page.waitForFunction(() => {
    const l = globalThis.__session.model.lobby;
    return l.players.find((p) => p.id === l.you).spectating;
  });
  await page.waitForTimeout(600);
  if (await seated()) fail("still seated after watching");
  const controls = await page.evaluate(
    () => document.querySelectorAll(".error-btn, .clock, .pad, .bottom .controls, [aria-label=ERROR], [aria-label=Error]").length,
  );
  if (controls > 0) fail(`controls still visible (${controls})`);
  const seats = await page.evaluate(() => globalThis.__session.model.lobby.game.match?.seats.length ?? 0);
  if (seats !== 3) fail(`the match should go on with 3 seats, has ${seats}`);
  await page.screenshot({ path: `${out}/${look}-watching.png` });

  // play again: dealt in from the next match, not this one
  await page.getByRole("button", { name: "JOIN NEXT MATCH" }).click();
  await page.waitForTimeout(300);
  if (await spectating()) fail("still spectating after JOIN NEXT MATCH");
  if (await seated()) fail("dealt into the running match");
  await send(page, "CancelMatch");
  await page.waitForTimeout(300);
  await send(page, "StartMatch");
  await page.waitForFunction(() => globalThis.__session.model.lobby.game.match);
  if (!(await seated())) fail("not dealt into the next match");
  problems.push(...pageProblems.map((p) => `${look}: ${p}`));
  await browser.close();
}
console.log(problems.length ? "FAIL" : "PASS", "spectating");
console.log("problems:", problems.length ? problems.join("\n") : "none");
