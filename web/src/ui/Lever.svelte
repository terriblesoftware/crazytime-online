<script lang="ts">
  /**
   * A rocker power switch drawn after a real one (smooth shading, not pixel art), the whole thing
   * turned on its side, light and marks included: a rounded bezel with a bright rim, a dark well,
   * the rocker's face shading from its lit end to its dark end, and the raised end's lip stepping
   * out with a bright edge and a shadow under it. On: lip, O, I from left to right; off: the rocker
   * turned end for end, O, I, lip (O always on the left). A switch for assistive tech; `locked` greys it out.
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
  // in the upright drawing (top = right once turned): on, the lip is at the bottom and the marks
  // above it; off, the lip is at the top and the marks below it, still O left (lower) of I
  const iy = $derived(on ? 16.5 : 32.5);
  const oy = $derived(on ? 50 : 66);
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
  <svg viewBox="0 0 92 72" aria-hidden="true">
    <defs>
      <!-- drawn upright (72 wide, 92 tall), as in the photo: I at the top, O below, the lip at the bottom -->
      <linearGradient id="{id}-bezel" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#dcd6ec" />
        <stop offset="0.5" stop-color="#aaa2c2" />
        <stop offset="1" stop-color="#7d7598" />
      </linearGradient>
      <linearGradient id="{id}-face" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#7a7392" />
        <stop offset="0.45" stop-color="#5c5574" />
        <stop offset="1" stop-color="#3e3854" />
      </linearGradient>
      <linearGradient id="{id}-lip" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#5a5370" />
        <stop offset="0.55" stop-color="#3a344e" />
        <stop offset="1" stop-color="#2a2539" />
      </linearGradient>
      <linearGradient id="{id}-mark" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#ffffff" />
        <stop offset="1" stop-color="#cfc9e2" />
      </linearGradient>
    </defs>
    <!-- turned a quarter clockwise: the top (I) goes to the right -->
    <g transform="translate(92 0) rotate(90)">
      <!-- bezel and well -->
      <rect x="0.5" y="0.5" width="71" height="91" rx="11" fill="url(#{id}-bezel)" stroke="#2a2438" />
      <rect
        x="2.5"
        y="2.5"
        width="67"
        height="87"
        rx="9.5"
        fill="none"
        stroke="#f4f0ff"
        stroke-opacity="0.6"
      />
      <rect x="6" y="6" width="60" height="80" rx="6" fill="#1a1626" />
      <!-- the rocker; flipped end for end when off (the I end raised instead), in this drawing's own coordinates -->
      <g transform={on ? undefined : "translate(0 92) scale(1 -1)"}>
        <rect x="9" y="9" width="54" height="74" rx="4" fill="url(#{id}-face)" />
        <rect x="10" y="9.6" width="52" height="1.2" rx="0.6" fill="#b8b0d2" opacity="0.7" />
        <!-- the lip of the raised end -->
        <rect x="9" y="66" width="54" height="17" rx="3" fill="url(#{id}-lip)" />
        <rect x="9.5" y="65.4" width="53" height="1.6" fill="#a59dc2" opacity="0.85" />
        <rect x="9.5" y="67" width="53" height="1.4" fill="#000" opacity="0.25" />
        <rect x="10" y="81" width="52" height="1.4" fill="#000" opacity="0.4" />
      </g>
      <!-- the marks, O always left of I, on the face beside the lip (with a soft drop shadow) -->
      <rect x="34" y={iy + 1.1} width="4" height="19" rx="2" fill="#000" opacity="0.35" />
      <rect x="34" y={iy} width="4" height="19" rx="2" fill="url(#{id}-mark)" />
      <ellipse
        cx="36"
        cy={oy + 1}
        rx="9.5"
        ry="6.6"
        fill="none"
        stroke="#000"
        stroke-opacity="0.35"
        stroke-width="3.2"
      />
      <ellipse cx="36" cy={oy} rx="9.5" ry="6.6" fill="none" stroke="url(#{id}-mark)" stroke-width="3" />
    </g>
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
    height: 52px;
    filter: drop-shadow(0 2px 1px rgb(0 0 0 / 55%));
  }
  .name {
    font: 8px var(--font-pix);
    color: #cfc6e4;
    letter-spacing: 0.06em;
    text-align: center;
    max-width: 14ch;
  }
  :global(:root.big-text) .name {
    font-size: 11px;
    letter-spacing: 0;
  }
</style>
