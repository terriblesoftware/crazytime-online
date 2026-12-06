<script lang="ts">
  import { DOOR_SEAM, paintBayDoor } from "$theme/art/bayDoor";
  import { UFO_EMITTER, UFO_H, UFO_W, paintUfo } from "$theme/art/ufo";
  import { ABDUCTION, abductionScene, paintAbduction } from "$theme/art/abduction";

  /**
   * Joining or hosting a lobby: a short cutscene in first person. You look up into space and see
   * a flying saucer above you; its light comes on and you are pulled up into it, closer and
   * closer, until all is light. Aboard, a heavy bay door's lights turn green and it slides open,
   * slowly and evenly from the middle, onto the lobby. Click or press a key to skip. Decoration only.
   */
  let { done }: { done: () => void } = $props();

  type Phase = "abduct" | "door" | "unlock" | "open";
  let phase: Phase = $state("abduct");
  let view: HTMLCanvasElement | undefined = $state();
  let door: string | null = $state(null);
  const timers: ReturnType<typeof setTimeout>[] = [];

  const seam = DOOR_SEAM.map(([x, y]) => `${String(x * 100)}% ${String(y * 100)}%`);
  const leftClip = `polygon(0 0, ${seam.join(", ")}, 0 100%)`;
  const rightClip = `polygon(${[...seam].reverse().join(", ")}, 100% 0, 100% 100%)`;

  $effect(() => {
    // the door at a quarter of the screen's size, scaled up with hard pixels
    door = paintBayDoor(Math.ceil(innerWidth / 4), Math.ceil(innerHeight / 4)).toDataURL();
    const at = (ms: number, next: () => void) => timers.push(setTimeout(next, ms));
    at(ABDUCTION.OUT, () => (phase = "door"));
    at(3050, () => (phase = "unlock"));
    at(3350, () => (phase = "open"));
    at(5050, done);
    return () => {
      timers.forEach(clearTimeout);
    };
  });

  // the first-person view: a little 3D scene drawn every frame at a third of the screen's size
  $effect(() => {
    const canvas = view;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const scale = 3;
    canvas.width = Math.ceil(innerWidth / scale);
    canvas.height = Math.ceil(innerHeight / scale);
    const scene = abductionScene();
    const saucer = paintUfo();
    const emitter = { x: UFO_EMITTER.x / UFO_W, y: UFO_EMITTER.y / UFO_H };
    const start = performance.now();
    let frame = requestAnimationFrame(function draw(now) {
      paintAbduction(ctx, canvas.width, canvas.height, now - start, scene, saucer, emitter);
      frame = requestAnimationFrame(draw);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  });

  /** skip: straight to the doors opening */
  function skip() {
    if (phase === "open") return;
    timers.forEach(clearTimeout);
    phase = "open";
    timers.push(setTimeout(done, 1700));
  }
</script>

<svelte:window onkeydown={skip} />

<div
  class="arrival"
  class:aboard={phase !== "abduct"}
  class:opening={phase === "open"}
  onclick={skip}
  aria-hidden="true"
>
  {#if phase === "abduct"}
    <canvas class="view" bind:this={view}></canvas>
  {:else if door}
    <div class="half left" style:clip-path={leftClip} style:background-image="url({door})"></div>
    <div class="half right" style:clip-path={rightClip} style:background-image="url({door})"></div>
    <div class="frame">
      <span class="bar top">
        <b class="light" class:go={phase !== "door"}></b><b class="light wide" class:go={phase !== "door"}
        ></b><b class="light" class:go={phase !== "door"}></b>
      </span>
      <span class="pillar left"></span>
      <span class="pillar right"></span>
      <span class="bar sill"></span>
    </div>
  {/if}
</div>

<style>
  .arrival {
    position: fixed;
    inset: 0;
    z-index: 200;
    overflow: hidden;
    background: #05040a;
    animation: in 160ms steps(3);
    cursor: pointer;
  }
  .arrival.aboard {
    background: transparent;
  }
  @keyframes in {
    from {
      opacity: 0;
    }
  }

  /* ---------------------------------------------------------------- the abduction */
  .view {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    image-rendering: pixelated;
  }

  /* ---------------------------------------------------------------- the bay door */
  .half {
    position: absolute;
    inset: 0;
    background-size: 100% 100%;
    image-rendering: pixelated;
    /* slow and even: heavy doors on a motor */
    transition: transform 1600ms linear;
  }
  /* the halves slide apart from the middle, the frame fades out behind them */
  .opening .half.left {
    transform: translateX(-56%);
  }
  .opening .half.right {
    transform: translateX(56%);
  }
  .opening .frame {
    opacity: 0;
  }
  .frame {
    position: absolute;
    inset: 0;
    pointer-events: none;
    transition: opacity 400ms steps(4) 1200ms;
  }
  .bar,
  .pillar {
    position: absolute;
    background: var(--noise), #3a3352;
    background-blend-mode: overlay, normal;
    border: 3px solid #07050c;
    box-shadow:
      inset 3px 3px 0 #5d5478,
      inset -3px -3px 0 #1a1626;
  }
  .bar.top {
    inset: 0 0 auto;
    height: 34px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0 40px;
  }
  .bar.sill {
    inset: auto 0 0;
    height: 26px;
    background:
      repeating-linear-gradient(-45deg, #e6c35c 0 12px, #15101f 12px 24px) 50% 50% / 60% 12px no-repeat,
      #3a3352;
  }
  .pillar {
    top: 0;
    bottom: 0;
    width: 30px;
    background:
      repeating-linear-gradient(#07050c 0 3px, #4a4266 3px 6px) 50% 50% / 12px 90px no-repeat,
      #3a3352;
  }
  .pillar.left {
    left: 0;
  }
  .pillar.right {
    right: 0;
  }
  /* status lights: red while locked, green as it unlocks */
  .light {
    width: 22px;
    height: 12px;
    border: 3px solid #07050c;
    background: #e2463b;
    box-shadow: 0 0 10px 2px rgb(226 70 59 / 60%);
  }
  .light.wide {
    width: 56px;
  }
  .light.go {
    background: #6dff7a;
    box-shadow: 0 0 10px 2px rgb(109 255 122 / 60%);
  }
</style>
