<script lang="ts" module>
  // The text is sized relative to the card (cqw), so how much a wording must shrink hardly
  // depends on how big the card is drawn: remembered per wording and size class for every card
  // on the page, so the same rule elsewhere (rack, reader, reveal) does not measure again.
  // Measuring forces layout. A plain cache, not reactive state.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const FITS = new Map<string, number>();
</script>

<script lang="ts">
  import { ruleArtUrl } from "$theme/art/scans";
  import { ruleWording, type RuleSide } from "$ui/ruleWording";
  import RuleText from "$ui/RuleText.svelte";

  /**
   * One face of a rule card, as printed: the real card's art (its German text taken out, see
   * tools/rule_cards.py) with the English set in its panel. Text-only rules share a base card;
   * clock-type rules show their clock's own card. The text is as big as on the print, and shrinks
   * only if it would not fit the panel. Covers its (positioned) parent.
   */
  let { text, side }: { text: string; side: RuleSide } = $props();

  const wording = $derived(ruleWording(text, side));
  let box: HTMLElement | undefined = $state();
  let inner: HTMLElement | undefined = $state();

  // shrink to fit: a few steps down from the printed size until the words fit the panel
  $effect(() => {
    // re-fit whenever the words change
    const words = wording.words.length;
    const b = box;
    const content = inner;
    if (!b || !content || words === 0) return;
    let measuredAt = 0;
    // sizes come from the ResizeObserver (reported after layout, for all cards at once), so no
    // card forces a layout of the whole page just to learn its own size
    const fit = (width: number) => {
      if (width === 0 || Math.abs(width - measuredAt) < 2) return;
      measuredAt = width;
      // size classes: tiny (rack), small, large
      const key = `${side}|${text}|${String(width < 60 ? 0 : width < 140 ? 1 : 2)}`;
      const known = FITS.get(key);
      if (known !== undefined) {
        content.style.setProperty("--fit", String(known));
        return;
      }
      // too tall, or too wide (the one-line "advanced" banner)
      const over = (scale: number) => {
        content.style.setProperty("--fit", String(scale));
        return content.scrollHeight > b.clientHeight + 1 || content.scrollWidth > b.clientWidth + 1;
      };
      // the largest step of 0.05 between 0.55 and 1 that fits, by halving
      let scale = 1;
      if (over(1)) {
        let lo = 11; // 0.55
        let hi = 19; // 0.95
        while (lo < hi) {
          const mid = Math.ceil((lo + hi) / 2);
          if (over(mid * 0.05)) hi = mid - 1;
          else lo = mid;
        }
        scale = lo * 0.05;
      }
      content.style.setProperty("--fit", String(scale));
      FITS.set(key, scale);
    };
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) fit(entry.contentRect.width);
    });
    observer.observe(b);
    return () => {
      observer.disconnect();
    };
  });
</script>

<span class="face" style:background-image="url({ruleArtUrl(wording.art)})">
  <span
    class="box"
    bind:this={box}
    style:left="{wording.box[0] * 100}%"
    style:top="{wording.box[1] * 100}%"
    style:width="{(wording.box[2] - wording.box[0]) * 100}%"
    style:height="{(wording.box[3] - wording.box[1]) * 100}%"
  >
    <span class="inner" bind:this={inner}><RuleText {wording} /></span>
  </span>
</span>

<style>
  .face {
    position: absolute;
    inset: 0;
    display: block;
    container-type: inline-size;
    border-radius: inherit;
    background-size: cover;
    background-position: center;
  }
  .box {
    position: absolute;
    display: grid;
    place-items: center;
  }
  .inner {
    display: block;
    width: 100%;
    max-width: 100%;
    /* as printed: the line height is about 5.4% of the card */
    font-size: calc(5.6cqw * var(--fit, 1));
    line-height: 1.16;
    text-align: center;
    overflow-wrap: break-word;
  }
</style>
