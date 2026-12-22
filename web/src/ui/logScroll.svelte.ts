import { session } from "$app/session.svelte";
import type { Tab } from "$ui/panel.svelte";

/** this close to the bottom (px) counts as reading the newest line */
const NEAR = 40;

/**
 * The sidebar's scrolling, for both looks: each tab opens at its top, the log at its newest line,
 * which it then follows, unless you have scrolled up to read. Call while initialising.
 */
export function scrollTabs(body: () => HTMLElement | undefined, tab: () => Tab): void {
  let shown: { el: HTMLElement; tab: Tab } | null = null;
  let following = true;
  // before a new line is added: was the newest one in view?
  $effect.pre(() => {
    const el = body();
    if (session.log.length > 0 && el) following = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR;
  });
  $effect(() => {
    const el = body();
    if (!el) return;
    const opened = shown?.el !== el || shown.tab !== tab();
    shown = { el, tab: tab() };
    if (tab() !== "log") {
      if (opened) el.scrollTop = 0;
    } else if (session.log.length > 0 && (opened || following)) el.scrollTop = el.scrollHeight;
  });
}
