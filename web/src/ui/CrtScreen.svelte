<script lang="ts">
  import { session } from "$app/session.svelte";
  import { CRT_H, CRT_W, paintCrt, paintRuleCard, readSource } from "$theme/art/crt";
  import { drawScannedExtra } from "$theme/art/scans";

  /**
   * The CRT tube on the rules wall: static while the reader is empty; with a card in it, the
   * matching red effect card (the rule's "then"), opening out of a bright line. Always the same size.
   */
  let { thenText }: { thenText: string | null } = $props();

  let canvas: HTMLCanvasElement | undefined = $state();
  let source: ImageData | null = null;
  let switchedAt = 0;

  // a new card: a short burst of static, then the picture opens
  $effect(() => {
    const text = thenText;
    switchedAt = performance.now();
    source = null;
    if (text === null) return;
    let cancelled = false;
    void document.fonts.load("15px Tiny5").then(() => {
      if (!cancelled) source = readSource(paintRuleCard(drawScannedExtra("effect-front"), text));
    });
    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    const ctx = canvas?.getContext("2d");
    if (!ctx) return;
    const moving = session.settings.animations;
    let frame = 0;
    let last = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      // 30 frames a second is plenty for a tube; without animations, redraw only on changes
      if (now - last < 33) return;
      last = now;
      const since = (now - switchedAt) / 1000;
      const showing = source !== null && since > 0.12;
      paintCrt(ctx, {
        source: showing ? source : null,
        time: moving ? now / 1000 : 0,
        open: !showing || !moving ? 1 : (since - 0.12) / 0.18,
      });
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
    };
  });
</script>

<canvas class="tube" bind:this={canvas} width={CRT_W} height={CRT_H} aria-hidden="true"></canvas>

<style>
  .tube {
    display: block;
    width: 100%;
    aspect-ratio: 4 / 3;
    image-rendering: pixelated;
    background: #000;
  }
</style>
