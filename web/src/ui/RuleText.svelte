<script lang="ts">
  import { clockArtUrl } from "$theme/art/scans";
  import { t } from "$i18n/en";
  import { ruleWording } from "$ui/ruleWording";

  /**
   * A rule's text, laid out like the printed rule cards: plain sentences in the cards' sans-serif
   * with the key phrase in bold red, an "advanced" banner where the real card has one, a clock
   * painting in a round white bump hanging off the panel, or the time on black flip-digit tiles.
   * Sized in em: the panel around it (.rule-panel, theme/global.css) sets the size. Display only.
   */
  let { text }: { text: string } = $props();

  const wording = $derived(ruleWording(text));
</script>

{#if wording.advanced}<span class="banner">{t.ruleCards.advanced}</span>{/if}
<!-- one line on purpose: line breaks here would print as spaces (e.g. before a full stop) -->
<!-- prettier-ignore -->
<span class="words">{#each wording.words as piece, i (i)}{#if piece.hot}<strong>{piece.text}</strong>{:else}{piece.text}{/if}{/each}</span>
{#if wording.digits}
  <span class="flaps" aria-label={`${wording.digits.slice(0, 2)}:${wording.digits.slice(2)}`}>
    {#each wording.digits as d, i (i)}<span class="flap" class:gap={i === 2}>{d}</span>{/each}
  </span>
{/if}
{#if wording.clock}
  <span class="bump">
    <span
      class="picture"
      role="img"
      aria-label={wording.clock}
      style:background-image="url({clockArtUrl(wording.clock)})"
    ></span>
  </span>
{/if}

<style>
  .words {
    display: block;
    font-family: var(--font-card);
    font-weight: 400;
    color: #2a2a2e;
  }
  .words strong {
    color: #c4261c;
    font-weight: 700;
  }
  /* "For advanced players": white serif capitals on a red bar, as printed */
  .banner {
    display: block;
    width: fit-content;
    margin: 0 auto 0.25em;
    padding: 0.02em 0.45em 0.06em;
    background: #b71c1c;
    color: #fff;
    font: 700 1.05em/1.15 var(--font-card-banner);
    letter-spacing: 0.01em;
  }
  /* the time, on black flip tiles with a split line, like the cards' plates */
  .flaps {
    display: flex;
    justify-content: center;
    gap: 0.12em;
    margin-top: 0.35em;
  }
  .flap {
    position: relative;
    min-width: 1.15em;
    padding: 0.02em 0.06em;
    border-radius: 0.16em;
    background: linear-gradient(#2c2c30 0 50%, #141416 50%);
    color: #fff;
    font: 700 1.75em/1.15 var(--font-card);
    text-align: center;
    box-shadow:
      0 0.04em 0 #000,
      inset 0 0.03em 0 rgb(255 255 255 / 18%);
  }
  .flap::after {
    content: "";
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    height: 0.035em;
    background: #000;
  }
  .flap.gap {
    margin-left: 0.3em;
  }
  /* the round white bump hanging off the bottom of the panel, with the painting in it */
  .bump {
    position: absolute;
    left: 50%;
    /* about 27% of the card across, its centre just below the panel's edge, as printed */
    top: calc(100% - 1.6em);
    width: 4.6em;
    aspect-ratio: 1;
    transform: translateX(-50%);
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 0.35em 0.7em rgb(0 0 0 / 35%);
    /* under the panel's own box, so they read as one white shape */
    z-index: -1;
  }
  .picture {
    width: 78%;
    aspect-ratio: 1;
    border-radius: 50%;
    /* the painting, without the card's white border (it is 91% of the card) */
    background-size: 165%;
    background-position: 50% 51.4%;
    box-shadow: inset 0 0 0 0.08em rgb(0 0 0 / 35%);
  }
</style>
