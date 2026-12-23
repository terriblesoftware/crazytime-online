<script lang="ts">
  import type { RuleWording } from "$ui/ruleWording";
  import { t } from "$i18n/en";

  /**
   * The words on a rule card, as printed: the cards' sans-serif with the key phrase in bold red,
   * the "for advanced players" banner where the real card has one, and a time on black flip-digit
   * tiles. Sized in em, so the panel it sits in (RuleFace) sets the size. Display only.
   */
  let { wording }: { wording: RuleWording } = $props();

  /** where each digit's tile starts, with a wider gap between the hours and the minutes */
  const FLAP_X = [0, 213, 478, 691];
  const FLAPS_W = 892;
</script>

{#if wording.advanced}<span class="banner">{t.ruleCards.advanced}</span>{/if}
<!-- one line on purpose: line breaks here would print as spaces (e.g. before a full stop) -->
<!-- prettier-ignore -->
<span class="words">{#each wording.words as piece, i (i)}{#if piece.hot}<strong>{piece.text}</strong>{:else}{piece.text}{/if}{/each}</span>
{#if wording.digits}
  <!-- a drawing, not boxes: browsers put boxes on whole pixels, so on a small card one gap between
       the tiles would vanish and the next be twice as wide (1 unit = 0.01em) -->
  <svg
    class="flaps"
    viewBox="0 0 {FLAPS_W} 208"
    role="img"
    aria-label={`${wording.digits.slice(0, 2)}:${wording.digits.slice(2)}`}
  >
    {#each wording.digits as d, i (i)}
      <g transform="translate({FLAP_X[i] ?? 0} 0)">
        <rect class="edge" y="7" width="201" height="208" rx="28" />
        <rect class="lower" width="201" height="208" rx="28" />
        <path class="upper" d="M0 104V28A28 28 0 0 1 28 0H173A28 28 0 0 1 201 28V104Z" />
        <path class="shine" d="M22 2.5H179" />
        <text x="100.5" y="166">{d}</text>
        <path class="split" d="M0 107H201" />
      </g>
    {/each}
  </svg>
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
    display: block;
    width: 8.92em;
    height: 2.08em;
    margin: 0.35em auto 0;
    overflow: visible;
  }
  .edge {
    fill: #000;
  }
  .lower {
    fill: #141416;
  }
  .upper {
    fill: #2c2c30;
  }
  .shine {
    stroke: rgb(255 255 255 / 18%);
    stroke-width: 5;
  }
  .split {
    stroke: #000;
    stroke-width: 6;
  }
  .flaps text {
    fill: #fff;
    font: 700 175px var(--font-card);
    text-anchor: middle;
  }
</style>
