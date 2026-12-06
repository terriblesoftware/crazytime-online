<script lang="ts">
  /**
   * A rocker power switch laid on its side, shaped and shaded like a real one (smooth, not pixel
   * art): a rounded bezel with a light rim, a dark rocker face that is lighter at its sunken end and
   * darker towards the raised one, and the raised end's lip stepping out towards you. I on the
   * right, O on the left; pressing I sinks the right end and raises the left. A switch for
   * assistive tech; `locked` greys it out.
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
  <svg viewBox="0 0 64 46" aria-hidden="true">
    <defs>
      <!-- the bezel: a light rim catching the light from above -->
      <linearGradient id="{id}-rim" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#b9b1d2" />
        <stop offset="0.45" stop-color="#7d7499" />
        <stop offset="1" stop-color="#3c3552" />
      </linearGradient>
      <!-- the rocker's face along its length: sunken end lighter, raised end darker -->
      <linearGradient id="{id}-face" x1="1" y1="0" x2="0" y2="0">
        <stop offset="0" stop-color="#5c5574" />
        <stop offset="0.35" stop-color="#413a57" />
        <stop offset="0.8" stop-color="#2e2940" />
        <stop offset="1" stop-color="#262136" />
      </linearGradient>
      <!-- the raised lip: its top edge catches the light, then it falls into shadow -->
      <linearGradient id="{id}-lip" x1="1" y1="0" x2="0" y2="0">
        <stop offset="0" stop-color="#7b739a" />
        <stop offset="0.18" stop-color="#4b4462" />
        <stop offset="1" stop-color="#211c30" />
      </linearGradient>
      <!-- the face is slightly curved across: lighter in the middle band -->
      <linearGradient id="{id}-across" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#000" stop-opacity="0.3" />
        <stop offset="0.3" stop-color="#fff" stop-opacity="0.06" />
        <stop offset="0.55" stop-color="#fff" stop-opacity="0.1" />
        <stop offset="1" stop-color="#000" stop-opacity="0.35" />
      </linearGradient>
    </defs>
    <!-- the bezel, its rim and the dark gap round the rocker -->
    <rect x="0.5" y="0.5" width="63" height="45" rx="8" fill="url(#{id}-rim)" stroke="#120e1b" />
    <rect x="3" y="3" width="58" height="40" rx="6" fill="#0c0913" />
    <!-- the rocker, drawn for on (right end sunk, left end raised); mirrored for off -->
    <g class="tilt">
      <rect x="5" y="5" width="54" height="36" rx="4" fill="url(#{id}-face)" />
      <!-- the lip stepping out at the raised end -->
      <rect x="5" y="5" width="11" height="36" rx="3" fill="url(#{id}-lip)" />
      <rect x="15.4" y="6" width="1" height="34" fill="#9a92ba" opacity="0.55" />
      <rect x="16.4" y="6" width="1.5" height="34" fill="#000" opacity="0.35" />
      <!-- a faint highlight along the sunken end's edge -->
      <rect x="57" y="7" width="1" height="32" fill="#c9c2e2" opacity="0.25" />
    </g>
    <rect x="5" y="5" width="54" height="36" rx="4" fill="url(#{id}-across)" />
    <!-- the marks, upright: O on the left, I on the right -->
    <ellipse
      class="o"
      cx="27"
      cy="23"
      rx="5.6"
      ry="4.6"
      fill="none"
      stroke="#000"
      stroke-opacity="0.5"
      stroke-width="2.2"
      transform="translate(0 0.8)"
    />
    <ellipse class="o" cx="27" cy="23" rx="5.6" ry="4.6" fill="none" stroke="#e9e5f5" stroke-width="2" />
    <rect class="i" x="45.6" y="16.8" width="2.4" height="13" rx="1" fill="#000" opacity="0.5" />
    <rect class="i" x="45.6" y="16" width="2.4" height="13" rx="1" fill="#e9e5f5" />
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
    width: 64px;
    height: 46px;
    filter: drop-shadow(0 2px 1px rgb(0 0 0 / 55%));
  }
  /* off: the O end (left) is sunk instead, so the rocker's shading is mirrored */
  .tilt {
    transform-origin: 32px 23px;
    transform: scaleX(-1);
    transition: transform 70ms steps(1);
  }
  .on .tilt {
    transform: none;
  }
  .name {
    font: 8px var(--font-pix);
    color: #cfc6e4;
    letter-spacing: 0.06em;
    text-align: center;
    max-width: 14ch;
  }
</style>
