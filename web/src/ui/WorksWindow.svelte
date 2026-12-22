<script lang="ts">
  import { session } from "$app/session.svelte";
  import { CLOCKWORK_SIZE, drawClockwork } from "$space/clockwork";
  import { paintGrime } from "$theme/art/wall";

  /**
   * A window in the side panel, onto the machinery behind it: clockwork behind a pane of dirty glass,
   * seen from straight in front. Only to look at. It shows when the wall has room for it, and holds
   * still where the 3D space does.
   */
  const live = $derived(session.settings.animations && session.settings.backdrop === "space");
  let works: HTMLCanvasElement | undefined = $state();

  $effect(() => {
    const canvas = works;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) return;
    let drawn = false;
    const draw = () => {
      // no room for it: nothing to draw
      if (canvas.clientWidth === 0 || (drawn && !live)) return;
      const picture = drawClockwork(performance.now() / 1000);
      if (picture) g.drawImage(picture, 0, 0);
      drawn = true;
    };
    draw();
    // a few steps a second, like a movement ticking
    const timer = setInterval(draw, 100);
    return () => {
      clearInterval(timer);
    };
  });
  function grime(canvas: HTMLCanvasElement) {
    const g = canvas.getContext("2d");
    if (g) paintGrime(g, canvas.width);
  }
</script>

<div class="port" aria-hidden="true">
  <div class="hole">
    <canvas bind:this={works} width={CLOCKWORK_SIZE} height={CLOCKWORK_SIZE}></canvas>
    <canvas use:grime width={CLOCKWORK_SIZE} height={CLOCKWORK_SIZE}></canvas>
    <i class="sheen"></i>
    <i class="shade"></i>
  </div>
  {#each { length: 8 }, i (i)}<b style:rotate="{i * 45 + 22}deg"></b>{/each}
</div>

<style>
  .port {
    --d: min(262px, 100cqw - 24px, 100cqh - 44px);
    display: none;
    pointer-events: none;
    position: absolute;
    left: 50%;
    bottom: 26px;
    width: var(--d);
    height: var(--d);
    margin-left: calc(var(--d) / -2);
    padding: 22px;
    border-radius: 50%;
    background:
      var(--scratches) 0 0 / 144px 144px,
      linear-gradient(135deg, #7d7597, #4a4364 45%, #2b2440);
    box-shadow:
      0 0 0 3px #07050c,
      inset 3px 3px 0 #a69ec0,
      inset -3px -3px 0 #1c1730,
      0 7px 0 3px rgb(0 0 0 / 35%);
  }
  @container (min-height: 224px) {
    .port {
      display: block;
    }
  }
  .hole {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    border-radius: 50%;
    box-shadow:
      0 0 0 3px #07050c,
      0 0 0 5px #2b2440,
      1px 1px 0 6px #a69ec0;
  }
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    image-rendering: pixelated;
  }
  /* the room, faintly, in the glass */
  .sheen {
    position: absolute;
    inset: -20px;
    background: linear-gradient(
      125deg,
      transparent 27%,
      rgb(200 190 255 / 7%) 27% 36%,
      transparent 36% 40%,
      rgb(200 190 255 / 4%) 40% 43%,
      transparent 43%
    );
  }
  /* the ring stands proud of the glass and shades it */
  .shade {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    box-shadow: inset 4px 5px 5px rgb(0 0 0 / 50%);
  }
  b {
    position: absolute;
    left: calc(50% - 6px);
    top: 5px;
    width: 12px;
    height: 12px;
    background: var(--screw-b) center / contain;
    transform-origin: 6px calc(var(--d) / 2 - 5px);
  }
</style>
