<script lang="ts">
  import { session } from "$app/session.svelte";
  import { t } from "$i18n/en";
  import { VERSION } from "$lib/version";
  import { BAY_H, BAY_W, PIPE, paintBay } from "$theme/art/wall";
  import Engraved from "$ui/Engraved.svelte";
  import { LEAVE_MS, RETURN_MS, SCREW_IN_MS, SCREW_MS, serviceBay } from "$ui/serviceBay.svelte";

  /**
   * A panel in the sidebar's wall that nothing says can be opened: a seam and four small screws. They
   * do come out, though, and there is a service bay behind it, with the version and a link to the source
   * code milled into its biggest pipe. Its room in the lobby tab is always there (ui/Sidebar.svelte).
   */
  const SOURCE = "https://github.com/terriblesoftware/crazytime-online";
  const CORNERS = ["tl", "tr", "bl", "br"] as const;
  /** each screw stopped turning somewhere else */
  const SLOTS = [12, 71, 48, 105];
  const loose = $derived(serviceBay.panel === "loose");
  const open = $derived(serviceBay.panel !== "held" && !loose);
  let bay: HTMLCanvasElement | undefined = $state();

  $effect(() => {
    const g = open ? bay?.getContext("2d") : null;
    if (!g) return;
    const draw = () => {
      paintBay(g, performance.now() / 1000);
    };
    draw();
    if (!session.settings.animations) return;
    const timer = setInterval(draw, 100);
    return () => {
      clearInterval(timer);
    };
  });
</script>

<div
  class="place {serviceBay.panel}"
  style:--turn="{SCREW_MS}ms"
  style:--turn-in="{SCREW_IN_MS}ms"
  style:--leave="{LEAVE_MS}ms"
  style:--return="{RETURN_MS}ms"
  style:--pipe-y={PIPE.y}
  style:--pipe-h={PIPE.h}
  style:--collar={PIPE.collar}
>
  <div class="opening">
    <div class="bay">
      <canvas bind:this={bay} width={BAY_W} height={BAY_H}></canvas>
      <span class="words"><Engraved text={t.sidebar.bay.version(VERSION)} /></span>
      <a class="words" href={SOURCE} target="_blank" rel="noopener noreferrer">
        <Engraved text={t.sidebar.bay.source} arrow />
      </a>
    </div>
  </div>
  {#each CORNERS as corner (corner)}<span class="hole {corner}"></span>{/each}
  <button
    class="plate"
    disabled={serviceBay.panel !== "off" && !loose}
    aria-label={loose ? t.sidebar.bay.takeOff : t.sidebar.bay.putBack}
    onclick={() => {
      if (loose) serviceBay.takeOff();
      else serviceBay.putBack();
    }}
  >
    {#each CORNERS as corner, i (corner)}{#if serviceBay.screws[i] !== "in"}<span class="hole {corner}"
        ></span>{/if}{/each}
  </button>
  {#each CORNERS as corner, i (corner)}
    <button
      class="screw {corner} {serviceBay.screws[i]}"
      aria-label={t.sidebar.bay.screw}
      disabled={serviceBay.screws[i] !== "in"}
      onclick={() => {
        serviceBay.unscrew(i);
      }}
    >
      <i style:--from="{SLOTS[i]}deg"></i>
    </button>
  {/each}
</div>

<style>
  .place {
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 12px;
    height: 180px;
  }
  /* cut out of the wall: you see its thickness below and to the right */
  .opening {
    position: absolute;
    inset: 12px;
    overflow: hidden;
    border: 2px solid #07050c;
    border-radius: 4px;
    box-shadow: 2px 2px 0 #2b2342;
  }
  /* two of the panel's pixels to one of its own, whatever the sidebar's width */
  .bay {
    position: absolute;
    right: -2px;
    top: 0;
    width: 240px;
    height: 152px;
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
    image-rendering: pixelated;
  }
  .words {
    position: absolute;
    left: 51px;
    top: calc(var(--pipe-y) * 2px);
    display: grid;
    align-items: center;
    height: calc(var(--pipe-h) * 2px);
  }
  a.words {
    left: calc(var(--collar) * 2px + 25px);
    outline: none;
  }
  a.words:hover,
  a.words:focus-visible {
    --floor: #ffe7bd;
  }
  .opening::after {
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
    box-shadow:
      inset -3px -3px 0 #2d2546,
      inset 8px 10px 10px rgb(0 0 0 / 50%);
  }
  .held .opening,
  .loose .opening {
    visibility: hidden;
  }
  /* part of the wall: only its seam shows, until it is out of its slot */
  .plate {
    --seam: inset 0 0 0 2px #130e20;
    --loose: var(--seam), inset 2px 2px 0 2px #2f2648, 0 0 0 2px #0b0813, 5px 8px 0 2px rgb(0 0 0 / 35%);
    position: absolute;
    inset: 0;
    padding: 0;
    border: 0;
    background: #1d1630;
    border-radius: 7px;
    box-shadow:
      var(--seam),
      1px 1px 0 #261e3c;
  }
  /* no screws left: it looks the same, and a click takes it off */
  .loose .plate {
    cursor: pointer;
  }
  /* down there its top edge stays in sight */
  .leaving .plate,
  .off .plate {
    transform: translateY(calc(100% - 4px));
    box-shadow: var(--loose);
  }
  .leaving .plate {
    animation: off var(--leave) backwards;
  }
  .off .plate {
    cursor: pointer;
  }
  .off .plate:hover {
    transform: translateY(calc(100% - 10px));
  }
  .plate:focus-visible {
    outline: 2px solid var(--accent);
  }
  /* out of its slot, towards you; then straight down */
  @keyframes off {
    0% {
      transform: none;
      box-shadow: var(--seam);
      animation-timing-function: cubic-bezier(0.2, 0.8, 0.4, 1);
    }
    30%,
    42% {
      transform: scale(1.035);
      box-shadow: var(--loose);
      animation-timing-function: cubic-bezier(0.55, 0, 0.5, 1);
    }
  }
  .returning .plate {
    animation: back var(--return);
  }
  @keyframes back {
    0% {
      transform: translateY(calc(100% - 4px));
      box-shadow: var(--loose);
      animation-timing-function: cubic-bezier(0.4, 0, 0.3, 1);
    }
    75% {
      transform: scale(1.035);
      box-shadow: var(--loose);
    }
  }
  .tl {
    --x: 14px;
    --y: 14px;
  }
  .tr {
    --x: calc(100% - 14px);
    --y: 14px;
  }
  .bl {
    --x: 14px;
    --y: calc(100% - 14px);
  }
  .br {
    --x: calc(100% - 14px);
    --y: calc(100% - 14px);
  }
  .screw {
    position: absolute;
    left: calc(var(--x) - 12px);
    top: calc(var(--y) - 12px);
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    background: none;
    border: 0;
    cursor: pointer;
  }
  .screw:disabled {
    cursor: default;
  }
  .screw:focus-visible {
    outline: 2px solid var(--accent);
  }
  .screw.out {
    display: none;
  }
  /* what it leaves: a hole in the panel, and a threaded one in the wall behind it */
  .plate .hole {
    width: 8px;
    height: 8px;
    margin: -1px;
    background: #07050c;
    box-shadow:
      inset 1px 1px 0 #000,
      0 0 0 1px #130e20,
      1px 2px 0 1px #2e2547;
  }
  .hole {
    position: absolute;
    left: calc(var(--x) - 3px);
    top: calc(var(--y) - 3px);
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #08060e;
    box-shadow: 1px 1px 0 #2e2547;
  }
  .screw i {
    display: block;
    width: 10px;
    height: 10px;
    filter: brightness(0.62);
    background: var(--screw-a) center / contain;
    image-rendering: pixelated;
    rotate: var(--from);
  }
  .in:hover i {
    filter: brightness(0.9);
  }
  .turning {
    z-index: 2;
    pointer-events: none;
  }
  .turning i {
    animation: unscrew var(--turn) forwards;
  }
  @keyframes unscrew {
    0% {
      animation-timing-function: ease-in;
    }
    60% {
      transform: rotate(-900deg) scale(1.6);
      filter: drop-shadow(3px 6px 0 rgb(0 0 0 / 45%));
      animation-timing-function: cubic-bezier(0.5, 0, 1, 0.7);
    }
    100% {
      transform: translateY(420px) rotate(-1100deg) scale(1.6);
    }
  }
  .screw.returning i {
    animation: screw var(--turn-in) ease-out backwards;
  }
  @keyframes screw {
    from {
      transform: rotate(-720deg) scale(1.6);
      opacity: 0;
    }
    20% {
      opacity: 1;
    }
  }
</style>
