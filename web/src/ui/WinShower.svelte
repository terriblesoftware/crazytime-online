<script lang="ts">
  import { play } from "$ui/play.svelte";

  /**
   * A match was won: slow rays behind the plate and, when it has only just happened, one burst of
   * gears, clock hands and sparks out of the cup. It is over about when the new rule comes.
   */
  const COLOURS = ["#e6c56e", "#c9a7ff", "#8ce8ff", "#f1a6d8"];
  const SHAPES = [
    "M3 0h2v1h2v2h1v2H7v2H5v1H3V7H1V5H0V3h1V1h2zM3 3v2h2V3z",
    "M3 0h2v6H3zM2 6h4v2H2z",
    "M3 0h2v3h3v2H5v3H3V5H0V3h3z",
    "M1 1h6v6H1zM3 3v2h2V3z",
  ];
  /** scattered, but the same every time: 0..1 for piece `i`, another one for each `what` */
  const scatter = (i: number, what: number) => {
    const n = Math.sin(i * 12.9898 + what * 78.233) * 43758.5453;
    return n - Math.floor(n);
  };
  const bits = Array.from({ length: 44 }, (_, i) => ({
    // evenly to both sides, each as high as it happens
    x: ((i + scatter(i, 1)) / 44 - 0.5) * 104,
    up: 5 + scatter(i, 2) * 25,
    delay: scatter(i, 3) * 160,
    turn: (i % 2 ? 1 : -1) * (240 + scatter(i, 4) * 400),
    shape: SHAPES[i % 4],
    colour: COLOURS[(i * 3) % 4],
    size: 1.4 + (i % 3) * 0.55,
  }));
  // (not when the page or the look is only shown again)
  const burst = play.winnerFirst;
</script>

<div class="shower" aria-hidden="true">
  <div class="rays"></div>
  {#if burst}
    {#each bits as b, i (i)}
      <!-- sideways at one speed, and up and down as thrown: together an arc -->
      <span class="aside" style:--x={b.x} style:--wait="{b.delay}ms">
        <span class="thrown" style:--up="{-b.up}cqmin">
          <svg
            viewBox="0 0 8 8"
            shape-rendering="crispEdges"
            style:width="{b.size}cqmin"
            style:--turn="{b.turn}deg"
          >
            <path d={b.shape} fill={b.colour} fill-rule="evenodd" />
          </svg>
        </span>
      </span>
    {/each}
  {/if}
</div>

<style>
  /* all over the room (ui/Square); the rays round the plate only */
  .shower {
    position: absolute;
    inset: calc(-1 * var(--room-y)) calc(-1 * var(--room-x));
    z-index: 21;
    overflow: hidden;
    pointer-events: none;
  }
  .rays {
    position: absolute;
    inset: var(--room-y) var(--room-x);
    background: repeating-conic-gradient(rgb(160 120 255 / 24%) 0 9deg, transparent 9deg 24deg);
    mask: radial-gradient(#000 20%, transparent 62%);
    animation: spin 40s steps(240) infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(1turn);
    }
  }
  /* from behind the cup, which stands on the plate's upper edge */
  .aside {
    position: absolute;
    left: 50%;
    top: calc(33cqmin + var(--room-y));
    /* (gone before and after, also with animations off) */
    visibility: hidden;
    --time: 1900ms;
    /* the plate is down by then */
    --at: calc(180ms + var(--wait));
    animation: aside var(--time) var(--at) linear;
  }
  .thrown {
    display: block;
    animation: thrown var(--time) var(--at);
  }
  svg {
    display: block;
    translate: -50% -50%;
    animation: turn var(--time) var(--at) linear;
  }
  @keyframes aside {
    from {
      visibility: visible;
    }
    to {
      visibility: visible;
      transform: translateX(calc(var(--x) * (1cqmin + var(--room-x) / 50)));
    }
  }
  @keyframes thrown {
    from {
      animation-timing-function: cubic-bezier(0.2, 0.7, 0.5, 1);
    }
    28% {
      transform: translateY(var(--up));
      animation-timing-function: cubic-bezier(0.45, 0, 0.8, 0.7);
    }
    to {
      transform: translateY(calc(76cqmin + var(--room-y)));
    }
  }
  @keyframes turn {
    to {
      rotate: var(--turn);
    }
  }
</style>
