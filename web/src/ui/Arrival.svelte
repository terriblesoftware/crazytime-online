<script lang="ts">
  import { untrack } from "svelte";
  import { session } from "$app/session.svelte";
  import { HAZE_MS, bayDoor } from "$theme/art/bayDoor";
  import { patientStep } from "$lib/patience";
  import { getSpace } from "$space/engine";
  import SpaceBackdrop from "$ui/SpaceBackdrop.svelte";
  import { tutorial } from "$ui/tutorial/tutorial.svelte";
  import { warmUpNow } from "$ui/warmUp";

  /**
   * Joining or hosting a lobby. First the game screen is made under it (`build`), while you fly on
   * through space (or stand before the shut door). With the 3D space background (`abduct`) a short
   * cutscene in first person in that same space follows: you look up and see a flying saucer above
   * you; its light comes on and you are pulled up into it, closer and closer, until all is light. Then
   * (or straight away, with lighter backgrounds) a pair of blast doors: the lamps turn green and
   * they are pulled apart at one steady speed, onto the lobby. Click or press a key to skip.
   * Decoration only. Its time counts drawn frames, not the clock on the wall: when the computer is
   * held up it waits, and skips nothing (lib/patience). The tutorial's robot, if it is there, goes first.
   */
  let {
    build,
    open,
    done,
    abduct,
  }: {
    build: () => void;
    /** the doors are gone: the lobby can be used */
    open: () => void;
    done: () => void;
    abduct: boolean;
  } = $props();

  /** `clear`: the doors are gone, the last of the haze fades over a lobby that can be used already */
  type Phase = "abduct" | "door" | "unlock" | "open" | "clear";
  // svelte-ignore state_referenced_locally (the cutscene is decided once, when it starts)
  let phase: Phase = $state(abduct ? "abduct" : "door");
  let held: HTMLElement | undefined = $state();
  const opening = $derived(["open", "clear"].includes(phase));
  /** how long the doors take to open: they are very heavy */
  const OPENING = 3600;
  /** how long they stay shut: after the abduction the light fades off them first */
  // svelte-ignore state_referenced_locally (as above)
  const OPEN_AT = abduct ? 1400 : 700;
  const UNLOCK_AT = OPEN_AT - 300;

  /** it does not wait longer than this for everything to be ready, ms */
  const PATIENCE = 4000;
  /** ready: this many frames in a row came in time */
  const SMOOTH_FRAMES = 6;
  const IN_TIME = 45;

  /** everything is ready: the door's time may run */
  let ready = $state(false);
  let gone = false;

  /** a computer too slow to ever be smooth, or a picture that never comes, does not hold it up forever */
  async function prepare(): Promise<void> {
    const patience = new Promise<void>((resolve) => setTimeout(resolve, PATIENCE));
    // (seen before the page stands still for a moment)
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    if (gone) return;
    await Promise.race([warmUpNow(), patience]);
    build();
    await Promise.race([smooth(), patience]);
  }
  function smooth(): Promise<void> {
    return new Promise((resolve) => {
      let last = performance.now();
      let run = -1; // (the first frame is the one that builds the screen)
      const frame = () => {
        const now = performance.now();
        run = now - last < IN_TIME ? run + 1 : 0;
        last = now;
        if (run >= SMOOTH_FRAMES) resolve();
        else requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  }

  $effect(() => {
    void prepare().then(() => {
      if (gone || ready) return;
      const space = abduct ? getSpace() : null;
      if (!space) {
        phase = "door";
        if (tutorial.boarding) tutorial.boarding = "doors";
        ready = true;
        return;
      }
      space.abduct(
        () => {
          if (gone || phase !== "abduct") return;
          phase = "door";
          ready = true;
          space.cruise(); // behind the door, the ship flies on
        },
        () => tutorial.boarding !== null,
      );
    });
    return () => {
      gone = true;
      tutorial.boarding = null;
    };
  });

  // the doors, drawn every frame while they are there (theme/art/bayDoor.ts)
  /** how long they have been there, ms */
  let t = 0;
  const step = patientStep(50, 1200);
  $effect(() => {
    if (!held) return;
    const door = bayDoor();
    if (!door) {
      build();
      done();
      return;
    }
    // eslint-disable-next-line svelte/no-dom-manipulating -- the kept canvas; Svelte puts nothing in here
    held.append(door.canvas);
    let frame = 0;
    let last: number | null = null;
    const draw = (now: number) => {
      if (ready && !tutorial.boarding && last !== null) t += step(now - last);
      last = now;
      const since = Math.max(0, t - OPEN_AT);
      if (since >= HAZE_MS) {
        done();
        return;
      }
      if (since >= OPENING && phase !== "clear") open();
      phase = since >= OPENING ? "clear" : since > 0 ? "open" : t >= UNLOCK_AT ? "unlock" : "door";
      door.draw(now / 1000, phase !== "door", Math.min(1, since / OPENING), 1 - since / HAZE_MS);
      frame = requestAnimationFrame(draw);
    };
    door.draw(0, false, 0, 1);
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      door.canvas.remove();
    };
  });

  // the settings may change under it: without animations there is no arrival, and without the 3D space
  // nobody comes to take you
  $effect(() => {
    const { animations, backdrop } = session.settings;
    untrack(() => {
      if (!animations) {
        build();
        open();
        done();
      } else if (phase === "abduct" && backdrop !== "space") skip();
    });
  });

  /** skip: straight to the doors opening, and then past them */
  function skip() {
    if (phase === "clear") return;
    if (phase === "open") {
      done();
      return;
    }
    build();
    if (abduct) getSpace()?.cruise();
    tutorial.boarding = null;
    ready = true;
    t = OPEN_AT + 1;
    phase = "open";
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
    <SpaceBackdrop vignette={false} front />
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
