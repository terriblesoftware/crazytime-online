<script lang="ts">
  import { buttonContext, paintErrorButton, paintGlass } from "$theme/art/errorButton";
  import { t } from "$i18n/en";
  import { onBump } from "$ui/bump.svelte";

  /**
   * The ERROR button: a pixel-art red cylinder in a chrome ring on a hazard plate (painted by
   * $theme/art/errorButton), under a hinged acrylic cover that tips back as you reach for it.
   * Pressing sinks the cylinder into the ring. Raising `slams` plays the press (keyboard reports).
   */
  let {
    disabled,
    press,
    slams = 0,
    root = $bindable(),
  }: { disabled: boolean; press: () => void; slams?: number; root?: HTMLElement | undefined } = $props();

  let art: HTMLCanvasElement | undefined = $state();
  let glass: HTMLCanvasElement | undefined = $state();
  let pressing = $state(false);
  let slamming = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;

  onBump(() => slams, slam);

  function slam(): void {
    clearTimeout(timer);
    slamming = true;
    timer = setTimeout(() => (slamming = false), 200);
  }

  $effect(() => {
    if (!art) return;
    const ctx = buttonContext(art);
    if (ctx) paintErrorButton(ctx, pressing || slamming);
  });
  $effect(() => {
    if (!glass) return;
    const ctx = buttonContext(glass);
    if (ctx) paintGlass(ctx);
  });
</script>

<div class="unit" data-tutorial="error" class:disabled class:slamming bind:this={root}>
  <button
    class="hit"
    {disabled}
    aria-label={t.game.error}
    title={t.game.reportHint}
    onpointerdown={() => (pressing = !disabled)}
    onpointerup={() => (pressing = false)}
    onpointerleave={() => (pressing = false)}
    onclick={() => {
      slam();
      press();
    }}
  >
    <canvas bind:this={art} aria-hidden="true"></canvas>
  </button>
  <canvas class="glass" bind:this={glass} aria-hidden="true"></canvas>
</div>

<style>
  .unit {
    position: absolute;
    /* in the corner of the whole room, not of the square (ui/Square) */
    left: calc(2cqmin - var(--out-x));
    bottom: calc(2cqmin - var(--out-y));
    z-index: 8;
    width: 18cqmin;
    aspect-ratio: 1;
    perspective: 40cqmin;
    filter: drop-shadow(0 0.7cqmin 0 rgb(0 0 0 / 55%));
  }
  .hit {
    position: absolute;
    inset: 0;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
    image-rendering: pixelated;
  }
  /* the acrylic case: its lid swings up and back on the hinge at its back edge */
  .glass {
    position: absolute;
    inset: 0;
    pointer-events: none;
    transform-origin: 50% 2%;
    transition:
      transform 220ms steps(5),
      opacity 180ms steps(4);
  }
  .unit:hover:not(.disabled, :has(:global(.barred))) .glass,
  .unit:focus-within:not(.disabled, :has(:global(.barred))) .glass,
  .slamming .glass {
    transform: rotateX(70deg) translateY(-6%);
    opacity: 0;
  }
  .disabled .hit {
    cursor: default;
  }
  .disabled canvas:not(.glass),
  .hit:global(.barred) canvas {
    filter: saturate(0.35) brightness(0.7);
  }
</style>
