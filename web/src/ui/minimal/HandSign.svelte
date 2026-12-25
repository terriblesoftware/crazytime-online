<script lang="ts">
  import { FLAT_HAND_PATH } from "$theme/art/flatHand";
  import type { HitType } from "$protocol/generated/HitType";

  /**
   * A hit as a sign on its key: the very hand that lands on the table, in the key's own colour.
   * Solid is the back of the hand; palm up it is turned over (thumb on the other side) and open.
   */
  let { hit }: { hit: HitType } = $props();
  /** the hand without its forearm */
  const W = 60;
  const H = 81;
</script>

{#snippet hand(palm: boolean, mirror: boolean)}
  <g transform={palm !== mirror ? `translate(${String(W)} 0) scale(-1 1)` : undefined}>
    <path d={FLAT_HAND_PATH} class:palm />
  </g>
{/snippet}

<svg viewBox="0 0 {hit === 'Double' ? W * 2 : W} {H}" aria-hidden="true">
  {#if hit === "Double"}
    {@render hand(false, true)}
    <g transform="translate({W} 0)">{@render hand(false, false)}</g>
  {:else}{@render hand(hit === "UpsideDown", false)}{/if}
</svg>

<style>
  svg {
    display: block;
    height: 100%;
    /* the open hand's line lies half outside its shape */
    overflow: visible;
  }
  path {
    fill: currentColor;
  }
  .palm {
    fill: none;
    stroke: currentColor;
    stroke-width: 3.6;
    stroke-linejoin: round;
  }
</style>
