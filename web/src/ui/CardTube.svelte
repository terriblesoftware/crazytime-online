<script lang="ts">
  import { untrack } from "svelte";
  import { session } from "$app/session.svelte";
  import { paintTubeFrame, tubePainter } from "$theme/art/cardTube";

  /**
   * A glass tube on its side between two steel caps (theme/art/cardTube.ts), as full of fizzing liquid as `level` (0..1).
   * It runs to a new level at one speed, and the surface rocks a moment after.
   */
  let { level, seed }: { level: number; seed: number } = $props();

  /** a picture this often; enough for slow bubbles */
  const FRAME_MS = 50;
  /** a full tube empties in this long */
  const RUN_S = 1.6;
  const ROCK_S = 1.4;

  let canvas: HTMLCanvasElement | undefined = $state();
  let frame: HTMLCanvasElement | undefined = $state();
  $effect(() => {
    if (frame) paintTubeFrame(frame);
  });
  $effect(() => {
    if (!canvas) return;
    const paint = tubePainter(canvas, seed);
    const animations = session.settings.animations;
    if (!animations) {
      // (paints again only when the level changes)
      $effect(() => {
        paint(level, 3, 0);
      });
      return;
    }
    let shown = untrack(() => level);
    let moved = -Infinity;
    let push = 0;
    let last = performance.now();
    const draw = () => {
      const now = performance.now();
      const step = (now - last) / 1000 / RUN_S;
      last = now;
      if (shown !== level) {
        push = Math.sign(level - shown);
        shown = Math.abs(level - shown) <= step ? level : shown + push * step;
        moved = now;
      }
      const since = (now - moved) / 1000;
      const rock = since < ROCK_S ? push * 3 * (1 - since / ROCK_S) * Math.cos(since * 9) : 0;
      paint(shown, now / 1000, rock);
    };
    untrack(draw);
    const timer = setInterval(draw, FRAME_MS);
    return () => {
      clearInterval(timer);
    };
  });
</script>

<span class="tube" aria-hidden="true">
  <canvas bind:this={canvas}></canvas>
  <canvas class="frame" bind:this={frame}></canvas>
</span>

<style>
  .tube {
    position: relative;
    display: block;
    width: 70px;
    height: 22px;
  }
  canvas {
    position: absolute;
    left: 9px;
    top: 4px;
    width: 52px;
    height: 14px;
  }
  .frame {
    left: 0;
    top: 0;
    width: 70px;
    height: 22px;
  }
</style>
