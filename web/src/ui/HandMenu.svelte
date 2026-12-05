<script lang="ts">
  import type { HandMenu } from "$input/hands";
  import type { HandSkin } from "$protocol/generated/HandSkin";
  import { DEFAULT_SKIN, handSvg } from "$theme/art/hands";
  import { t } from "$i18n/en";

  let { menu, skin = DEFAULT_SKIN }: { menu: HandMenu; skin?: HandSkin } = $props();
  const left = $derived(handSvg("left", skin));
  const right = $derived(handSvg("right", skin));
  const palm = $derived(handSvg("palm", skin));

  const open = $derived(menu.kind === "open");
  const hit = $derived(menu.kind === "closed" ? "Single" : menu.hit);
</script>

<!-- eslint-disable svelte/no-at-html-tags -- generated pixel art, no user input -->
<div
  class="hands"
  class:open
  class:double={open && hit === "Double"}
  class:palm={open && hit === "UpsideDown"}
  aria-hidden="true"
>
  <div class="slot left"><div class="flip">{@html left}</div></div>
  <div class="slot right">
    <div class="flip" class:spun={hit === "UpsideDown" && open}>
      <div class="face">{@html right}</div>
      <div class="back">{@html palm}</div>
    </div>
  </div>
  <div class="label">{t.hands[hit]}</div>
</div>

<style>
  .hands {
    position: absolute;
    inset: auto 0 0 0;
    height: 0;
    /* above the clock: palm-up wins over clock clicks (D65) */
    z-index: 9;
    pointer-events: none;
  }
  .slot {
    position: absolute;
    bottom: -9cqmin;
    width: 12cqmin;
    transform: translate(-50%, 115%);
    transition: transform 200ms cubic-bezier(0.2, 1.35, 0.4, 1);
  }
  /* one hand hits in the middle; both hands spread around it */
  .slot.left {
    left: 39%;
  }
  .slot.right {
    left: 50%;
    transition:
      transform 200ms cubic-bezier(0.2, 1.35, 0.4, 1),
      left 160ms steps(4);
  }
  .double .slot.right {
    left: 61%;
  }
  .open .slot.right,
  .double .slot.left {
    transform: translate(-50%, 0);
  }
  .flip {
    position: relative;
    transform-style: preserve-3d;
    /* flipping over the right edge swings the palm over to the right */
    transform-origin: 100% 60%;
    transition: transform 340ms cubic-bezier(0.35, 1.25, 0.5, 1);
  }
  .flip.spun {
    transform: rotateY(180deg) rotateZ(-6deg);
  }
  /* exactly one side is visible: it swaps halfway through the flip, so the back of the hand
     never shows through the palm (CSS back-face hiding is unreliable once filters flatten 3D) */
  .face,
  .back {
    transition: visibility 0s 170ms;
  }
  .back {
    position: absolute;
    inset: 0;
    transform: rotateY(180deg);
    visibility: hidden;
  }
  .spun .face {
    visibility: hidden;
  }
  .spun .back {
    visibility: visible;
  }
  .slot {
    filter: drop-shadow(0.5cqmin 0.8cqmin 0 rgb(0 0 0 / 45%));
  }
  .slot :global(svg) {
    display: block;
    width: 100%;
  }
  .label {
    position: absolute;
    bottom: 21cqmin;
    left: 58%;
    transform: none;
    font: 1.7cqmin var(--font-pix);
    color: var(--fg);
    text-shadow: 0.25cqmin 0.25cqmin 0 #000;
    white-space: nowrap;
    opacity: 0;
    transition:
      opacity 150ms,
      left 200ms;
  }
  .open .label {
    opacity: 1;
  }
  .double .label {
    left: 69%;
  }
  .palm .label {
    left: 67%;
  }
</style>
