<script lang="ts">
  import { SPACE_ART_URL } from "$theme/art/space";
  import { startSpaceShader } from "$theme/art/spaceShader";
  import { getSpace } from "$space/engine";
  import { session } from "$app/session.svelte";

  /**
   * The window onto space, at the performance level chosen in the settings:
   * - "space": the shared 3D space scene (src/space). One canvas, moved into whichever backdrop
   *   was mounted last, so the ship's journey carries on across screens.
   * - "painted": the painted art brought to life by a 2D shader.
   * - "still": the painted art as a picture.
   * Animations off holds still: the 3D space shows a still frame, the painted art its picture.
   * Without WebGL it falls back to the picture.
   */
  // `logoClock`: the melted clock hanging round the logo (the start screen's); `front`: over all others
  let {
    vignette = true,
    logoClock = false,
    front = false,
  }: { vignette?: boolean; logoClock?: boolean; front?: boolean } = $props();
  let host: HTMLDivElement | undefined = $state();
  let painted: HTMLCanvasElement | undefined = $state();
  let paintedLive = $state(false);

  const level = $derived(session.settings.backdrop);
  const space = $derived(level === "space" ? getSpace() : null);

  $effect(() => {
    const el = host;
    const s = space;
    if (!el || !s) return;
    s.attach(el, { logoClock, front });
    if (import.meta.env.DEV) (window as unknown as { __space?: unknown }).__space = s;
    return () => {
      s.detach(el);
    };
  });

  $effect(() => {
    // a moving background is an animation too: animations off stills it
    space?.setLive(session.settings.animations);
  });

  $effect(() => {
    if (!painted || level !== "painted" || !session.settings.animations) {
      paintedLive = false;
      return;
    }
    // rendered small and scaled up with hard pixels, so the moving art is pixel art too
    const stop = startSpaceShader(painted, {
      imageUrl: SPACE_ART_URL,
      scale: 0.34,
      onLost: () => (paintedLive = false),
    });
    paintedLive = stop !== null;
    return () => stop?.();
  });
</script>

<div
  class="space"
  class:vignette
  class:picture={!space}
  style:background-image={space ? undefined : `url(${SPACE_ART_URL})`}
  bind:this={host}
  aria-hidden="true"
>
  {#if level === "painted"}
    <canvas bind:this={painted} class="painted" class:live={paintedLive}></canvas>
  {/if}
</div>

<style>
  .space {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background-color: #05030b;
    overflow: hidden;
  }
  .picture {
    background-size: cover;
    background-position: 40% 50%;
  }
  .space :global(.space-canvas),
  .painted {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    image-rendering: pixelated;
  }
  .painted {
    opacity: 0;
    transition: opacity 900ms ease;
  }
  .painted.live {
    opacity: 1;
  }
  /* a soft vignette keeps panels readable over the brightest streaks */
  .vignette::after {
    content: "";
    position: absolute;
    inset: 0;
    background: radial-gradient(120% 100% at 50% 50%, transparent 55%, rgb(5 3 10 / 55%));
  }
  :global(:root.strong-contrast) .space {
    filter: brightness(0.35) saturate(0.6);
  }
</style>
