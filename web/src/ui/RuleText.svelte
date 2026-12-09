<script lang="ts">
  import type { RuleWording } from "$ui/ruleWording";
  import { t } from "$i18n/en";

  /**
   * The words on a rule card, as printed: the cards' sans-serif with the key phrase in bold red,
   * the "for advanced players" banner where the real card has one, and a time on black flip-digit
   * tiles. Sized in em, so the panel it sits in (RuleFace) sets the size. Display only.
   */
  let { wording }: { wording: RuleWording } = $props();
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

<style>
  /* a touch heavier and darker than the print, so it stays clear at table size and from afar */
  .words {
    display: block;
    font-family: var(--font-card);
    font-weight: 600;
    color: #18181b;
  }
  .words strong {
    color: #c4261c;
    font-weight: 700;
  }
  /* "For advanced players": white serif on a red bar, as printed */
  .banner {
    display: block;
    width: fit-content;
    margin: 0 auto 0.25em;
    padding: 0.02em 0.45em 0.06em;
    background: #b71c1c;
    color: #fff;
    /* one line: grows with the words only as far as the panel is wide (cqw: of the card) */
    font: 700 min(0.92em, 4.8cqw) / 1.15 var(--font-card-banner);
    letter-spacing: 0.01em;
    white-space: nowrap;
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
</style>
