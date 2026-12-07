/**
 * The game screen's first layout was slow (~0.3 s) because it is the first to use most of the
 * web fonts: each family, weight and character range is fetched, parsed and shaped on first
 * use, and symbols the fonts lack send the browser looking for a fallback. Do all of that while
 * the start screen is idle: load every face the game uses with every special character it
 * shows, then lay that text out once, off screen.
 */
const FACES = [
  "400 16px Tiny5",
  "400 16px Silkscreen",
  "700 16px Silkscreen",
  "400 16px VT323",
  '400 16px "Gochi Hand"',
  '400 16px "Source Sans 3"',
  '600 16px "Source Sans 3"',
  '700 16px "Source Sans 3"',
  '700 16px "Source Serif 4"',
];
/** letters, digits and every non-ASCII character the UI and rule cards use */
const SAMPLE = "AaBbZz0123456789:!?%&+-/()[] … · “ ” ❚ – ▶ │ ⇧ → × ✓ ✗ ⏸ ÄÖÜäöüéß";

let warmed: Promise<void> | null = null;

const nextIdle = () =>
  new Promise<void>((resolve) => {
    if ("requestIdleCallback" in window) requestIdleCallback(() => resolve(), { timeout: 2000 });
    else setTimeout(resolve, 50);
  });

/** one face per idle moment, so warming never stalls a frame of the start screen */
export function warmFonts(): Promise<void> {
  warmed ??= (async () => {
    for (const face of FACES) {
      await document.fonts.load(face, SAMPLE).catch(() => []);
      await nextIdle();
      const probe = document.createElement("div");
      probe.setAttribute("aria-hidden", "true");
      probe.style.cssText =
        "position:fixed;left:-10000px;top:0;visibility:hidden;contain:strict;width:2000px;height:40px;white-space:nowrap";
      probe.style.font = face;
      probe.textContent = SAMPLE;
      document.body.append(probe);
      probe.getBoundingClientRect(); // shape it now
      probe.remove();
    }
  })();
  return warmed;
}
