<script lang="ts">
  import { DOOR_SEAM, bayDoorUrl } from "$theme/art/bayDoor";
  import { ABDUCTION, getSpace } from "$space/engine";
  import SpaceBackdrop from "$ui/SpaceBackdrop.svelte";

  /**
   * Joining or hosting a lobby. With the 3D space background (`abduct`), a short cutscene in first
   * person in that same space: you look up and see a flying saucer above you; its light comes on
   * and you are pulled up into it, closer and closer, until all is light. Then (or straight away,
   * with lighter backgrounds) a heavy bay door's lights turn green and it slides open, slowly and
   * evenly from the middle, onto the lobby. Click or press a key to skip. Decoration only.
   */
  let { done, abduct }: { done: () => void; abduct: boolean } = $props();

  type Phase = "abduct" | "door" | "unlock" | "open";
  // svelte-ignore state_referenced_locally (the cutscene is decided once, when it starts)
  let phase: Phase = $state(abduct ? "abduct" : "door");
  let door: string | null = $state(null);
  const timers: ReturnType<typeof setTimeout>[] = [];

  const seam = DOOR_SEAM.map(([x, y]) => `${String(x * 100)}% ${String(y * 100)}%`);
  const leftClip = `polygon(0 0, ${seam.join(", ")}, 0 100%)`;
  const rightClip = `polygon(${[...seam].reverse().join(", ")}, 100% 0, 100% 100%)`;

  $effect(() => {
    // the door at a third of the screen's size, scaled up with hard pixels
    door = bayDoorUrl(Math.ceil(innerWidth / 3), Math.ceil(innerHeight / 3));
    const at = (ms: number, next: () => void) => timers.push(setTimeout(next, ms));
    const space = abduct ? getSpace() : null;
    const aboard = space ? ABDUCTION.pullTo : 0;
    // the screen behind is built in this same moment (a heavy first frame); start the clock on
    // the first frame drawn after that, so the cutscene plays smoothly from its very start
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        space?.abduct();
        at(aboard, () => {
          phase = "door";
          space?.cruise(); // behind the door, the ship flies on
        });
        // after the abduction the light fades off the door first
        const settle = space ? 700 : 0;
        at(aboard + settle + 400, () => (phase = "unlock"));
        at(aboard + settle + 700, () => (phase = "open"));
        at(aboard + settle + 2400, done);
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      timers.forEach(clearTimeout);
    };
  });

  /** skip: straight to the doors opening */
  function skip() {
    if (phase === "open") return;
    timers.forEach(clearTimeout);
    if (abduct) getSpace()?.cruise();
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
    <SpaceBackdrop vignette={false} />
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
  {#if abduct && phase !== "abduct"}
    <!-- the beam's white light, fading off the door -->
    <div class="whiteout"></div>
  {/if}
</div>

<style>
  .arrival {
    position: fixed;
    inset: 0;
    z-index: 200;
    overflow: hidden;
    background: #05040a;
    cursor: pointer;
  }
  .arrival.aboard {
    background: transparent;
  }

  /* ---------------------------------------------------------------- the abduction */

  /* ---------------------------------------------------------------- the bay door */
  .whiteout {
    position: absolute;
    inset: 0;
    background: rgb(242 250 255);
    pointer-events: none;
    animation: whiteout 900ms ease-out forwards;
  }
  @keyframes whiteout {
    to {
      opacity: 0;
    }
  }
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
