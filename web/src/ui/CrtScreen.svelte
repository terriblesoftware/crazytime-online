<script lang="ts">
  import { session } from "$app/session.svelte";
  import {
    BEAM_OFF,
    BEAM_OFF_S,
    BEAM_ON,
    CRT_H,
    CRT_W,
    beamAt,
    paintCrt,
    paintRuleCard,
    readSource,
  } from "$theme/art/crt";
  import { drawScannedExtra } from "$theme/art/scans";

  /**
   * The CRT tube on the rules wall: switched off (dark glass) while the reader is empty; a card
   * going in switches it on and shows the matching red effect card (the rule's "then"); taking it
   * out shuts it down. Swapping one card for another keeps it on. Always the same size.
   */
  let { thenText }: { thenText: string | null } = $props();

  let canvas: HTMLCanvasElement | undefined = $state();
  let on = false;
  let switchedAt = -1e9;
  let source: ImageData | null = null;

  $effect(() => {
    const text = thenText;
    const wasOn = on;
    on = text !== null;
    if (on !== wasOn) switchedAt = performance.now();
    // switching off keeps the last picture for the shutdown
    if (text === null) return;
    let cancelled = false;
    void document.fonts.load("20px Tiny5").then(() => {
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
    let darkPainted = false;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 33) return;
      last = now;
      const since = (now - switchedAt) / 1000;
      // a dark tube needs painting only once
      const dark = !on && (since > BEAM_OFF_S || !moving);
      if (dark && darkPainted) return;
      darkPainted = dark;
      const beam = moving ? beamAt(on, since) : on ? BEAM_ON : BEAM_OFF;
      paintCrt(ctx, { source, beam, time: moving ? now / 1000 : 0 });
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
    background: #000;
  }
</style>
