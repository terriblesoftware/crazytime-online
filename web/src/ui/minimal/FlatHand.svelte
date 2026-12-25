<script lang="ts">
  import type { HandSkin } from "$protocol/generated/HandSkin";
  import {
    FLAT_HAND_H,
    FLAT_HAND_PATH,
    FLAT_HAND_W,
    FLAT_PALM,
    FLAT_ARM,
    flatColours,
  } from "$theme/art/flatHand";

  /**
   * One flat hand on its forearm (theme/art/flatHand), fingers up. `palm`: the palm side (a palm-up
   * hit), drawn mirrored with a lighter palm; `mirror`: a left hand.
   */
  let {
    skin,
    palm = false,
    mirror = false,
  }: { skin: HandSkin | undefined; palm?: boolean; mirror?: boolean } = $props();
  const colours = $derived(flatColours(skin));
  const wear = $derived(colours.wear[palm ? "palm" : "back"]);
  // a palm is the hand turned over: thumb on the other side
  const flip = $derived(palm !== mirror);
</script>

{#snippet worn()}
  {#each wear?.shapes ?? [] as shape, i (i)}
    <path
      d={shape.d}
      fill={shape.fill ?? "none"}
      stroke={shape.line}
      stroke-width={shape.width}
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  {/each}
{/snippet}

<svg viewBox="0 0 {FLAT_HAND_W} {FLAT_HAND_H}" aria-hidden="true">
  <g transform={flip ? `translate(${String(FLAT_HAND_W - 4)} 0) scale(-1 1)` : undefined}>
    <rect
      x={FLAT_ARM.x}
      y={FLAT_ARM.y}
      width={FLAT_ARM.w}
      height={FLAT_ARM.h}
      rx="3"
      fill={wear?.arm ?? wear?.hand ?? colours.arm}
    />
    {#if wear?.hand !== null}<path d={FLAT_HAND_PATH} fill={wear?.hand ?? colours.skin} />{/if}
    {#if palm && wear?.spot !== null}
      <ellipse cx={FLAT_PALM.cx} cy={FLAT_PALM.cy} rx={FLAT_PALM.rx} ry={FLAT_PALM.ry} fill={colours.palm} />
    {/if}
    {@render worn()}
  </g>
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
</style>
