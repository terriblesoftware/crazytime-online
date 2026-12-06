<script lang="ts">
  import type { BotDifficulty } from "$protocol/generated/BotDifficulty";

  /**
   * A bot's difficulty as four LEDs in bezels (green, yellow, orange, red: rookie to ace); the one
   * for its level is lit, the others are dark. With `pick` they are buttons that choose a level.
   */
  let { level, pick, label }: { level: BotDifficulty; pick?: (level: BotDifficulty) => void; label: string } =
    $props();

  const LEVELS: readonly { level: BotDifficulty; colour: string }[] = [
    { level: "Rookie", colour: "#6dff7a" },
    { level: "Casual", colour: "#ffe45c" },
    { level: "Sharp", colour: "#ff9a3c" },
    { level: "Ace", colour: "#ff4f45" },
  ];
</script>

<span class="leds" role={pick ? "radiogroup" : "img"} aria-label={`${label}: ${level}`}>
  {#each LEVELS as l (l.level)}
    {#if pick}
      <button
        class="led"
        class:lit={l.level === level}
        style:--c={l.colour}
        role="radio"
        aria-checked={l.level === level}
        aria-label={l.level}
        title={l.level}
        onclick={(e) => {
          e.stopPropagation();
          pick(l.level);
        }}
      ></button>
    {:else}
      <span class="led" class:lit={l.level === level} style:--c={l.colour} title={l.level}></span>
    {/if}
  {/each}
</span>

<style>
  .leds {
    display: inline-flex;
    gap: 4px;
    align-items: center;
  }
  /* an LED in a black bezel: dim, tinted glass when off; bright with a glow when lit */
  .led {
    width: 10px;
    height: 10px;
    padding: 0;
    border: 2px solid #07050c;
    background: color-mix(in srgb, var(--c) 18%, #0b0812);
    box-shadow: inset 1px 1px 0 rgb(255 255 255 / 10%);
  }
  .led.lit {
    background: var(--c);
    box-shadow:
      inset 1px 1px 0 rgb(255 255 255 / 70%),
      0 0 6px 1px color-mix(in srgb, var(--c) 60%, transparent);
  }
  button.led {
    cursor: pointer;
  }
  button.led:hover:not(.lit) {
    background: color-mix(in srgb, var(--c) 40%, #0b0812);
  }
</style>
