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
    const fit = () => {
      let scale = 1;
      content.style.setProperty("--fit", "1");
      // too tall, or too wide (the one-line "advanced" banner)
      const over = () => content.scrollHeight > b.clientHeight + 1 || content.scrollWidth > b.clientWidth + 1;
      while (over() && scale > 0.55) {
        scale -= 0.05;
        content.style.setProperty("--fit", String(scale));
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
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
