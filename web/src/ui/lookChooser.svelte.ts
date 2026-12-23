import { ON_PHONE, session } from "$app/session.svelte";

/**
 * The choice of look (D89): asked on the first start, and again from the settings' "switch theme"
 * buttons in both looks. A phone is not asked on the first start: it gets the minimal look. Browser automation is never asked (it would block every test); a test
 * opens it with ?choose-look.
 */
class LookChooser {
  /** opened from the settings */
  asked = $state(false);
  /** showing: asked, or a first start that has not chosen yet */
  get open(): boolean {
    if (this.asked) return true;
    if (session.settings.lookChosen || ON_PHONE) return false;
    return !navigator.webdriver || new URLSearchParams(location.search).has("choose-look");
  }
  /** it can be closed without picking: not the first time */
  get closable(): boolean {
    return this.asked || session.settings.lookChosen;
  }
  ask(): void {
    this.asked = true;
  }
  pick(look: "classic" | "minimal"): void {
    session.saveSettings({ look, lookChosen: true });
    this.asked = false;
  }
  /** closed without picking (only once a look was chosen before) */
  close(): void {
    this.asked = false;
  }
}

export const lookChooser = new LookChooser();
