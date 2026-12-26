import { session, type ClientSettings } from "$app/session.svelte";

/**
 * What makes the classic look easier to read (D123): four switches in the client tab, off unless
 * asked for. Most of each is style (the classes session puts on the page); here is what the code asks
 * for itself. The minimal look is made to be read, and has none of it.
 */
export const READING_SWITCHES = [
  "bigText",
  "largePanels",
  "plainLetters",
  "strongContrast",
] as const satisfies readonly (keyof ClientSettings)[];

const on = (key: (typeof READING_SWITCHES)[number]): boolean =>
  session.settings.look === "classic" && session.settings[key];

export const reading = {
  get bigText() {
    return on("bigText");
  },
  get largePanels() {
    return on("largePanels");
  },
};
