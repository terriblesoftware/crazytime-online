<script lang="ts">
  /**
   * A rocker power switch in a recessed bezel, I at the top and O at the bottom: the pressed half
   * sits low and in shadow, the other stands proud with a lit edge, so the rocker itself shows
   * whether it is on. A switch for assistive tech; `locked` greys it out.
   */
  let {
    on,
    label,
    hint,
    locked = false,
    toggle,
  }: { on: boolean; label: string; hint: string; locked?: boolean; toggle: () => void } = $props();
</script>

<button
  class="rocker"
  class:on
  class:locked
  role="switch"
  aria-checked={on}
  aria-disabled={locked}
  title={hint}
  onclick={() => {
    if (!locked) toggle();
  }}
>
  <svg viewBox="0 0 26 36" shape-rendering="crispEdges" aria-hidden="true">
    <!-- the bezel and the recess it sits in -->
    <rect x="0" y="0" width="26" height="36" fill="#07050c" />
    <rect x="1" y="1" width="24" height="34" fill="#3a3150" />
    <rect x="1" y="1" width="24" height="1" fill="#6f6592" />
    <rect x="3" y="3" width="20" height="30" fill="#05040a" />
    <!-- the rocker, tilted so the top half (I) is pressed; flipped below for off -->
    <g class="tilt">
      <!-- pressed half: low, in shadow -->
      <rect x="4" y="4" width="18" height="13" fill="#2a2433" />
      <rect x="4" y="4" width="18" height="2" fill="#16121d" />
      <!-- raised half: lit top edge, face, thick front edge -->
      <rect x="4" y="17" width="18" height="1" fill="#c9c3d4" />
      <rect x="4" y="18" width="18" height="10" fill="#6a6386" />
      <rect x="4" y="18" width="1" height="10" fill="#8c86a0" />
      <rect x="21" y="18" width="1" height="10" fill="#4a4460" />
      <rect x="4" y="28" width="18" height="4" fill="#3a3450" />
      <rect x="4" y="31" width="18" height="1" fill="#1d1928" />
    </g>
    <!-- the marks: I on top, O below, always in their places -->
    <rect x="12" y="7" width="2" height="7" fill="#e8e2f6" class="i" />
    <rect x="11" y="20" width="4" height="1" fill="#e8e2f6" class="o" />
    <rect x="11" y="25" width="4" height="1" fill="#e8e2f6" class="o" />
    <rect x="10" y="21" width="1" height="4" fill="#e8e2f6" class="o" />
    <rect x="15" y="21" width="1" height="4" fill="#e8e2f6" class="o" />
  </svg>
  <span class="name">{label}</span>
</button>

<style>
  .rocker {
    display: grid;
    justify-items: center;
    gap: 5px;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    cursor: pointer;
  }
  .rocker.locked {
    opacity: 0.5;
    cursor: not-allowed;
  }
  svg {
    width: 34px;
    height: 47px;
  }
  /* off: the bottom half (O) is pressed instead */
  .tilt {
    transform-origin: 13px 18px;
    transform: scaleY(-1);
  }
  .on .tilt {
    transform: none;
  }
  /* the mark on the pressed half sinks into the shadow a little */
  .on .i,
  .rocker:not(.on) .o {
    opacity: 0.7;
  }
  .name {
    font: 8px var(--font-pix);
    color: #cfc6e4;
    letter-spacing: 0.06em;
    text-align: center;
    max-width: 14ch;
  }
</style>
