// The server is stopped in the middle of a round and started again (as a rebuild does): both players
// are told, can export the rules, and are back at the same table by themselves. Then once more, but
// the lobbies are lost: the rules can still be exported.
// usage: node restart.mjs <server binary> [out dir]   (URL_WEB: a dev page)
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch, outDir } from "./lib.mjs";

const [binary, out = "test-results/restart"] = process.argv.slice(2);
const URL_WEB = process.env.URL_WEB ?? "http://localhost:5173/";
const PORT = process.env.PORT ?? "1238";
const state = mkdtempSync(join(tmpdir(), "chaoz-restart-"));
outDir(out);
const fail = [];
const check = (ok, what) => ok || fail.push(what);

let server;
async function start() {
  server = spawn(binary, {
    env: { ...process.env, CRAZYTIME_PORT: PORT, STATE_DIRECTORY: state },
    stdio: "ignore",
  });
  for (let i = 0; i < 50; i++) {
    if (
      await fetch(`http://localhost:${PORT}/`).then(
        () => true,
        () => false,
      )
    )
      return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("the server does not start");
}
/** as systemd does; returns how long it took */
async function stop() {
  const at = Date.now();
  const ended = new Promise((r) => server.once("exit", r));
  server.kill("SIGTERM");
  check((await ended) === 0, "the server did not end well");
  return Date.now() - at;
}

const {
  browser,
  page: host,
  problems,
} = await launch({
  width: 1440,
  height: 900,
});
const guest = await (
  await browser.newContext({ viewport: { width: 1440, height: 900 } })
).newPage();
guest.on("pageerror", (e) => problems.push(`guest: ${e.message}`));
const pages = [
  [host, "classic"],
  [guest, "minimal"],
];
const lobby = (page) =>
  page.evaluate(() => {
    const { lobby } = globalThis.__session.model;
    return (
      lobby && {
        code: lobby.code,
        you: lobby.you,
        rules: lobby.game.rules.map((r) => r.criteria.english),
        online: lobby.players.map((p) => p.online),
        match: lobby.game.match !== null,
        round: lobby.game.match?.round != null,
      }
    );
  });
const until = (page, test, what, timeout = 15000) =>
  page
    .waitForFunction(test, null, { timeout, polling: 100 })
    .catch(() => fail.push(`${what}: never happened`));
const popup = (page) => page.getByRole("alertdialog");
async function exported(page, what) {
  const saved = page
    .waitForEvent("download", { timeout: 5000 })
    .catch(() => null);
  await popup(page).getByRole("button", { name: "Export rules" }).click();
  const file = await saved;
  const text = file ? readFileSync(await file.path(), "utf8") : "";
  check(text.includes("criteria"), `${what}: no rules exported`);
}

try {
  await start();
  for (const [page, look] of pages) {
    await page.goto(URL_WEB);
    await page.waitForTimeout(800);
    await page.evaluate(
      (settings) => globalThis.__session.saveSettings(settings),
      {
        look,
        lookChosen: true,
        backdrop: "painted",
        animations: false,
        endpoint: `http://localhost:${PORT}`,
      },
    );
    await until(page, () => globalThis.__session.status.kind === "open", look);
  }
  await host.evaluate(() => globalThis.__session.host());
  await until(host, () => globalThis.__session.model.lobby, "hosting");
  const { code } = await lobby(host);
  await guest.evaluate((c) => globalThis.__session.join(c), code);
  await until(guest, () => globalThis.__session.model.lobby, "joining");
  await host.evaluate(() => {
    globalThis.__session.addBot(3);
    globalThis.__session.send("AddNewRule");
    globalThis.__session.send("StartMatch");
  });
  await until(
    host,
    () => globalThis.__session.model.lobby?.game.match?.round,
    "a round",
  );
  await host.waitForTimeout(1500);
  const before = await lobby(guest);

  // ---- it restarts
  const took = await stop();
  check(took < 1500, `stopping took ${took} ms`);
  for (const [page, look] of pages) {
    await popup(page)
      .waitFor({ timeout: 3000 })
      .catch(() => fail.push(`${look}: not told`));
    check((await lobby(page))?.code === code, `${look}: the table is gone`);
    await exported(page, look);
    await page.screenshot({ path: `${out}/${look}-restarting.png` });
  }
  await host.waitForTimeout(1500);
  await start();
  for (const [page, look] of pages) {
    await popup(page)
      .waitFor({ state: "detached", timeout: 8000 })
      .catch(() => fail.push(`${look}: the popup stays`));
    const after = await lobby(page);
    check(
      after?.code === code && after.match,
      `${look}: not back at the table`,
    );
    check(after?.rules.join() === before.rules.join(), `${look}: other rules`);
  }
  check((await lobby(guest))?.you === before.you, "another seat");
  await until(
    host,
    () => globalThis.__session.model.lobby?.game.match?.round,
    "the next round",
  );
  check((await lobby(host))?.online.every(Boolean), "somebody is offline");
  await host.waitForTimeout(1000);
  for (const [page, look] of pages)
    await page.screenshot({ path: `${out}/${look}-back.png` });

  // ---- and once more, but what was kept is lost
  await stop();
  rmSync(join(state, `lobbies-${PORT}.json`));
  await start();
  for (const [page, look] of pages) {
    const ok = popup(page).getByRole("button", { name: "OK" });
    await ok
      .waitFor({ timeout: 8000 })
      .catch(() => fail.push(`${look}: not told that it is gone`));
    await exported(page, `${look}, gone`);
    await page.screenshot({ path: `${out}/${look}-gone.png` });
    check(
      (await page.getByText("disconnected for too long").count()) === 0,
      `${look}: blames the player`,
    );
    await ok.click();
    check((await popup(page).count()) === 0, `${look}: cannot be closed`);
    check((await lobby(page)) === null, `${look}: still in the lobby`);
  }
} catch (error) {
  fail.push(String(error));
} finally {
  server?.kill("SIGKILL");
  rmSync(state, { recursive: true, force: true });
  await browser.close();
}
// (the page cannot reach a server that is not there)
const real = problems.filter(
  (p) => !/WebSocket|ERR_CONNECTION|Failed to load/.test(p),
);
console.log(fail.length || real.length ? "FAIL restart" : "PASS restart");
for (const line of [...fail, ...real]) console.log(" -", line);
process.exit(fail.length || real.length ? 1 : 0);
