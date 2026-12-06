<script lang="ts">
  /**
   * A rocker power switch lying sideways in a bezel, O on the left and I on the right, shaded
   * smoothly (not pixel art) so its curve reads from a distance: the pressed half sinks into shadow
   * towards the pivot, the raised half catches the light along its ridge and shows its side face.
   * A switch for assistive tech; `locked` greys it out.
   */
  let {
    on,
    label,
    hint,
    locked = false,
    toggle,
  }: { on: boolean; label: string; hint: string; locked?: boolean; toggle: () => void } = $props();

  // gradient ids must be unique per instance
  const id = `rk${Math.random().toString(36).slice(2, 8)}`;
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
  <svg viewBox="0 0 60 34" aria-hidden="true">
    <defs>
      <linearGradient id="{id}-bezel" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#6f6592" />
        <stop offset="0.5" stop-color="#3a3150" />
        <stop offset="1" stop-color="#1a1626" />
      </linearGradient>
      <!-- the raised half, seen from the front: side face, bright ridge, then the slope down -->
      <linearGradient id="{id}-up" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#2a2438" />
        <stop offset="0.12" stop-color="#3d3654" />
        <stop offset="0.22" stop-color="#d8d2ec" />
        <stop offset="0.36" stop-color="#9d96b8" />
        <stop offset="1" stop-color="#5e5878" />
      </linearGradient>
      <!-- the pressed half: in shadow, darkest at the pivot -->
      <linearGradient id="{id}-down" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#16131f" />
        <stop offset="0.6" stop-color="#2c2740" />
        <stop offset="1" stop-color="#3a3452" />
      </linearGradient>
      <!-- the cylinder's top-to-bottom sheen, over both halves -->
      <linearGradient id="{id}-sheen" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#ffffff" stop-opacity="0.28" />
        <stop offset="0.35" stop-color="#ffffff" stop-opacity="0.04" />
        <stop offset="1" stop-color="#000000" stop-opacity="0.35" />
      </linearGradient>
    </defs>
    <!-- the bezel and its dark well -->
    <rect x="0.5" y="0.5" width="59" height="33" rx="3" fill="url(#{id}-bezel)" stroke="#07050c" />
    <rect x="4" y="4" width="52" height="26" rx="1.5" fill="#05040a" />
    <!-- the rocker: drawn for off (O pressed on the left); mirrored for on -->
    <g class="tilt">
      <rect x="5" y="5" width="25" height="24" fill="url(#{id}-down)" />
      <rect
        x="30"
        y="5"
        width="25"
        height="24"
        fill="url(#{id}-up)"
        transform="translate(85 0) scale(-1 1)"
      />
      <rect x="29.5" y="5" width="1" height="24" fill="#07050c" opacity="0.8" />
    </g>
    <rect x="5" y="5" width="50" height="24" fill="url(#{id}-sheen)" />
    <!-- the marks stay in place: O left, I right -->
    <circle cx="17.5" cy="17" r="4.2" fill="none" stroke="#f2eefa" stroke-width="1.8" class="o" />
    <rect x="41.6" y="12" width="1.8" height="10" rx="0.5" fill="#f2eefa" class="i" />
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
    width: 66px;
    height: 37px;
    filter: drop-shadow(0 2px 0 rgb(0 0 0 / 60%));
  }
  /* on: the I half (right) is pressed, so the shading is mirrored */
  .tilt {
    transform-origin: 30px 17px;
    transition: transform 70ms steps(1);
  }
  .on .tilt {
    transform: scaleX(-1);
  }
  /* the mark on the pressed half sinks into the shadow */
  .on .i,
  .rocker:not(.on) .o {
    opacity: 0.55;
  }
  .name {
    font: 8px var(--font-pix);
    color: #cfc6e4;
    letter-spacing: 0.06em;
    text-align: center;
    max-width: 14ch;
  }
</style>
