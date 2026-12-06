// the server source, as text (Vite ?raw), so the test follows every rule the server can send
// eslint-disable-next-line no-restricted-imports -- the server crate, not a web layer
import rulesSource from "../../../server/src/rules.rs?raw";
import { ruleWording } from "$ui/ruleWording";
import { t } from "$i18n/en";

/** every rule text the server can send, read from its source */
const serverTexts = [...rulesSource.matchAll(/Description::new\(\s*"([^"]+)"/g)].map((m) => m[1] ?? "");

describe("rule card wording", () => {
  it("finds the server's rule texts", () => {
    expect(serverTexts.length).toBeGreaterThan(30);
  });

  it("words every server rule like the printed cards (no raw fallbacks)", () => {
    const missing = serverTexts.filter((text) => {
      const w = ruleWording(text);
      return !w.clock && !w.digits && !(text in t.ruleCards.texts);
    });
    expect(missing).toEqual([]);
  });

  it("reads clock types and times off the description", () => {
    expect(ruleWording("When the revealed card is of type Watch")).toMatchObject({
      clock: "Watch",
      digits: null,
    });
    expect(ruleWording("When the revealed cards shows 05:00")).toMatchObject({ clock: null, digits: "0500" });
    expect(ruleWording("from now on the player direction is reversed").words).toEqual([
      { text: "The ", hot: false },
      { text: "turn order", hot: true },
      { text: " is ", hot: false },
      { text: "reversed", hot: true },
      { text: ".", hot: false },
    ]);
  });
});
