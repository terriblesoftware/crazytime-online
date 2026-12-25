// Exporting the rules to a file and importing them again, in both looks: they come back exactly, in one
// go and in place of the ones there; a file that is no good changes nothing; everyone can export,
// only the host import.
// usage: node rulefiles.mjs [out-dir]
import { writeFileSync, readFileSync } from "node:fs";
import { launch, outDir, send } from "./lib.mjs";

const out = outDir(process.argv[2] ?? "rulefiles");
const URL_WEB = "http://localhost:5173/";
const { browser, page, problems } = await launch({ width: 1600, height: 1000 });
const fail = (m) => problems.push(m);
const settings = (look) => ({ look, lookChosen: true, animations: false });
const LOOKS = {
  classic: {
    tab: "SETUP",
    save: "EXPORT",
    load: "IMPORT",
    reset: ["RESET RULES", "REMOVE"],
  },
  minimal: {
    tab: "Setup",
    save: "Export rules",
    load: "Import rules",
    reset: ["Remove all added rules", "Remove"],
  },
};
const rulesOf = (p) =>
  p.evaluate(() =>
    globalThis.__session.model.lobby.game.rules.map(
      (r) => `${r.criteria.english} > ${r.rule.english}`,
    ),
  );
const button = (p, name) => p.getByRole("button", { name, exact: true });

const quietly = (settings) => {
  const old = JSON.parse(localStorage.getItem("chaoz.settings") ?? "{}");
  localStorage.setItem("chaoz.settings", JSON.stringify({ ...old, ...settings }));
};
await page.addInitScript(quietly, settings("classic"));
await page.goto(URL_WEB);
await page.waitForTimeout(800);
await page.getByRole("button", { name: "HOST GAME" }).click();
await page.waitForFunction(() => globalThis.__session.model.lobby !== null);

for (const [look, names] of Object.entries(LOOKS)) {
  await page.evaluate((l) => globalThis.__session.saveSettings({ look: l }), look);
  await page.evaluate(() => globalThis.__panel.pick("settings"));
  await page.waitForTimeout(300);
  if (await button(page, names.save).isEnabled())
    fail(`${look}: nothing to export, but the key works`);
  for (let i = 0; i < 3; i++) await send(page, "AddNewRule");
  await page.waitForTimeout(400);
  await page.keyboard.press("Escape");
  const before = await rulesOf(page);
  await page.screenshot({ path: `${out}/${look}.png` });

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button(page, names.save).click(),
  ]);
  const file = `${out}/${look}.json`;
  await download.saveAs(file);
  if (!/^chaoz-rules-\d{4}-\d\d-\d\d\.json$/.test(download.suggestedFilename()))
    fail(`${look}: named ${download.suggestedFilename()}`);
  if (JSON.parse(readFileSync(file, "utf8")).rules.length !== 3)
    fail(`${look}: not the three added rules in the file`);

  await button(page, names.reset[0]).click();
  await button(page, names.reset[1]).click();
  await page.waitForTimeout(300);
  if ((await rulesOf(page)).length !== 2) fail(`${look}: not reset`);
  // (some other rule is there by now: it gives way)
  await send(page, "AddNewRule");

  const load = async (path) => {
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      button(page, names.load).click(),
    ]);
    await chooser.setFiles(path);
    await page.waitForTimeout(400);
  };
  await load(file);
  if (JSON.stringify(await rulesOf(page)) !== JSON.stringify(before))
    fail(`${look}: came back as ${JSON.stringify(await rulesOf(page))}`);

  const odd = { criteria: "When it rains", effect: "next player is skipped in turn" };
  const bad = {
    text: "hello",
    unknown: JSON.stringify({ game: "Chaoz Time", rules: [odd] }),
  };
  for (const [name, text] of Object.entries(bad)) {
    writeFileSync(`${out}/${name}.json`, text);
    const said = await page.locator(".toast").count();
    await load(`${out}/${name}.json`);
    if ((await page.locator(".toast").count()) <= said)
      fail(`${look}: nothing said about the ${name} file`);
  }
  if (JSON.stringify(await rulesOf(page)) !== JSON.stringify(before))
    fail(`${look}: a bad file changed the rules`);

  // a guest
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const guest = await context.newPage();
  // (with the host's settings: the same look and server)
  const own = await page.evaluate(() => localStorage.getItem("chaoz.settings"));
  await guest.addInitScript(quietly, { ...JSON.parse(own), name: null });
  await guest.goto(page.url());
  await guest.waitForFunction(() => globalThis.__session?.model.lobby);
  await guest.evaluate(() => globalThis.__panel.pick("settings"));
  await guest.waitForTimeout(300);
  if (!(await button(guest, names.save).isEnabled())) fail(`${look}: a guest cannot export`);
  if (await button(guest, names.load).count()) fail(`${look}: a guest can import`);
  await context.close();
  await send(page, "ResetRules");
  await page.waitForTimeout(3600);
}

console.log(problems.length ? "FAIL" : "PASS", "rules files");
console.log("problems:", problems.length ? problems.join("\n") : "none");
await browser.close();
