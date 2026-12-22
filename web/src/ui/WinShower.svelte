<script lang="ts">
  /** a match was won: slow rays behind the plate, and gears, clock hands and sparks raining down a while */
  const COLOURS = ["#e6c56e", "#c9a7ff", "#8ce8ff", "#f1a6d8"];
  const SHAPES = [
    "M3 0h2v1h2v2h1v2H7v2H5v1H3V7H1V5H0V3h1V1h2zM3 3v2h2V3z",
    "M3 0h2v6H3zM2 6h4v2H2z",
    "M3 0h2v3h3v2H5v3H3V5H0V3h3z",
    "M1 1h6v6H1zM3 3v2h2V3z",
  ];
  const bits = Array.from({ length: 40 }, (_, i) => ({
    x: (i * 37.7) % 100,
    delay: (i * 1.37) % 5,
    time: 3.6 + ((i * 0.73) % 2.6),
    shape: SHAPES[i % 4],
    colour: COLOURS[(i * 3) % 4],
    size: 1.2 + ((i * 7) % 3) * 0.5,
  }));
</script>

<div class="shower" aria-hidden="true">
  <div class="rays"></div>
  {#each bits as b, i (i)}
    <svg
      viewBox="0 0 8 8"
      shape-rendering="crispEdges"
      style:left="{b.x}%"
      style:width="{b.size}cqmin"
      style:animation-delay="{b.delay}s"
      style:animation-duration="{b.time}s"
    >
      <path d={b.shape} fill={b.colour} fill-rule="evenodd" />
    </svg>
  {/each}
</div>

<style>
  .shower {
    position: absolute;
    inset: 0;
    z-index: 21;
    overflow: hidden;
    pointer-events: none;
  }
  .rays {
    position: absolute;
    inset: 0;
    background: repeating-conic-gradient(rgb(160 120 255 / 24%) 0 9deg, transparent 9deg 24deg);
    mask: radial-gradient(#000 20%, transparent 62%);
    animation: spin 40s steps(240) infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(1turn);
    }
  }
  svg {
    position: absolute;
    top: -4cqmin;
    animation: fall 4s linear 3 backwards;
  }
  @keyframes fall {
    to {
      transform: translate(2cqmin, 108cqmin) rotate(500deg);
    }
  }
</style>
