<script lang="ts">
  import { SPACE_ART_URL } from "$theme/art/space";
  import { startSpaceShader } from "$theme/art/spaceShader";
  import { session } from "$app/session.svelte";

  /**
   * The space backdrop: the painted art (warped space-time, a gravity well, drifting melted clocks)
   * brought to life by a shader, as if seen from a slowly moving ship. The still image sits
   * underneath as a fallback (no WebGL), while the art loads, and when the performance setting
   * turns the shader off.
   */
  let { vignette = true }: { vignette?: boolean } = $props();
  let canvas: HTMLCanvasElement | undefined = $state();
  let live = $state(false);

  $effect(() => {
    if (!canvas) return;
    // a moving background is an animation too: animations off stills it
    if (!session.settings.liveBackdrop || !session.settings.animations) {
      live = false;
      return;
    }
    // rendered small and scaled up with hard pixels, so the moving space is pixel art too
    const stop = startSpaceShader(canvas, { imageUrl: SPACE_ART_URL, scale: 0.34 });
    live = stop !== null;
    return () => stop?.();
  });
</script>

<div class="space" class:vignette style:background-image="url({SPACE_ART_URL})" aria-hidden="true">
  <canvas bind:this={canvas} class:live></canvas>
</div>

<style>
  .space {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background-size: cover;
    background-position: 40% 50%;
    overflow: hidden;
  }
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    image-rendering: pixelated;
    transition: opacity 900ms ease;
  }
  canvas.live {
    opacity: 1;
  }
  /* a soft vignette keeps panels readable over the brightest streaks */
  .vignette::after {
    content: "";
    position: absolute;
    inset: 0;
    background: radial-gradient(120% 100% at 50% 50%, transparent 55%, rgb(5 3 10 / 55%));
  }
</style>
