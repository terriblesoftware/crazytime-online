<script lang="ts">
  import { t } from "$i18n/en";

  /**
   * The minimal look's mark and wordmark: a round clock face (ticks, straight hands at ten past
   * ten, a hollow hub) in a soft outer frame that drips at its lower left, over CHAOZ / TIME.
   */
  const TICKS = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    const major = i % 3 === 0;
    const inner = major ? 23 : 25.5;
    return {
      x1: 62 + Math.sin(a) * inner,
      y1: 56 - Math.cos(a) * inner,
      x2: 62 + Math.sin(a) * 29,
      y2: 56 - Math.cos(a) * 29,
      width: major ? 3.6 : 3,
    };
  });
</script>

<div class="logo">
  <svg class="mark" viewBox="0 0 120 140" aria-hidden="true">
    <path
      d="M106 58 A46 46 0 0 1 64 103.8 C60 104.5 58 106 58 112 L58 122 A5 5 0 0 1 48 122 L48 108 C48 104 45 101 40 100 C37 102 36 104 36 108 L36 112 A4 4 0 0 1 28 112 L28 96 C24 92 18 84 16.8 73.7 A46 46 0 1 1 106 58 Z"
      fill="var(--m-surface)"
      stroke="var(--m-accent)"
      stroke-width="5"
      stroke-linejoin="round"
    />
    <circle cx="62" cy="56" r="33" fill="var(--m-bg)" stroke="var(--m-text)" stroke-width="4" />
    {#each TICKS as tick, i (i)}
      <line
        x1={tick.x1}
        y1={tick.y1}
        x2={tick.x2}
        y2={tick.y2}
        stroke="var(--m-text)"
        stroke-width={tick.width}
        stroke-linecap="round"
      />
    {/each}
    <path d="M62 56 L49.9 49" stroke="var(--m-text)" stroke-width="4.5" stroke-linecap="round" />
    <path d="M62 56 L80.2 45.5" stroke="var(--m-accent)" stroke-width="3.5" stroke-linecap="round" />
    <circle cx="62" cy="56" r="3.6" fill="var(--m-bg)" stroke="var(--m-text)" stroke-width="2.6" />
  </svg>
  <h1 class="word" aria-label={t.title}>
    <span>CHAOZ</span><span class="time">TIME</span>
  </h1>
</div>

<style>
  .logo {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
  }
  .mark {
    width: clamp(88px, 16vh, 132px);
    height: auto;
  }
  .word {
    display: flex;
    flex-direction: column;
    align-items: center;
    margin: 0;
    font: 900 clamp(40px, 7.5vh, 58px) / 0.92 var(--m-font);
    letter-spacing: 0.02em;
    color: var(--m-text);
  }
  .time {
    color: var(--m-accent);
  }
</style>
