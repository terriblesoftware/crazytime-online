<script lang="ts">
  /**
   * A sideways toggle switch on a small plate: a chrome bat on a knurled mounting nut, thrown right
   * for on (the LED in the plate's corner lights) and left for off, with OFF and ON engraved at the
   * ends. A switch for assistive tech; `locked` greys it out.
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
  <span class="plate" aria-hidden="true">
    <span class="led"></span>
    <span class="mark off">OFF</span>
    <svg viewBox="0 0 44 22" shape-rendering="crispEdges">
      <!-- the bat's shadow on the plate -->
      <g class="bat">
        <polygon points="22,13 39,11 41,13 41,16 39,17 22,15" fill="#05040a" opacity="0.5" />
      </g>
      <!-- the knurled mounting nut -->
      <circle cx="22" cy="11" r="8" fill="#07050c" />
      <circle cx="22" cy="11" r="7" fill="#5d5675" />
      <circle cx="21" cy="10" r="6" fill="#b4adc8" />
      <circle cx="22" cy="11" r="5.5" fill="#8c86a0" />
      {#each [0, 45, 90, 135] as a (a)}
        <rect x="21.5" y="4.5" width="1" height="13" fill="#6f6888" transform="rotate({a} 22 11)" />
      {/each}
      <circle cx="22" cy="11" r="3.2" fill="#3a3450" />
      <!-- the chrome bat, thrown right (on) or left (off) -->
      <g class="bat">
        <polygon points="22,9 37,8 37,14 22,13" fill="#07050c" />
        <polygon points="22,10 37,9 37,13 22,12" fill="#9a93b0" />
        <rect x="23" y="10" width="13" height="1" fill="#efeaf8" />
        <circle cx="38" cy="11" r="4" fill="#07050c" />
        <circle cx="38" cy="11" r="3" fill="#b4adc8" />
        <rect x="36" y="9" width="2" height="2" fill="#ffffff" />
      </g>
    </svg>
    <span class="mark onmark">ON</span>
  </span>
  <span class="name">{label}</span>
</button>

<style>
  .lever {
    display: grid;
    justify-items: center;
    gap: 5px;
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
  /* a small engraved plate in the panel */
  .plate {
    position: relative;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 5px 6px 4px;
    background: var(--noise), #2e2742;
    background-blend-mode: overlay, normal;
    border: 2px solid #07050c;
    box-shadow:
      inset 2px 2px 0 #4c4268,
      inset -2px -2px 0 #16111f,
      0 2px 0 #07050c;
  }
  .plate svg {
    width: 52px;
    height: 26px;
  }
  /* the throw: the bat swings over the nut to the other side */
  .bat {
    transform-origin: 22px 11px;
    transform: scaleX(-1);
    transition: transform 90ms steps(2);
  }
  .on .bat {
    transform: none;
  }
  .mark {
    font: 6px var(--font-pix);
    color: #5b5172;
  }
  .on .onmark,
  .lever:not(.on) .off {
    color: #cfc6e4;
  }
  /* an LED in the plate's corner, lit green when on */
  .led {
    position: absolute;
    top: 3px;
    right: 3px;
    width: 6px;
    height: 6px;
    border: 1px solid #07050c;
    background: #1d2a1f;
  }
  .on .led {
    background: #6dff7a;
    box-shadow: 0 0 5px 1px rgb(109 255 122 / 55%);
  }
  .name {
    font: 8px var(--font-pix);
    color: #cfc6e4;
    letter-spacing: 0.06em;
    text-align: center;
    max-width: 14ch;
  }
</style>
