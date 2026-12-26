<script lang="ts">
  import { untrack } from "svelte";
  import { session } from "$app/session.svelte";
  import { t } from "$i18n/en";
  import { KeyHatch } from "$space/keyHatch";
  import { hatch } from "$ui/hatch/hatch.svelte";
  import Piles from "$ui/hatch/Piles.svelte";
  import { zoom } from "$ui/zoom.svelte";

  /**
   * The hatch in the rules wall, where the host makes rules of cards they pick. A click on the keyhole: the
   * key goes in and turns, and nothing else moves. Then the hatch swings open and the screen moves in
   * with it, until the cabinet behind it (Piles.svelte) and the ADD RULE bar under it fill the
   * screen. All of it is a function of one time `T`, at constant speeds, so leaving is the same
   * film backwards.
   */
  let { plate, host }: { plate: HTMLElement; host: boolean } = $props();
  /** the whole app is what moves */
  const screen = $derived(plate.closest<HTMLElement>(".app"));
  const END = 1200;
  let T = $state(0);
  let way = 0;
  let last = 0;
  const part = (from: number, to: number) => Math.max(0, Math.min(1, (T - from) / (to - from)));

  const insert = $derived(part(0, 230));
  const turn = $derived(part(280, 540));
  const open = $derived(part(580, END));
  const there = $derived(T >= END);

  let w = $state(0);
  let h = $state(0);
  $effect(() => {
    const watch = new ResizeObserver(() => {
      w = plate.offsetWidth;
      h = plate.offsetHeight;
      untrack(follow);
    });
    watch.observe(plate);
    return () => {
      watch.disconnect();
    };
  });

  /** where the plate is on the screen while nothing is zoomed */
  let home = $state.raw({ x: 0, y: 0 });
  let size = $state.raw({ w: 0, h: 0 });
  function measure() {
    if (!screen) return;
    const kept = screen.style.transform;
    screen.style.transform = "none";
    const r = plate.getBoundingClientRect();
    home = { x: r.left, y: r.top };
    size = { w: innerWidth, h: innerHeight };
    screen.style.transform = kept;
  }
  /**
   * the window's size changed: in there, the view follows at once. While it is shut nothing shows, so
   * measuring (a layout of the whole page) and drawing the model ahead wait until the size has settled
   */
  function follow() {
    if (T > 0) measure();
  }
  $effect(() => {
    if (model && zoom.settled > 0) untrack(measure);
  });
  /** the camera: every step the same factor, so it moves in evenly */
  const shot = $derived.by(() => {
    const k = zoom.value;
    // the hatch, the ADD RULE bar under it, and a little wall round them
    const box = { x: home.x, y: home.y - 5 * k, w: w * k, h: (h + 5 + 8 + 18 + 9) * k };
    const full = Math.min(size.h / box.h, (size.w * 0.94) / box.w);
    const s = full ** open;
    const far = full === 1 ? 0 : (s - 1) / (full - 1);
    return {
      s,
      x: (size.w / 2 - (box.x + box.w / 2) * full) * far,
      y: (size.h / 2 - (box.y + box.h / 2) * full) * far,
    };
  });
  $effect(() => {
    if (!screen) return;
    if (open === 0) {
      screen.style.transform = screen.style.willChange = "";
      return;
    }
    // (the app's own pixels are zoomed: ui/zoom)
    const [x, y] = [shot.x / zoom.value, shot.y / zoom.value];
    screen.style.transformOrigin = "0 0";
    screen.style.transform = `translate(${String(x)}px, ${String(y)}px) scale(${String(shot.s)})`;
    screen.style.willChange = there ? "" : "transform";
  });

  // while it moves, a 3D model of door, lock and key stands in for the wall's own hatch
  let model: KeyHatch | null = $state.raw(null);
  /** the size changed (the window being dragged): the next model waits until it has settled */
  let resized = false;
  $effect(() => {
    if (!host || !w || !h) return;
    let made: KeyHatch | null = null;
    let left = false;
    const noise = new Image();
    noise.src = getComputedStyle(plate).getPropertyValue("--noise").trim().slice(5, -2);
    const settled = new Promise((resolve) => setTimeout(resolve, resized ? 250 : 0));
    resized = true;
    void Promise.all([noise.decode(), settled]).then(() => {
      if (left) return;
      try {
        made = new KeyHatch(w, h, noise);
      } catch {
        return; // no WebGL: the hatch is simply gone while the screen moves in
      }
      made.canvas.style.cssText = "position:fixed;inset:0;z-index:50;pointer-events:none;visibility:hidden";
      document.body.append(made.canvas);
      model = made;
    });
    return () => {
      left = true;
      made?.canvas.remove();
      made?.dispose();
      model = null;
    };
  });
  $effect(() => {
    // at rest the wall's own door is there; the model is drawn once ahead, so opening does not stall
    plate.style.visibility = T === 0 ? "" : "hidden";
    if (!model || size.w === 0) return;
    model.canvas.style.visibility = T === 0 ? "hidden" : "visible";
    // (shut: drawn again only when it was measured, not on every step of the window's edge)
    const from = home;
    const { s, x, y } = T === 0 ? untrack(() => shot) : shot;
    const k = T === 0 ? untrack(() => zoom.value) : zoom.value;
    const view = {
      width: size.w,
      height: size.h,
      x: x + s * from.x,
      y: y + s * from.y,
      scale: s * k,
    };
    model.draw(view, { insert, turn, open });
  });

  function run(now: number) {
    const before = T;
    T = Math.max(0, Math.min(END, T + way * Math.max(0, Math.min(50, now - last))));
    last = now;
    for (const [at, sound] of [
      [1, "ratchet"],
      [280, "ratchet"],
      [560, "clunk"],
      [1190, "clunk"],
    ] as const)
      if (way > 0 ? before < at && T >= at : before >= at && T < at) session.sfx(sound);
    // (a frame's time can lie just before the click that asked for it: then nothing has moved yet)
    if (way > 0 ? T < END : T > 0) requestAnimationFrame(run);
    else way = 0;
  }
  function go(to: 1 | -1) {
    if (to > 0 && !host) {
      session.sfx("deny");
      return;
    }
    if (to > 0 && T === 0) measure();
    const idle = way === 0;
    way = to > 0 ? 1 : -1.3;
    if (!session.settings.animations) {
      T = to > 0 ? END : 0;
      way = 0;
      return;
    }
    if (!idle) return;
    last = performance.now();
    requestAnimationFrame(run);
  }

  $effect(() => {
    hatch.open = T > 0;
  });
  $effect(() => {
    // somebody else is the host now
    if (host) return;
    untrack(() => {
      if (T > 0) go(-1);
    });
  });

  $effect(() => {
    // while you are in there, a click anywhere outside takes you back out, and the game keys rest
    const click = (event: MouseEvent) => {
      if (T === 0) return;
      const target = event.target as HTMLElement;
      if (target.closest(".cabinet-in")) return;
      // (the wall's own: it adds the picked cards while the hatch is open)
      if (there && target.closest(".dispenser .bar")) return;
      event.stopPropagation();
      event.preventDefault();
      go(-1);
    };
    const key = (event: KeyboardEvent) => {
      if (T === 0) return;
      if (event.key === "Escape") go(-1);
      if (!event.key.startsWith("Arrow") && event.key !== "Enter" && event.key !== "Tab")
        event.stopPropagation();
    };
    addEventListener("click", click, true);
    addEventListener("keydown", key, true);
    addEventListener("resize", follow);
    const app = screen;
    return () => {
      removeEventListener("click", click, true);
      removeEventListener("keydown", key, true);
      removeEventListener("resize", follow);
      if (app) app.style.transform = app.style.willChange = "";
      hatch.reset();
    };
  });

  /** the cabinet is laid out 1000 wide and shown at the hatch's size */
  const k = $derived((w - 8) / 1000);
</script>

<div class="hatch" data-moving={(T > 0 && !there) || undefined} style:width="{w}px" style:height="{h}px">
  <!-- made ahead, so opening does not stall -->
  {#if host && w > 0}
    <div
      class="cabinet-in"
      data-tutorial="cards"
      class:there
      style:visibility={T > 560 ? "visible" : "hidden"}
    >
      <div class="scaled" style:width="1000px" style:height="{(h - 8) / k}px" style:transform="scale({k})">
        <Piles height={(h - 8) / k} />
        <button
          class="out"
          data-tutorial="cards-close"
          aria-label={t.rules.hatch.leave}
          onclick={() => {
            go(-1);
          }}
        >
          ×
        </button>
      </div>
    </div>
  {/if}
  {#if T > 0}<span class="rim"></span>{/if}

  {#if T === 0}
    <button
      class="door"
      data-tutorial="own-rule"
      aria-label={t.rules.hatch.open}
      title={host ? t.rules.hatch.open : t.rules.hostOnly}
      onclick={() => {
        go(1);
      }}
    ></button>
  {/if}
</div>

<style>
  .hatch {
    position: absolute;
    left: 0;
    top: 0;
    z-index: 8;
  }
  .cabinet-in {
    position: absolute;
    inset: 4px;
    overflow: hidden;
    background: #07050c;
    pointer-events: none;
  }
  .there {
    pointer-events: auto;
  }
  .scaled {
    position: absolute;
    left: 0;
    top: 0;
    transform-origin: 0 0;
    overflow: hidden;
  }
  /* the wall's thickness round the opening */
  .rim {
    position: absolute;
    inset: 0;
    pointer-events: none;
    border: 2px solid #07050c;
    outline: 2px solid #0d0a15;
    box-shadow:
      inset 0 0 0 2px #171124,
      inset 2px 3px 5px 1px rgb(0 0 0 / 70%),
      inset -2.4px -2.4px 0 1px #3d3454;
  }
  .door {
    position: absolute;
    inset: 0;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    outline: none;
  }
  .door:focus-visible {
    box-shadow: 0 0 0 3px var(--accent);
  }
  .out {
    position: absolute;
    right: 14px;
    top: 12px;
    z-index: 300;
    width: 52px;
    height: 42px;
    border: 4px solid #07050c;
    background: #8c86a0;
    color: #241d30;
    font: 700 22px/1 sans-serif;
    box-shadow:
      inset 0 3px 0 #c9c3d4,
      inset 0 -3px 0 #4a4556;
    cursor: pointer;
  }
</style>
