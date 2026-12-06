<script lang="ts">
  /**
   * A toggle lever on a small plate with an LED beside it: the bat handle points up for on (the LED
   * lights) and down for off. A switch for assistive tech; `locked` greys it out.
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
  class="lever"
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
  <span class="unit" aria-hidden="true">
    <span class="led"></span>
    <span class="plate">
      <span class="mark top">ON</span>
      <svg viewBox="0 0 20 34" shape-rendering="crispEdges">
        <!-- the mounting nut -->
        <rect x="4" y="13" width="12" height="8" fill="#07050c" />
        <rect x="5" y="14" width="10" height="6" fill="#8c86a0" />
        <rect x="5" y="14" width="10" height="2" fill="#c9c3d4" />
        <rect x="5" y="18" width="10" height="2" fill="#4a4556" />
        <!-- the bat handle, up or down -->
        <g class="bat">
          <rect x="8" y="2" width="4" height="15" fill="#07050c" />
          <rect x="9" y="3" width="2" height="13" fill="#d8d2e8" />
          <rect x="7" y="1" width="6" height="4" fill="#07050c" />
          <rect x="8" y="2" width="4" height="2" fill="#f2eefa" />
        </g>
      </svg>
      <span class="mark bottom">OFF</span>
    </span>
  </span>
  <span class="name">{label}</span>
</button>

<style>
  .lever {
    display: grid;
    justify-items: center;
    gap: 4px;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    cursor: pointer;
  }
  .lever.locked {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .unit {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  /* an LED in a bezel: lit green when on */
  .led {
    width: 9px;
    height: 9px;
    border: 2px solid #07050c;
    background: #1d2a1f;
    box-shadow: inset 1px 1px 0 rgb(255 255 255 / 12%);
  }
  .on .led {
    background: #6dff7a;
    box-shadow:
      inset 1px 1px 0 #d6ffd9,
      0 0 6px 1px rgb(109 255 122 / 55%);
  }
  .plate {
    display: grid;
    justify-items: center;
    padding: 2px 5px;
    background: #15101f;
    border: 2px solid #07050c;
    box-shadow:
      inset 2px 2px 0 #000,
      0 2px 0 #3a3150;
  }
  .plate svg {
    width: 20px;
    height: 34px;
  }
  /* the handle flips down for off */
  .bat {
    transform-origin: 10px 17px;
    transform: scaleY(-1);
    transition: transform 90ms steps(2);
  }
  .on .bat {
    transform: none;
  }
  .mark {
    font: 6px var(--font-pix);
    color: #5b5172;
  }
  .on .mark.top,
  .lever:not(.on) .mark.bottom {
    color: #cfc6e4;
  }
  .name {
    font: 8px var(--font-pix);
    color: #cfc6e4;
    letter-spacing: 0.06em;
    text-align: center;
    max-width: 12ch;
  }
</style>
