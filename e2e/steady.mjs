// The UI stays put: pressing something, or the game moving on, must not move or resize what is not
// about it. Notes where everything is, changes one thing, and lists what moved (only the outermost
// element that did). With scrollbars that take up room, as on most desktops.
// SETTINGS: more client settings as JSON, such as {"bigText":true,"largePanels":true}
// usage: node steady.mjs [classic|minimal] [width] [height] [out-dir] [lobby|match] (one half only)
import { launch, outDir, send } from "./lib.mjs";

const look = process.argv[2] ?? "classic";
const width = Number(process.argv[3] ?? 1440);
const height = Number(process.argv[4] ?? 960);
const out = process.argv[5] ? outDir(process.argv[5]) : null;
const part = process.argv[6] ?? "both";
const minimal = look === "minimal";
const { browser, page, problems } = await launch(
  { width, height },
  { scrollbars: true },
);
// (headless browsers may refuse the clipboard; the invite then shows its QR code instead)
await page.addInitScript(() => {
  navigator.clipboard.writeText = () => Promise.resolve();
});
await page.addInitScript(
  ([look, more]) =>
    localStorage.setItem(
      "chaoz.settings",
      JSON.stringify({
        look,
        lookChosen: true,
        backdrop: "painted",
        animations: false,
        ...more,
      }),
    ),
  [look, JSON.parse(process.env.SETTINGS ?? "{}")],
);

await page.addInitScript(() => {
  const seen = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 &&
      r.height > 0 &&
      el.checkVisibility({ visibilityProperty: true })
      ? r
      : null;
  };
  /** where everything is now (not the parts of a drawing, nor what is made to come and go) */
  globalThis.__places = () => {
    const places = new Map();
    for (const el of document.querySelectorAll("#app *"))
      if (
        !el.parentElement?.closest("svg") &&
        !el.closest(
          ".timed, .toasts, .tab, .perf .cap, .switch .cap, .fader .cap, .pbtn > *, .m-btn > *, .stage canvas, .one-of > *",
        )
      ) {
        const r = seen(el);
        if (r) places.set(el, [r.left, r.top, r.width, r.height]);
      }
    return places;
  };
  const said = (el) => {
    const cls = [...el.classList]
      .filter((c) => !c.startsWith("svelte-"))
      .join(".");
    const text = (el.textContent ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 28);
    return `${el.tagName.toLowerCase()}${cls ? "." + cls : ""}${text ? ` "${text}"` : ""}`;
  };
  /** what is still there and moved by itself: an element carried along by its parent is left out */
  globalThis.__moved = (before, except) => {
    const now = globalThis.__places();
    const by = (el) => {
      const [a, b] = [before.get(el), now.get(el)];
      return a && b ? b.map((v, i) => v - a[i]) : null;
    };
    const lines = [];
    for (const el of before.keys()) {
      const d = by(el);
      if (
        !d ||
        d.every((v) => Math.abs(v) < 0.6) ||
        (except && el.closest(except))
      )
        continue;
      const up = el.parentElement ? by(el.parentElement) : null;
      if (
        up &&
        Math.abs(up[0] - d[0]) < 0.6 &&
        Math.abs(up[1] - d[1]) < 0.6 &&
        Math.abs(d[2]) < 0.6 &&
        Math.abs(d[3]) < 0.6
      )
        continue;
      const f = (v) =>
        Math.abs(v) < 0.6 ? "0" : (v > 0 ? "+" : "") + v.toFixed(1);
      lines.push(
        `${said(el)} moved ${f(d[0])},${f(d[1])} size ${f(d[2])},${f(d[3])}`,
      );
    }
    return lines;
  };
});

page.setDefaultTimeout(5000);
let shots = 0;
/** does `change`; nothing but `except` may move */
async function steady(name, change, { except = null, wait = 350 } = {}) {
  const before = await page.evaluateHandle(() => globalThis.__places());
  try {
    await change();
  } catch (error) {
    problems.push(`${name}: could not do it (${String(error).split("\n")[0]})`);
    if (out)
      await page.screenshot({
        path: `${out}/${look}-${width}-${++shots}-stuck.png`,
      });
    return;
  }
  await page.waitForTimeout(wait);
  const lines = await page.evaluate(
    ([before, except]) => globalThis.__moved(before, except),
    [before, except],
  );
  if (lines.length > 0) {
    problems.push(
      `${name}:\n    ${lines.slice(0, 7).join("\n    ")}${lines.length > 7 ? `\n    (and ${lines.length - 7} more)` : ""}`,
    );
    if (out)
      await page.screenshot({
        path: `${out}/${look}-${width}-${++shots}-${name.replace(/\W+/g, "-")}.png`,
      });
  }
}
const button = (name, scope = page) =>
  scope.getByRole("button", { name, exact: typeof name === "string" }).first();
const click = (name, scope) => () =>
  button(name, scope).click({ timeout: 3000 });
const css = (selector) => () =>
  page.locator(selector).first().click({ timeout: 3000 });
const session = (change) => () => page.evaluate(change);
const settings = (part) => async () => {
  const now = await page.evaluate(
    () => globalThis.__session.model.lobby.settings,
  );
  await send(page, { SetSettings: { ...now, ...part } });
};

// ------------------------------------------------------------------------- the start screen
await page.goto(process.env.URL ?? "http://localhost:5173/");
await page.waitForTimeout(1200);
async function startScreen() {
  await steady(
    "start: connection lost",
    session(
      () =>
        void (globalThis.__session.status = {
          kind: "reconnecting",
          attempt: 1,
        }),
    ),
  );
  await steady(
    "start: connected again",
    session(() => void (globalThis.__session.status = { kind: "open" })),
  );
  if (minimal) {
    await steady("start: typing a code", () =>
      page.locator("#m-code").fill("AB"),
    );
    await steady("start: a short code", click(/^join$/i));
  } else {
    await steady("start: a short code", click("JOIN"));
    for (const i of [1, 2])
      await steady(`start: background ${i}`, async () => {
        const r = await page.locator(".perf .slot").boundingBox();
        await page.mouse.click(
          r.x + ((i + 0.5) / 3) * r.width,
          r.y + r.height / 2,
        );
      });
    await steady("start: animations on", css(".perf .rocker"), {
      except: ".logo, .column > :first-child",
    });
    await steady("start: animations off", css(".perf .rocker"), {
      except: ".logo, .column > :first-child",
    });
    await steady("start: changing the server", css(".server .link"));
    await steady("start: a bad server", async () => {
      await page.locator(".server input").fill("not a server");
      await page.locator(".server button").click();
    });
    await page
      .locator(".server input")
      .fill(await page.evaluate(() => globalThis.__session.settings.endpoint));
    await steady("start: a good server", css(".server button"));
    await page.waitForTimeout(500);
  }
}
if (part !== "match") await startScreen();
// (setting up the table takes a while on a busy machine)
await button(/host game/i).click({ timeout: 20000 });
await page.waitForFunction(() => globalThis.__session.model.lobby !== null);
// (fonts and pictures come in for a moment at first)
await page.evaluate(() => document.fonts.ready);
for (let i = 0, still = 0; i < 20 && still < 3; i++) {
  const before = await page.evaluateHandle(() => globalThis.__places());
  await page.waitForTimeout(400);
  still = (await page.evaluate(
    (before) => globalThis.__moved(before, null).length,
    before,
  ))
    ? 0
    : still + 1;
}

// ------------------------------------------------------------------------- the lobby
const upright = height > width;
const drawer = minimal && !(await page.locator(".side").count());
const open = async () => {
  if (drawer && !(await page.locator(".sheet").count()))
    await page.locator(".menu-btn").click();
};
const shut = async () => {
  if (drawer && (await page.locator(".sheet").count()))
    await page.locator(".sheet .close").click();
};
const TABS = ["match", "log", "lobby", "settings", "client"];
const pick = (tab) => () =>
  page.evaluate((tab) => globalThis.__panel.pick(tab), tab);
const tabs = async (when) => {
  await open();
  await page.waitForTimeout(300);
  for (const tab of [...TABS, "lobby"])
    await steady(`${when}: tab ${tab}`, pick(tab), {
      except: minimal ? ".panels > .body" : ".side > .body",
    });
};
const leave = async (when) => {
  await open();
  for (const tab of ["match", "lobby", "client"]) {
    await pick(tab)();
    await page.waitForTimeout(150);
    await page.locator(".leave").scrollIntoViewIfNeeded();
    await steady(
      `${when}: asked to leave (${tab})`,
      session(() => void (globalThis.__panel.leaving = true)),
    );
    await steady(
      `${when}: staying (${tab})`,
      session(() => void (globalThis.__panel.leaving = false)),
    );
  }
};
const count = minimal ? ".panels .body" : ".side > .body";
async function lobbyHalf() {
  await tabs("lobby");
  await leave("lobby");
  await pick("lobby")();
  await page.waitForTimeout(200);
  const invite = page
    .locator(minimal ? ".panels .invite" : ".side .invite")
    .first();
  await steady("lobby: link copied", click(/copy/i, invite), { wait: 200 });
  await steady("lobby: copied goes away", () => page.waitForTimeout(1700));
  // (in the minimal look it unfolds in the panel, over the notes below it)
  const unfolds = minimal ? { except: ".invite, .m-note, .leave, .panels p" } : {};
  await steady("lobby: the QR code", click("QR", invite), unfolds);
  await steady(
    "lobby: the QR code away",
    click(minimal ? "QR" : "CLOSE", invite),
    unfolds,
  );
  if (minimal) {
    await steady("lobby: picking yourself", css(".panels .player .line"), {
      except: ".panels .body",
    });
    await steady("lobby: letting go", css(".panels .player .line"), {
      except: ".panels .body",
    });
  } else {
    await steady("lobby: picking yourself", css(".roster [role=option]"));
    await steady("lobby: another skin", css(".swatches .swatch:nth-child(3)"));
    const box = page.locator(".square .invite");
    await steady("table: link copied", click(/copy/i, box), { wait: 200 });
    await steady("table: copied goes away", () => page.waitForTimeout(1700));
    await steady("table: the QR code", click("QR", box));
    await steady("table: the QR code away", click("CLOSE", box));
  }
  await page.locator(".leave").scrollIntoViewIfNeeded();
  await steady(
    "lobby: watching",
    click(minimal ? /spectate/i : "SPECTATE", page.locator(".leave")),
    minimal ? { except: ".table-area, .watching, .under" } : {},
  );
  await leave("watching");
  await pick("lobby")();
  await page.waitForTimeout(150);
  await steady(
    "lobby: playing again",
    session(() => globalThis.__session.send({ SetSpectating: false })),
    minimal ? { except: ".table-area, .watching, .under" } : {},
  );
  await shut();
  // waiting for more players, then ready, counting down, paused
  for (const n of [1, 2, 3, 4, 5, 6])
    await steady(
      `table: bot ${n} joins`,
      session(() => globalThis.__session.addBot("Level2")),
      // (the seats move together round the table for whoever sits down)
      { except: minimal ? `${count}, .table-area` : ".players li" },
    );
  // (a setting that adds the host's pause key)
  const pauseKey = {
    except: ".wait, .box .row, .status, .status + *, .between, .footer",
  };
  await steady(
    "table: starts by itself",
    settings({ auto_start_match: 60000 }),
    pauseKey,
  );
  await steady("table: counting down", () => page.waitForTimeout(1500));
  await steady(
    "table: paused",
    session(() => globalThis.__session.send({ SetAutoStartPaused: true })),
  );
  await steady(
    "table: going on",
    session(() => globalThis.__session.send({ SetAutoStartPaused: false })),
  );
  await steady(
    "table: only by hand",
    settings({ auto_start_match: null }),
    pauseKey,
  );
  await open();
  await pick("lobby")();
  await page.waitForTimeout(200);
  if (!minimal) {
    await page
      .locator(".roster [role=option]:nth-child(2)")
      .scrollIntoViewIfNeeded();
    await steady(
      "lobby: picking a bot",
      css(".roster [role=option]:nth-child(2)"),
    );
    await steady("lobby: a better bot", () =>
      page.evaluate(() =>
        globalThis.__session.send({
          SetBotSkill: [
            globalThis.__session.model.lobby.players[1].id,
            { accuracy: "Infinite", speed: "Infinite" },
          ],
        }),
      ),
    );
  }
  await steady(
    "lobby: a short name",
    session(() => globalThis.__session.rename("Al")),
    { except: ".name, .players li, .player" },
  );
  // so many that the list scrolls: the scrollbar must not squeeze it
  for (let i = 0; i < 6; i++)
    await page.evaluate(() => globalThis.__session.addBot("Level1"));
  await page.waitForTimeout(300);
  await steady(
    "lobby: more players than fit",
    async () => {
      for (let i = 0; i < 4; i++)
        await page.evaluate(() => globalThis.__session.addBot("Level1"));
    },
    {
      except: minimal
        ? ".table-area, .m-box, .m-note, .invite, .leave"
        : ".players li",
    },
  );

  // ------------------------------------------------------------------------- the settings
  await pick("settings")();
  await page.waitForTimeout(200);
  await steady(
    "setup: added rules can be removed",
    async () => {
      await page.evaluate(
        () => (globalThis.__session.settings.animations = false),
      );
      await send(page, "AddNewRule");
      await page.waitForTimeout(300);
      await page
        .locator(".reveal")
        .click({ timeout: 1500 })
        .catch(() => {});
    },
    { except: ".wall .rack, .rules-col, .top", wait: 700 },
  );
  await page
    .locator(".reveal")
    .click({ timeout: 300 })
    .catch(() => {});
  await steady(
    "setup: asked to remove the rules",
    session(() => void (globalThis.__panel.resetting = true)),
  );
  await steady(
    "setup: keeping them",
    session(() => void (globalThis.__panel.resetting = false)),
  );
  if (minimal) {
    await steady(
      "setup: a setting up",
      css(".panels .step.plus:not(:disabled)"),
    );
    await steady("setup: undone", click("Undo", page.locator(".panels")));
  } else {
    await steady("setup: a cap on the cards", () =>
      page.locator(".settings .unit select").selectOption({ index: 0 }),
    );
    await steady("setup: no cap", () =>
      page.locator(".settings .unit select").selectOption({ index: 1 }),
    );
  }
  await shut();
  // ------------------------------------------------------------------------- the rules
  if (!minimal) {
    await steady("rules: one in the reader", css(".rack .card"));
    await steady("rules: another", css(".rack .card"));
    await steady("rules: asked to shred it", css(".shredder"));
    await steady(
      "rules: not shredding",
      session(() => document.querySelector(".shredder .key.no")?.click()),
    );
  }
}
async function matchHalf() {
  for (let i = 0; i < 7; i++) {
    await send(page, "AddNewRule");
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(400);
  // each new rule comes up by itself, the next one a moment later: until none has for a while
  for (let i = 0, gone = 0; i < 60 && gone < 4; i++) {
    const up = (await page.locator(".reveal").count()) > 0;
    gone = up ? 0 : gone + 1;
    if (up)
      await page
        .locator(".reveal")
        .click({ timeout: 500 })
        .catch(() => {});
    await page.waitForTimeout(250);
  }

  // ------------------------------------------------------------------------- a match
  await settings({ action_timeout_rate: 600000, auto_start_round: null })();
  await page.waitForTimeout(200);
  const overTable = ".square .stage, .table-area";
  await steady("match: begins", () => send(page, "StartMatch"), {
    except: `${overTable}, ${count}`,
    wait: 2500,
  });
  if (!minimal || !drawer) await tabs("match");
  await leave("match");
  await shut();
  await page.waitForTimeout(3000);
  const key = (k) => () => page.keyboard.press(k);
  await steady("match: the clock on", key("1"));
  await steady("match: a time typed", async () => {
    await page.keyboard.press("2");
    await page.keyboard.press("3");
    await page.keyboard.press("0");
  });
  await steady(
    "match: the name of this rule",
    session(() => globalThis.__play.apply({ type: "phrase" })),
  );
  await steady(
    "match: the clock off",
    session(() => globalThis.__play.apply({ type: "off" })),
  );
  await steady(
    "match: asked to watch",
    session(
      () =>
        void globalThis.__session &&
        document.querySelector(".leave .watch")?.click(),
    ),
  );
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  await steady(
    "match: a round ends",
    () => send(page, { PerformAction: "ReportError" }),
    { except: `${overTable}, ${count}`, wait: 1800 },
  );
  if (await page.locator(".verdict > button").count()) {
    await steady("verdict: details away", css(".verdict > button"));
    await steady("verdict: details back", css(".verdict > button"));
  }
  await steady(
    "match: the next round by itself",
    settings({ auto_start_round: 60000 }),
    { except: ".wait, .box .row, .status, .status + *, .between, .footer" },
  );
  await steady(
    "match: paused",
    session(() => globalThis.__session.send({ SetAutoStartPaused: true })),
  );
  await steady(
    "match: going on",
    session(() => globalThis.__session.send({ SetAutoStartPaused: false })),
  );
  await steady("match: the next round", () => send(page, "StartRound"), {
    except: `${overTable}, ${count}`,
    wait: 2500,
  });
}
if (part === "match") {
  for (let i = 0; i < 3; i++)
    await page.evaluate(() => globalThis.__session.addBot("Level2"));
  await page.waitForTimeout(300);
} else await lobbyHalf();
if (part !== "lobby") await matchHalf();
if (out) await page.screenshot({ path: `${out}/${look}-${width}-end.png` });

const real = problems.filter((p) => !/404|WebSocket/.test(p));
console.log(
  real.length ? "FAIL" : "PASS",
  `the ${look} UI stays put at ${width}x${height}${upright ? " (upright)" : ""}`,
);
console.log("problems:", real.length ? "\n  " + real.join("\n  ") : "none");
await browser.close();
