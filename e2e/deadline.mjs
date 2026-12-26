// A connection that dies without a word (Wi-Fi gone, a laptop asleep, a router forgetting it): nothing
// closes the socket, so only silence tells. The guest plays through a proxy that can go silent.
// Checks that the guest notices and gets their seat back after a short outage, and is told after a long one.
import net from "node:net";
import { launch } from "./lib.mjs";

const url = process.env.URL_WEB ?? "http://localhost:5173/";
const SERVER = Number(process.env.SERVER_PORT ?? 1212);
const PROXY = Number(process.env.PROXY_PORT ?? 1299);

/** while silent, nothing passes in either direction and nothing is closed; new connections hang */
let silent = false;
const waiting = [];
const pass = (from, to) =>
  from.on("data", (data) =>
    silent ? waiting.push([to, data]) : to.write(data),
  );
const proxy = net.createServer((client) => {
  const server = net.connect(SERVER, "127.0.0.1");
  pass(client, server);
  pass(server, client);
  for (const [a, b] of [
    [client, server],
    [server, client],
  ]) {
    a.on("error", () => {});
    // (a dead line does not deliver the goodbye either)
    a.on("close", () => {
      if (!silent) b.destroy();
    });
  }
});
await new Promise((ready) => proxy.listen(PROXY, "127.0.0.1", ready));
const cut = () => (silent = true);
const mend = () => {
  silent = false;
  waiting.length = 0;
};

const { browser, problems } = await launch({ width: 1200, height: 800 });
const fail = (m) => problems.push(m);
async function player(port) {
  const page = await (
    await browser.newContext({ viewport: { width: 1200, height: 800 } })
  ).newPage();
  const settings = {
    endpoint: `http://localhost:${port}`,
    look: "minimal",
    lookChosen: true,
    animations: false,
    backdrop: "painted",
  };
  await page.addInitScript(
    (s) => localStorage.setItem("chaoz.settings", s),
    JSON.stringify(settings),
  );
  await page.goto(url);
  await page.waitForFunction(
    () => globalThis.__session?.status.kind === "open",
    null,
    { timeout: 15000 },
  );
  return page;
}
const lobby = (page) =>
  page.evaluate(() => {
    const { model, status } = globalThis.__session;
    const l = model.lobby;
    return {
      status: status.kind,
      you: l?.you,
      left: model.leftReason,
      match: !!l?.game.match,
      players: l?.players.map(
        (p) => `${p.name}${p.online ? "" : " (offline)"}`,
      ),
    };
  });
const until = async (page, what, test, timeout) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (test(await lobby(page))) return Date.now() - start;
    await page.waitForTimeout(250);
  }
  fail(
    `${what} (waited ${timeout / 1000} s): ${JSON.stringify(await lobby(page))}`,
  );
  return null;
};
const say = (what, ms) =>
  console.log(
    what,
    ms === null ? "never" : `after ${(ms / 1000).toFixed(1)} s`,
  );

const host = await player(SERVER);
await host.evaluate(() => globalThis.__session.host());
await until(host, "no lobby", (l) => l.you !== undefined, 5000);
await host.evaluate(() => globalThis.__session.addBot("Level2"));
const code = await host.evaluate(() => globalThis.__session.model.lobby.code);
const guest = await player(PROXY);
await guest.evaluate((c) => globalThis.__session.join(c), code);
await until(guest, "guest not in", (l) => l.you !== undefined, 5000);
await host.evaluate(() => globalThis.__session.send("StartMatch"));
await until(guest, "no match", (l) => l.match, 5000);
const seat = (await lobby(guest)).you;

// a short outage: noticed, and the same seat again
cut();
say(
  "the guest notices the silence",
  await until(
    guest,
    "the guest did not notice",
    (l) => l.status !== "open",
    14000,
  ),
);
mend();
say(
  "back in the same seat",
  await until(
    guest,
    "the guest did not come back",
    (l) => l.status === "open" && l.you === seat && l.match,
    9000,
  ),
);

// a long one: the seat is given up, and the guest gets to know as soon as the line is back
cut();
say(
  "the host sees them go",
  await until(
    host,
    "the host still has them",
    (l) => l.players.length === 2,
    40000,
  ),
);
mend();
say(
  "the guest is told",
  await until(
    guest,
    "the guest still thinks they play",
    (l) => l.you === undefined && l.left === "Disconnected",
    12000,
  ),
);

console.log(problems.length ? "FAIL" : "PASS", "a dead line");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
proxy.close();
process.exit(0);
