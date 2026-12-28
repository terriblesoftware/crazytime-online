<script lang="ts" module>
  import { look, together, type Trial } from "$ui/together";

  // The text is sized relative to the card (cqw), so how much a wording must shrink hardly
  // depends on how big the card is drawn: remembered per wording and size class for every card
  // on the page, so the same rule elsewhere (rack, reader, reveal) does not measure again.
  // Measuring forces layout. A plain cache, not reactive state.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const FITS = new Map<string, { scale: number; grow: number; width: number }>();
  /** how far past the printed size the text may grow (a short rule would otherwise be huge) */
  const MAX_FIT = 1.8;
  /** below this size a panel grows rather than the text shrinking (1 = as printed) */
  const MIN_FIT = 1.2;
  /** how tall (of the card) a panel may grow for a long text */
  const MAX_PANEL = 0.6;
  /** and for a wall of text */
  const FINE_PANEL = 0.84;
  /** how high a clock card's panel may reach (above it, only the card's border art) */
  const CLOCK_PANEL_TOP = 0.2;
  /** the same with bigger text (ui/reading): from edge to edge of the card's art, and taller */
  const BIG = { fit: 2.7, minFit: 1.75, panel: 0.74, clockTop: 0.09, left: 0.085, right: 0.915 };

  /** what fits a card's text to its width; null: it fits already */
  type Fit = (width: number) => Trial | null;
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const cards = new Map<Element, Fit>();
  // sizes come from the ResizeObserver (reported after layout, for all cards at once), so no card
  // forces a layout of the whole page just to learn its own size; and all are fitted in step
  let observer: ResizeObserver | null = null;
  function watch(panel: Element, fit: Fit): () => void {
    observer ??= new ResizeObserver((entries) => {
      together(entries.flatMap(({ target, contentRect }) => cards.get(target)?.(contentRect.width) ?? []));
    });
    cards.set(panel, fit);
    observer.unobserve(panel);
    observer.observe(panel);
    return () => {
      cards.delete(panel);
      observer?.unobserve(panel);
    };
  }
</script>

<script lang="ts">
  import { ruleArtUrl } from "$theme/art/scans";
  import { ruleWording, type RuleSide } from "$ui/ruleWording";
  import { reading } from "$ui/reading.svelte";
  import RuleText from "$ui/RuleText.svelte";
  import { zoom } from "$ui/zoom.svelte";

  /**
   * One face of a rule card, as printed: the real card's art (its German text taken out, see
   * tools/rule_cards.py) with the English set in its panel. Text-only rules share a base card;
   * clock-type rules show their clock's own card. The text is set as large as the panel holds
   * (wrapping onto as many lines as that takes), so it stays readable on small cards. Covers its
   * (positioned) parent.
   */
  let { text, side }: { text: string; side: RuleSide } = $props();

  const wording = $derived(ruleWording(text, side));
  const printedLines = $derived(wording.words.some((piece) => piece.text.includes("\n")));
  // (a wall of text has all the room there is already)
  const big = $derived(reading.bigText && !wording.fine);
  const panel = $derived.by(() => {
    const [left, top, right, bottom] = wording.box;
    if (!big) return { left, top, right, bottom };
    const { clock, digits } = wording;
    return {
      left: BIG.left,
      top: top - (clock ? 0.05 : digits ? 0.12 : 0.02),
      right: BIG.right,
      bottom: bottom + (clock ? 0 : digits ? 0.08 : 0.02),
    };
  });
  let box: HTMLElement | undefined = $state();
  let inner: HTMLElement | undefined = $state();

  // fill the panel: the largest size, from a bit under the print to well over it, that still fits
  $effect(() => {
    // re-fit whenever the words change
    const words = wording.words.length;
    const b = box;
    const content = inner;
    const { top, bottom } = panel;
    const large = big;
    // (and once the page is drawn at another size: letters round differently, and a line may break)
    const drawn = zoom.settled.toFixed(2);
    const maxFit = large ? BIG.fit : MAX_FIT;
    const minFit = large ? BIG.minFit : MIN_FIT;
    if (!b || !content || words === 0) return;
    let measuredAt = 0;
    /**
     * stretches the panel to `g` times the printed one's height: about its middle, or only
     * upwards on a clock card (its clock painting sits right below the panel)
     */
    const grow = (g: number) => {
      const h = (bottom - top) * g;
      b.style.top = `${String((wording.clock ? bottom - h : (top + bottom) / 2 - h / 2) * 100)}%`;
      b.style.height = `${String(h * 100)}%`;
      b.classList.toggle("grown", g > 1 || large);
    };
    const fit = (width: number): Trial | null => {
      if (width === 0 || Math.abs(width - measuredAt) < 2) return null;
      // while the window is dragged the text keeps its size on the card: fitted when that rests
      if (measuredAt > 0 && zoom.moving) return null;
      measuredAt = width;
      // size classes: tiny (rack), small, large
      const key = `${large ? "big" : ""}|${drawn}|${side}|${text}|${String(width < 60 ? 0 : width < 140 ? 1 : 2)}`;
      const known = FITS.get(key);
      if (known !== undefined) {
        grow(known.grow);
        content.style.setProperty("--fit", String(known.scale));
        // (on a card of another width a line may just not fit any more)
        return Math.abs(known.width - width) < 1 ? null : check(key, known.scale, width);
      }
      return search(key, width);
    };
    const check = function* (key: string, scale: number, width: number): Trial {
      if (yield* over(scale)) yield* search(key, width);
    };
    // too tall, or too wide (the one-line "advanced" banner)
    const over = function* (scale: number) {
      content.style.setProperty("--fit", String(scale));
      // a little air above and below, so the words don't touch the panel's edge
      return yield* look(
        () =>
          content.scrollHeight > b.clientHeight * 0.95 + 1 || content.scrollWidth > content.clientWidth + 1,
      );
    };
    const search = function* (key: string, width: number): Trial {
      // the largest step of 0.05 between 0.55 and MAX_FIT that fits, by halving
      // (a wall of text: finer steps, and as small as it takes)
      const step = wording.fine ? 0.01 : 0.05;
      const largest = function* () {
        let lo = Math.round((wording.fine ? 0.2 : 0.55) / step);
        let hi = Math.round(maxFit / step);
        while (lo < hi) {
          const mid = Math.ceil((lo + hi) / 2);
          if (yield* over(mid * step)) hi = mid - 1;
          else lo = mid;
        }
        return lo * step;
      };
      grow(1);
      let scale = yield* largest();
      let g = 1;
      // a long text on a short panel: the panel grows instead, so the words stay readable (MIN_FIT)
      if (scale < minFit && !wording.digits) {
        content.style.setProperty("--fit", String(minFit));
        const most = wording.clock
          ? bottom - (large ? BIG.clockTop : CLOCK_PANEL_TOP)
          : Math.min(
              wording.fine ? FINE_PANEL : large ? BIG.panel : MAX_PANEL,
              1 - 2 * Math.max(0, 0.5 - Math.min(top, 1 - bottom)),
            );
        const wanted = yield* look(() => content.scrollHeight / (b.clientHeight * 0.95) + 0.02);
        g = Math.min(most / (bottom - top), wanted);
        grow(g);
        scale = yield* largest();
      }
      content.style.setProperty("--fit", String(scale));
      // (a size measured with a stand-in for the font is not remembered, and measured again)
      if (document.fonts.status === "loaded") FITS.set(key, { scale, grow: g, width });
      else
        void document.fonts.ready.then(() => {
          measuredAt = 0;
          // (observed anew, it reports its size again: with all the others)
          if (cards.get(b) === fit) watch(b, fit);
        });
    };
    return watch(b, fit);
  });
</script>

<span class="face" style:background-image="url({ruleArtUrl(wording.art)})">
  <span
    class="box"
    bind:this={box}
    style:left="{panel.left * 100}%"
    style:top="{panel.top * 100}%"
    style:width="{(panel.right - panel.left) * 100}%"
    style:height="{(panel.bottom - panel.top) * 100}%"
  >
    <span class="inner" class:printedLines bind:this={inner}><RuleText {wording} /></span>
  </span>
</span>

<style>
  .face {
    position: absolute;
    inset: 0;
    display: block;
    container-type: inline-size;
    border-radius: inherit;
    /* the panel's place is a part of the face's width and height: so is the art's, whatever its shape */
    background-size: 100% 100%;
  }
  .box {
    position: absolute;
    display: grid;
    place-items: center;
    isolation: isolate;
  }
  /* grown past the printed panel: a panel of the same paper all over it, its soft edge too */
  .box:global(.grown)::before {
    content: "";
    position: absolute;
    inset: 0 -2.8%;
    z-index: -1;
    border-radius: 2.2cqw;
    background: #f3efe9;
    box-shadow: 0 0.4cqw 1.2cqw rgb(0 0 0 / 35%);
  }
  /* Fit the longest authored line to the panel without adding extra breaks. */
  .printedLines {
    min-width: 0;
  }
  .printedLines :global(.words) {
    white-space: pre;
  }
  .inner {
    display: block;
    /* a little air at the sides too */
    width: 94%;
    max-width: 94%;
    /* as printed: the line height is about 5.4% of the card */
    font-size: calc(5.6cqw * var(--fit, 1));
    line-height: 1.1;
    text-align: center;
    overflow-wrap: break-word;
  }
</style>
