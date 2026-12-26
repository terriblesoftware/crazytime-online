// Plays the whole tutorial (D116) as a new player would, in both looks and on a phone: the first
// visit's question, every step by doing what the box says, trying what it does not ask for on the
// way, and the real lobby it ends in. Every button is pressed twice in a row after the match, and no
// sound can be made during it: neither may matter. The dark and the light must not flash. Also skipping,
// a reload in the middle, an invite link, and no server. Leaves a screenshot of every step.
// usage: node tutorial.mjs <out-dir> [classic] [minimal] [phone] [ways]; classic:match plays only up to the
// end of the match, classic:rules only what comes after it (the same for the others)
import { launch, outDir } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "tutorial");
const only = process.argv.slice(3);
// STILL=1: with animations off
const STILL = Boolean(process.env.STILL);
const URL = process.env.URL ?? "http://localhost:5173/";
const failed = [];
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed.push(what);
};

const WAYS = {
  classic: { width: 1600, height: 1000 },
  minimal: { width: 1440, height: 900 },
  phone: {
    width: 390,
    height: 760,
    isMobile: true,
    hasTouch: true,
    screen: { width: 390, height: 844 },
  },
};
const context = async (browser, name) => {
  const { width, height, ...rest } = WAYS[name];
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: name === "classic" ? 1 : 2,
    ...rest,
  });
  // ENDPOINT: another game server than the client's own default. The painted background: drawing the
  // 3D one takes a headless browser so long that the tutorial would not end
  // SETTINGS: more of them as JSON, such as {"bigText":true}
  const settings = {
    backdrop: "painted",
    animations: !STILL,
    ...JSON.parse(process.env.SETTINGS ?? "{}"),
  };
  if (process.env.ENDPOINT) settings.endpoint = process.env.ENDPOINT;
  await ctx.addInitScript((given) => {
    if (!localStorage.getItem("chaoz.settings"))
      localStorage.setItem("chaoz.settings", JSON.stringify(given));
  }, settings);
  return ctx;
};
const mark = (page, name) =>
  page.locator(`[data-tutorial="${name}"]:visible`).first();
const box = (page) => page.locator("[data-tutorial-box]");
/** waits until the box says something with these words */
const says = (page, words) =>
  page.waitForFunction(
    (w) =>
      document
        .querySelector("[data-tutorial-box]:not([style*=hidden])")
        ?.textContent?.includes(w),
    words,
    {
      timeout: 15000,
    },
  );

async function first(browser, name, query = "?first-visit", part = null) {
  const ctx = await context(browser, name);
  if (part)
    await ctx.addInitScript(
      ([look, from]) => {
        if (localStorage.getItem("chaoz.tutorial")) return;
        const settings = JSON.parse(localStorage.getItem("chaoz.settings"));
        localStorage.setItem(
          "chaoz.settings",
          JSON.stringify({ ...settings, look, lookChosen: true }),
        );
        localStorage.setItem("chaoz.tutorial", JSON.stringify({ part: from }));
      },
      [name === "classic" ? "classic" : "minimal", part],
    );
  const page = await ctx.newPage();
  // (it does all it does, only three times as fast)
  await page.addInitScript(() =>
    document.addEventListener("DOMContentLoaded", () => {
      const wait = setInterval(() => {
        if (!globalThis.__tutorial) return;
        globalThis.__tutorial.pace(3);
        clearInterval(wait);
      }, 20);
    }),
  );
  page.on("pageerror", (e) => check(false, `${name}: page error ${e.message}`));
  // what is dark and lit, whenever it changes
  await page.addInitScript(() => {
    const seen = (globalThis.__seen = []);
    const look = () => {
      const svg = document.querySelector(".stage > svg.dark");
      const step = globalThis.__tutorial?.step ?? null;
      const dark = svg?.classList.contains("on") ?? false;
      const lit = document.querySelectorAll("#tutorial-holes rect").length > 0;
      const last = seen.at(-1);
      if (last?.step !== step || last.dark !== dark || last.lit !== lit)
        seen.push({ at: performance.now(), step, dark, lit });
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.goto(URL + query);
  return { ctx, page };
}

/** within a step it never gets bright, or loses its light, for a moment only */
async function steady(page, name) {
  const seen = await page.evaluate(() => globalThis.__seen);
  const flashes = [];
  for (const what of ["dark", "lit"])
    for (let i = 1; i < seen.length - 1; i++) {
      const [before, now] = [seen[i - 1], seen[i]];
      if (!before[what] || now[what] || before.step !== now.step) continue;
      const back = seen
        .slice(i + 1)
        .find((s) => s[what] || s.step !== now.step);
      if (back?.[what] && back.step === now.step && back.at - now.at < 100)
        flashes.push(`${what} in ${now.step}`);
    }
  check(flashes.length === 0, `${name}: nothing flashes ${flashes.join(", ")}`);
}

/** all of it, or only until the match is over ("match"), or only what comes after that ("rules") */
async function play(browser, name, part = null) {
  const rules = part === "rules";
  const { ctx, page } = await first(
    browser,
    name,
    "?first-visit",
    rules ? "rules" : null,
  );
  const touch = name === "phone";
  let n = rules ? 50 : 0;
  const shot = async (what) => {
    // (when the robot has said it, and points)
    await page.waitForTimeout(250);
    await page
      .waitForSelector('[data-tutorial-busy="false"]', {
        state: "attached",
        timeout: 7000,
      })
      .catch(() => {});
    await page.screenshot({
      path: `${out}/${name}-${String(++n).padStart(2, "0")}-${what}.png`,
    });
  };
  const sent = [];
  page.on("websocket", (ws) =>
    ws.on("framesent", (frame) => sent.push(String(frame.payload))),
  );
  const go = async (words, what, act) => {
    await says(page, words);
    await shot(what);
    // on the screen, whole, and in front of nothing that is to be used
    // whatever does not work now does not go down either: it is dead, and all that works is not
    const wrong = await page.evaluate(() =>
      [...document.querySelectorAll("button:not([data-reads])")]
        .filter(
          (e) =>
            globalThis.__tutorial.works(e) === e.classList.contains("barred"),
        )
        .map((e) => e.dataset.tutorial ?? e.className),
    );
    check(
      wrong.length === 0,
      `${name}: ${what}: only what works can be pressed`,
      wrong.join(", "),
    );
    const { inside, over } = await page.evaluate(() => {
      const r = document
        .querySelector("[data-tutorial-box]")
        .getBoundingClientRect();
      const inside =
        r.left >= 0 &&
        r.top >= 0 &&
        r.right <= innerWidth + 1 &&
        r.bottom <= innerHeight + 1;
      const under = [...document.querySelectorAll("[data-tutorial]")].filter(
        (e) => {
          const b = e.getBoundingClientRect();
          return (
            e.matches("button") &&
            e.checkVisibility({ visibilityProperty: true }) &&
            globalThis.__tutorial.works(e) &&
            Math.min(r.right, b.right) > Math.max(r.left, b.left) &&
            Math.min(r.bottom, b.bottom) > Math.max(r.top, b.top)
          );
        },
      );
      return { inside, over: under.map((e) => e.dataset.tutorial).join() };
    });
    check(
      inside && !over,
      `${name}: ${what}: the words are on the screen, in front of nothing ${over}`,
    );
    await act();
  };
  /** within a step the words stay where they are: only the robot moves */
  let place = null;
  const stays = async (what) => {
    const now = JSON.stringify(await box(page).boundingBox());
    if (what) check(now === place, `${name}: the words stay: ${what}`);
    place = now;
  };
  const next = () => box(page).getByRole("button").last().click();
  // (someone who clicks twice in a row does not undo the first)
  let twice = rules;
  const press = async (what) => {
    const { x, y, width, height } = await mark(page, what).boundingBox();
    if (touch) await mark(page, what).tap();
    else await mark(page, what).click();
    if (!twice) return;
    const at = [x + width / 2, y + height / 2];
    if (touch) await page.touchscreen.tap(...at);
    else await page.mouse.click(...at);
  };
  /** a new rule is shown until the tutorial's own button puts it away: nothing else does */
  const reveal = async (how) => {
    await mark(page, "reveal").waitFor();
    await box(page).getByRole("button").last().waitFor();
    const { x, y } = await mark(page, "reveal").boundingBox();
    if (touch) await page.touchscreen.tap(x + 8, y + 8);
    else {
      await page.mouse.dblclick(x + 8, y + 8);
      await page.keyboard.press("x");
      await page.keyboard.press("Escape");
    }
    await page.waitForTimeout(700);
    check(
      (await mark(page, "reveal").count()) === 1,
      `${name}: a click beside the new rule leaves it`,
    );
    if (how === "key" && !touch) await page.keyboard.press("Enter");
    else await next();
    await mark(page, "reveal").waitFor({ state: "detached" });
  };
  const model = (f) => page.evaluate(f);
  const say = async (digits) => {
    if (touch) {
      for (const d of digits) await press(`digit-${d}`);
      await shot(`typed-${digits}`);
      await press("say-lay");
    } else {
      await page.keyboard.type(digits);
      await page.keyboard.press("Enter");
    }
  };

  if (rules) await page.getByRole("button", { name: "Continue" }).click();
  else {
    // a sound that cannot be made stops nothing
    await page.evaluate(() => {
      const fails = () => {
        throw new Error("no sound");
      };
      for (const make of [
        "createOscillator",
        "createBufferSource",
        "createGain",
      ])
        BaseAudioContext.prototype[make] = fails;
    });
    await page.getByText("Have you played before?").waitFor();
    await shot("question");
    await page.getByRole("button", { name: "No", exact: true }).click();
    if (!touch) {
      await says(page, "Classic is much prettier");
      await shot("theme");
      await page.locator(`button.${name}`).click();
    } else {
      await says(page, "cooler theme");
      await shot("phone");
      await box(page).getByRole("button", { name: "Next" }).click();
    }

    await go("Host a game", "host", async () => {
      await press("host");
      if (name !== "classic" || STILL) return; // (no arrival)
      // the tutorial waits for the arrival; its robot leaves before you do
      await page.waitForSelector(".arrival");
      const robot = page.locator("[data-tutorial-busy]");
      check((await robot.count()) === 1, "classic: the robot is still there");
      check(
        (await box(page).count()) === 0,
        "classic: no box over the arrival",
      );
      // (the doors open, or the saucer takes you)
      await page.waitForSelector(".arrival.opening", { timeout: 30000 });
      check((await robot.count()) === 0, "classic: it went up before you");
      // from the moment the doors are open nothing but the step works, also while their haze fades
      await page.waitForSelector(".arrival.clear", { timeout: 20000 });
      await page
        .locator('[data-tutorial="tab-settings"]')
        .click({ force: true });
      check(
        (await page.locator(".arrival").count()) === 1,
        "classic: tried under the haze",
      );
      await says(page, "Add two bots");
      check(
        await mark(page, "add-bot").isVisible(),
        "classic: the lobby tab stays open after the arrival",
      );
    });
    await go("Add two bots", "bots", async () => {
      if (touch) {
        await press("menu");
        await shot("bots-menu");
      }
      // nothing else works: leaving, another tab
      await page.mouse.click(5, 5);
      await press("add-bot");
      // one is not enough: nothing changes until both are there (and two quick clicks are two bots)
      if (name === "classic") {
        await page.waitForTimeout(300);
        await says(page, "Add two bots");
      }
      await press("add-bot");
    });
    await go("start the match", "match", async () => {
      if (touch) {
        await press("menu-close");
        await shot("match-closed");
      }
      await press("start");
    });
    await go("pile of cards", "goal", next);
    await go("count up the hours", "say", async () => {
      if (!touch) {
        // hitting, reporting and a wrong time do nothing
        for (const key of ["s", "e", "w"]) await page.keyboard.press(key);
        await page.keyboard.type("4");
        await page.keyboard.press("Enter");
      } else {
        await press("digit-4");
        await shot("wrong-digit");
        await press("say-lay");
      }
      await page.waitForTimeout(300);
      await says(page, "count up the hours");
      await say("1");
    });
    await go("hits the stop card", "hit", () =>
      touch
        ? press("hit-Single")
        : name === "classic"
          ? page.keyboard.press("s")
          : press("hit-Single"),
    );
    await go("hit last", "loser", next);
    await go("time machine", "machine", next);
    await go("Before 01:00", "back", () => say("12"));
    await go("report the mistake", "report", async () => {
      if (name === "minimal") {
        const round = await page.evaluate(() =>
          [...document.querySelectorAll("#tutorial-holes rect")].some(
            (e) =>
              Number(e.getAttribute("rx")) * 2 >= e.width.baseVal.value - 1,
          ),
        );
        check(round, "minimal: the light around the round button is round");
      }
      await (touch ? press("error") : page.keyboard.press("e"));
    });
    await go("nobody made", "reported", next);
    await go("last card", "last", () => say("2"));
    await go("no cards left", "win", () =>
      touch ? press("win") : page.keyboard.press("w"),
    );
  }
  if (part === "match") {
    // (it goes on to what comes after)
    await says(page, "new rule is added");
    await mark(page, "reveal").waitFor();
    await steady(page, name);
    await ctx.close();
    return;
  }
  twice = true;
  await go("new rule is added", "new-rule", async () => {
    await mark(page, "reveal").waitFor();
    await page.waitForTimeout(1500);
    await shot("absurd");
    // the made-up rule comes as any other does: a new rule, when and then
    if (name !== "classic")
      for (const word of ["New rule", "When", "Then"])
        check(
          await page
            .locator(".reveal")
            .getByText(word, { exact: true })
            .isVisible(),
          `${name}: the absurd rule is shown with "${word}"`,
        );
    await reveal("button");
  });
  await go(
    name === "classic" ? "in the reader" : "Open the new rule",
    "read",
    async () => {
      if (touch) {
        await press("rules");
        await shot("rules");
      }
      await press("rule-2");
    },
  );
  await go("pretty difficult", "shred", async () => {
    await page.waitForTimeout(900);
    await shot("absurd-then");
    if (name === "classic") {
      await stays();
      await press("shredder");
      await mark(page, "shred-yes").waitFor();
      await shot("shred-sure");
      await stays("the shredder asks");
      check(
        (await page.locator("#tutorial-holes rect").count()) === 2,
        "classic: only the yes is bright then",
      );
    }
    await press("shred-yes");
  });
  await go("random rule", "random", () => press("add-rule"));
  await go("The green card", "random-seen", async () => {
    await reveal("key");
  });
  await go("your own rules", "keyhole", () => press("own-rule"));
  await go("Pick a green", "own", async () => {
    await page.waitForTimeout(1500);
    await shot("cards");
    await stays();
    await model(() => {
      // (picking is the hatch's own test, e2e/hatch.mjs and minmaker.mjs)
      const { ruleCards } = globalThis.__session.model.lobby.game;
      globalThis.__hatch.pick("criteria", ruleCards.criteria[3].english);
    });
    await shot("green");
    await stays("a green card is picked");
    if (name !== "classic") {
      // a turned phone, or a window of another shape, keeps the maker open and the card picked
      const size = page.viewportSize();
      await page.setViewportSize(
        touch ? { width: 760, height: 390 } : { width: 800, height: 960 },
      );
      await page.waitForTimeout(500);
      await page.setViewportSize(size);
      await page.waitForTimeout(500);
      check(
        await model(
          () =>
            globalThis.__hatch.open &&
            globalThis.__hatch.picked("criteria") !== null,
        ),
        `${name}: the maker stays open when the screen is turned`,
      );
      await says(page, "Pick a green");
      await shot("turned");
      await stays();
    }
    await model(() => {
      const { ruleCards } = globalThis.__session.model.lobby.game;
      globalThis.__hatch.pick("effect", ruleCards.rules[4].english);
    });
    await shot("picked");
    await stays("both cards are picked");
    await press(name === "classic" ? "add-rule" : "add-own");
  });
  await go("go back now", "own-seen", () => press("cards-close"));
  await go("lobby settings", "settings", async () => {
    await page.waitForTimeout(1300);
    await shot("settings-tab");
    if (touch) {
      await press("menu");
      await shot("settings-menu");
    }
    await press("tab-settings");
  });
  await go("cards per player", "settings-seen", next);
  check(
    !sent.some((m) => !m.includes("Ping")),
    `${name}: nothing was sent to the server: ${sent.slice(0, 3)}`,
  );
  const before = await model(() => {
    const { players, game } = globalThis.__session.model.lobby;
    return JSON.stringify([
      players.map((p) => [p.name, p.bot, p.skin]),
      game.rules.map((r) => [r.criteria, r.rule]),
    ]);
  });
  await go("ready to play", "end", next);
  await page.waitForFunction(
    () => /^\w{6}$/.test(globalThis.__session.model.lobby?.code ?? ""),
    null,
    { timeout: 7000 },
  );
  await shot("real");
  const after = await model(() => {
    const { players, game } = globalThis.__session.model.lobby;
    return JSON.stringify([
      players.map((p) => [p.name, p.bot, p.skin]),
      game.rules.map((r) => [r.criteria, r.rule]),
    ]);
  });
  check(
    before === after,
    `${name}: the real lobby is the same as the tutorial's\n  ${before}\n  ${after}`,
  );
  check((await box(page).count()) === 0, `${name}: the tutorial is gone`);
  await steady(page, name);
  // and it is a real one: a match starts
  await model(() => globalThis.__session.send("StartMatch"));
  await page.waitForFunction(
    () => globalThis.__session.model.lobby.game.match?.round != null,
  );
  check(true, `${name}: a real match runs`);
  await page.goto(URL);
  await page.waitForTimeout(700);
  check(
    (await page.getByText("Have you played before?").count()) === 0,
    `${name}: not asked again`,
  );
  await ctx.close();
}

/** the ways in and out */
async function ways(browser) {
  // skipped while choosing a theme: the choice is still there, without the tutorial's words
  {
    const { ctx, page } = await first(
      browser,
      "minimal",
      "?first-visit&choose-look",
    );
    await page.getByRole("button", { name: "No", exact: true }).click();
    await says(page, "Classic is much prettier");
    await box(page).getByRole("button", { name: "Skip tutorial" }).click();
    await page.waitForTimeout(200);
    check((await box(page).count()) === 0, "theme skipped: no box");
    await page.locator("button.minimal").click();
    await mark(page, "tutorial").waitFor();
    check((await box(page).count()) === 0, "theme skipped: no tutorial after");
    await ctx.close();
  }
  // skipping, and the button that starts it again
  let { ctx, page } = await first(browser, "minimal");
  await page.getByRole("button", { name: "No", exact: true }).click();
  await page.locator("button.minimal").click();
  await says(page, "Host a game");
  await box(page).getByRole("button", { name: "Skip tutorial" }).click();
  await says(page, "again from the home screen");
  await page.screenshot({ path: `${out}/ways-skipped.png` });
  await box(page).getByRole("button", { name: "OK" }).click();
  await page.waitForTimeout(200);
  check((await box(page).count()) === 0, "skipped: gone");
  await mark(page, "tutorial").click();
  await says(page, "Hello again! Host a game");
  check(true, "the Tutorial button starts it again");
  // a reload in the middle goes on from the start of the part
  await mark(page, "host").click();
  await says(page, "Add two bots");
  await mark(page, "add-bot").click();
  await page.reload();
  await page.getByText("Continue the tutorial?").waitFor();
  await page.screenshot({ path: `${out}/ways-resume.png` });
  await page.getByRole("button", { name: "Continue" }).click();
  await says(page, "Add two bots");
  check(
    (await page.evaluate(
      () => globalThis.__session.model.lobby.players.length,
    )) === 1,
    "a reload: from the part's start",
  );
  await ctx.close();

  // an invite link: the friends' lobby waits until after the tutorial, or is joined now
  const friend = await context(browser, "minimal");
  const host = await friend.newPage();
  await host.goto(URL);
  await host.waitForFunction(() => globalThis.__session.status.kind === "open");
  await host.evaluate(() => globalThis.__session.send("HostLobby"));
  await host.waitForFunction(() => globalThis.__session.model.lobby !== null);
  const code = await host.evaluate(() => globalThis.__session.model.lobby.code);
  for (const later of [false, true]) {
    ({ ctx, page } = await first(browser, "minimal", `?first-visit#${code}`));
    await page.getByRole("button", { name: "No", exact: true }).click();
    await page.waitForTimeout(700);
    check(
      (await page.evaluate(() => globalThis.__session.model.lobby)) === null,
      "invited: asked before joining",
    );
    await page.screenshot({ path: `${out}/ways-invited.png` });
    if (!later) await page.getByRole("button", { name: "Join now" }).click();
    else {
      await page.getByRole("button", { name: "Play tutorial first" }).click();
      await page.locator("button.minimal").click();
      await says(page, "Host a game");
      await mark(page, "host").click();
      await says(page, "Add two bots");
      await box(page).getByRole("button", { name: "Skip tutorial" }).click();
      await box(page).getByRole("button", { name: "OK" }).click();
    }
    await page.waitForFunction(
      (c) => globalThis.__session.model.lobby?.code === c,
      code,
      { timeout: 5000 },
    );
    check(
      true,
      later
        ? "invited: joins the friends after the tutorial"
        : "invited: joins right away",
    );
    await ctx.close();
  }
  await friend.close();

  // no server: the tutorial still works, and says so at the end
  ctx = await context(browser, "minimal");
  page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.setItem(
      "chaoz.settings",
      JSON.stringify({
        look: "minimal",
        lookChosen: true,
        endpoint: "http://localhost:9",
      }),
    );
    if (!localStorage.getItem("chaoz.tutorial"))
      localStorage.setItem("chaoz.tutorial", JSON.stringify({ part: "rules" }));
  });
  await page.goto(URL);
  await page.getByRole("button", { name: "Continue" }).click();
  await says(page, "new rule is added");
  check(true, "without a server: the tutorial plays");
  await page.evaluate(() => globalThis.__tutorial.finishNow());
  await page.getByText("can't be reached right now").waitFor({ timeout: 3000 });
  await page.screenshot({ path: `${out}/ways-noserver.png` });
  check(
    (await page.evaluate(() => globalThis.__session.model.lobby)) === null,
    "without a server: back on the start screen",
  );
  await ctx.close();
}

const { browser } = await launch({ width: 800, height: 600 });
const wanted = only.length > 0 ? only : ["classic", "minimal", "phone", "ways"];
await Promise.all(
  wanted.map((what) => {
    const [name, part] = what.split(":");
    const run = name === "ways" ? ways(browser) : play(browser, name, part);
    return run.catch((e) => check(false, `${what}: ${e.message}`));
  }),
);
await browser.close();
console.log(failed.length === 0 ? "PASS" : `FAIL (${failed.length})`);
process.exit(failed.length === 0 ? 0 : 1);
