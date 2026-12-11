<script lang="ts">
  import type { HandSkin } from "$protocol/generated/HandSkin";
  import {
    FLAT_HAND_H,
    FLAT_HAND_PATH,
    FLAT_HAND_W,
    FLAT_PALM,
    FLAT_SLEEVE,
    flatColours,
  } from "$theme/art/flatHand";

  /**
   * One flat hand on its sleeve (theme/art/flatHand), fingers up. `palm`: the palm side (a palm-up
   * hit), drawn mirrored with a lighter palm; `mirror`: a left hand.
   */
  let {
    skin,
    palm = false,
    mirror = false,
  }: { skin: HandSkin | undefined; palm?: boolean; mirror?: boolean } = $props();
  const colours = $derived(flatColours(skin));
  // a palm is the hand turned over: thumb on the other side
  const flip = $derived(palm !== mirror);
</script>

<svg viewBox="0 0 {FLAT_HAND_W} {FLAT_HAND_H}" aria-hidden="true">
  <g transform={flip ? `translate(${String(FLAT_HAND_W - 4)} 0) scale(-1 1)` : undefined}>
    <path d={FLAT_HAND_PATH} fill={colours.skin} />
    {#if palm}
      <ellipse cx={FLAT_PALM.cx} cy={FLAT_PALM.cy} rx={FLAT_PALM.rx} ry={FLAT_PALM.ry} fill={colours.palm} />
    {/if}
    <rect
      x={FLAT_SLEEVE.x}
      y={FLAT_SLEEVE.y}
      width={FLAT_SLEEVE.w}
      height={FLAT_SLEEVE.h}
      rx="1.5"
      fill={colours.sleeve}
    />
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
