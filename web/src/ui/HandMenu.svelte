<script lang="ts">
  import type { HandMenu } from "$input/hands";
  import type { HandSkin } from "$protocol/generated/HandSkin";
  import { DEFAULT_SKIN, HAND_H, HAND_W, handSvg } from "$theme/art/hands";
  import { TURN_FRAMES, easeTurn, frameScale, stepTurn } from "$theme/art/handTurn";
  import { turnFrames } from "$theme/art/handTurnFrames";
  import { t } from "$i18n/en";
  import { session } from "$app/session.svelte";

  let { menu, skin = DEFAULT_SKIN }: { menu: HandMenu; skin?: HandSkin } = $props();
  const left = $derived(handSvg("left", skin));
  const right = $derived(handSvg("right", skin));
  const palm = $derived(handSvg("palm", skin));

  const open = $derived(menu.kind === "open");
  const hit = $derived(menu.kind === "closed" ? "Single" : menu.hit);

  /** the right hand turned over: 0 its back, 1 its palm. The hit counts at once; the picture follows,
      and turns back from wherever it is */
  let time = $state(0);
  const over = $derived(open && hit === "UpsideDown" ? 1 : 0);
  $effect(() => {
    const to = over;
    if (!session.settings.animations) {
      time = to;
      return;
    }
    let last = performance.now();
    let frame = requestAnimationFrame(function turn(now) {
      time = stepTurn(time, to, Math.max(0, now - last));
      last = Math.max(last, now);
      if (time !== to) frame = requestAnimationFrame(turn);
    });
    return () => cancelAnimationFrame(frame);
  });

  const turn = $derived(easeTurn(time));
  /** the arm swings to the right about its elbow (below the picture). The frames' pixels grow from the
      back sprite's to the palm's, so the picture grows with them and the hand stays as large as it is */
  const place = (turn: number) =>
    `translate(${turn * 93}%, ${turn * 2.3}%) rotate(${turn * 6}deg) scale(${frameScale(turn)})`;
  const frames = $derived(turnFrames(skin));
  let canvas: HTMLCanvasElement | undefined = $state();
  /** which of the drawn frames shows; at rest it is the sprite itself */
  const shown = $derived(time === 0 || time === 1 ? null : Math.round(turn * TURN_FRAMES));
  $effect(() => {
    if (shown !== null) canvas?.getContext("2d")?.putImageData(frames.at(shown), 0, 0);
  });
</script>

<!-- eslint-disable svelte/no-at-html-tags -- generated pixel art, no user input -->
<div
  class="hands"
  class:open
  class:double={open && hit === "Double"}
  class:palm={open && hit === "UpsideDown"}
  aria-hidden="true"
>
  <div class="slot left">{@html left}</div>
  <div class="slot right">
    <div class="turn" style:transform={place(turn)}>
      <div class:away={time !== 0}>{@html right}</div>
      <div class:away={time !== 1}>{@html palm}</div>
      <canvas bind:this={canvas} width={HAND_W} height={HAND_H} class:away={shown === null}></canvas>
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
      left 200ms;
  }
  .double .slot.right {
    left: 61%;
  }
  .open .slot.right,
  .double .slot.left {
    transform: translate(-50%, 0);
  }
  .turn {
    display: grid;
    /* the wrist, where both sprites line up (PIVOT_Y) */
    transform-origin: 50% 90.5%;
  }
  .turn > * {
    grid-area: 1 / 1;
  }
  .turn > .away {
    opacity: 0;
  }
  canvas {
    display: block;
    width: 100%;
    image-rendering: pixelated;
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
    font: 2.4cqmin var(--font-pix);
    color: var(--fg);
    text-shadow:
      0 0 0.6cqmin #000,
      0.3cqmin 0.3cqmin 0 #000;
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
