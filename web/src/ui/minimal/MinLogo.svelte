<script lang="ts">
  import { t } from "$i18n/en";

  /**
   * The minimal look's mark and wordmark (D105): a precise watch dial, cut through once and slid
   * apart, over CHAOZ / TIME. It tells the real time, just not in one piece.
   */
  const MARKS = Array.from({ length: 60 }, (_, i) => i);
  /** the cut's slope, how far each half has slid along it, and half the gap between them */
  const CUT = -24;
  const SLIDE = 17;
  const GAP = 1.8;

  let now = $state(new Date());
  $effect(() => {
    const timer = setInterval(() => (now = new Date()), 5000);
    return () => {
      clearInterval(timer);
    };
  });
  const minute = $derived(now.getMinutes() * 6);
  const hour = $derived((now.getHours() % 12) * 30 + now.getMinutes() / 2);
</script>

{#snippet dial()}
  <circle r="100" class="disc" />
  {#each MARKS as i (i)}
    <line y1={i % 5 ? -86 : -74} y2="-91" stroke-width={i % 5 ? 1.5 : 4.5} transform="rotate({i * 6})" />
  {/each}
  <line y1="0" y2="-46" stroke-width="8.8" transform="rotate({hour})" />
  <line y1="0" y2="-72" stroke-width="5.6" transform="rotate({minute})" />
{/snippet}

<div class="logo">
  <svg class="mark" viewBox="-124 -112 248 224" aria-hidden="true">
    <defs>
      <clipPath id="min-cut-a"><rect x="-120" y="-120" width="240" height={120 - GAP} /></clipPath>
      <clipPath id="min-cut-b"><rect x="-120" y={GAP} width="240" height={120 - GAP} /></clipPath>
    </defs>
    <!-- drawn in the cut's own frame, with the dial turned back upright inside it -->
    <g transform="rotate({CUT})">
      {#each [["a", SLIDE], ["b", -SLIDE]] as const as [half, slide] (half)}
        <g transform="translate({slide} 0)">
          <g clip-path="url(#min-cut-{half})"><g transform="rotate({-CUT})">{@render dial()}</g></g>
        </g>
      {/each}
    </g>
  </svg>
  <h1 class="word" aria-label={t.title}><span>CHAOZ</span><span>TIME</span></h1>
</div>

<style>
  .logo {
    display: grid;
    justify-items: center;
    gap: clamp(14px, 2.6dvh, 24px);
  }
  .mark {
    width: clamp(124px, 25dvh, 230px);
    height: auto;
  }
  .disc {
    fill: var(--m-accent);
  }
  line {
    stroke: var(--m-on-accent);
  }
  .word {
    display: grid;
    justify-items: center;
    margin: 0;
    font: 900 clamp(36px, 6.6dvh, 60px) / 0.92 var(--m-font);
    color: var(--m-text);
  }
</style>
