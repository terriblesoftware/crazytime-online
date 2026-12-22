<script lang="ts">
  import { HAZE_MS, bayDoor } from "$theme/art/bayDoor";
  import { ABDUCTION, getSpace } from "$space/engine";
  import SpaceBackdrop from "$ui/SpaceBackdrop.svelte";

  /**
   * Joining or hosting a lobby. With the 3D space background (`abduct`), a short cutscene in first
   * person in that same space: you look up and see a flying saucer above you; its light comes on
   * and you are pulled up into it, closer and closer, until all is light. Then (or straight away,
   * with lighter backgrounds) a pair of blast doors: the lamps turn green and they are pulled apart
   * at one steady speed, onto the lobby. Click or press a key to skip. Decoration only.
   */
  let { done, abduct }: { done: () => void; abduct: boolean } = $props();

  /** `clear`: the doors are gone, the last of the haze fades over a lobby that can be used already */
  type Phase = "abduct" | "door" | "unlock" | "open" | "clear";
  // svelte-ignore state_referenced_locally (the cutscene is decided once, when it starts)
  let phase: Phase = $state(abduct ? "abduct" : "door");
  let held: HTMLElement | undefined = $state();
  const opening = $derived(["open", "clear"].includes(phase));
  const timers: ReturnType<typeof setTimeout>[] = [];
  /** how long the doors take to open: they are very heavy */
  const OPENING = 3600;

  // the doors, drawn every frame while they are there (theme/art/bayDoor.ts)
  $effect(() => {
    if (!held) return;
    const door = bayDoor();
    if (!door) {
      done();
      return;
    }
    // eslint-disable-next-line svelte/no-dom-manipulating -- the kept canvas; Svelte puts nothing in here
    held.append(door.canvas);
    let openedAt: number | null = null;
    let frame = 0;
    const draw = (now: number) => {
      if (opening) openedAt ??= now;
      const since = openedAt === null ? 0 : now - openedAt;
      door.draw(now / 1000, phase !== "door", Math.min(1, since / OPENING), Math.max(0, 1 - since / HAZE_MS));
      frame = requestAnimationFrame(draw);
    };
    door.draw(0, false, 0, 1);
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      door.canvas.remove();
    };
  });

  $effect(() => {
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
        at(aboard + settle + 700 + OPENING, () => (phase = "clear"));
        at(aboard + settle + 700 + HAZE_MS, done);
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      timers.forEach(clearTimeout);
    };
  });

  /** skip: straight to the doors opening, and then past them */
  function skip() {
    if (phase === "clear") return;
    if (phase === "open") {
      done();
      return;
    }
    timers.forEach(clearTimeout);
    if (abduct) getSpace()?.cruise();
    phase = "open";
    timers.push(setTimeout(() => (phase = "clear"), OPENING));
    timers.push(setTimeout(done, HAZE_MS));
  }
</script>

<svelte:window onkeydown={skip} />

<div
  class="arrival"
  class:aboard={phase !== "abduct"}
  class:opening
  class:clear={["clear"].includes(phase)}
  onclick={skip}
  aria-hidden="true"
>
  {#if phase === "abduct"}
    <SpaceBackdrop vignette={false} />
  {:else}
    <div class="door" bind:this={held}></div>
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

  .arrival.clear {
    pointer-events: none;
  }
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
  .door {
    position: absolute;
    inset: 0;
  }
  .door :global(canvas) {
    display: block;
    width: 100%;
    height: 100%;
    image-rendering: pixelated;
  }
</style>
