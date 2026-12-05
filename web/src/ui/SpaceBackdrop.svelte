<script lang="ts">
  import { drawSpace } from "$theme/art/space";

  let { seed = 7 }: { seed?: number } = $props();
  let canvas: HTMLCanvasElement | undefined = $state();

  $effect(() => {
    const target = canvas;
    if (!target) return;
    const paint = () => {
      const rect = target.getBoundingClientRect();
      if (rect.width === 0) return;
      const art = drawSpace(rect.width, rect.height, seed, 4);
      target.width = art.width;
      target.height = art.height;
      target.getContext("2d")?.drawImage(art, 0, 0);
    };
    paint();
    const observer = new ResizeObserver(paint);
    observer.observe(target);
    return () => {
      observer.disconnect();
    };
  });
</script>

<canvas bind:this={canvas} aria-hidden="true"></canvas>

<style>
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    image-rendering: pixelated;
    pointer-events: none;
  }
</style>
