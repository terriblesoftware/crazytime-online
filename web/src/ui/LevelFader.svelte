<script lang="ts">
  import type { BotLevel } from "$protocol/generated/BotLevel";
  import { LEVEL_MARKS, botLevel, levelAt, levelByKey, placeOf } from "$ui/botLevels";
  import PixelText from "$ui/PixelText.svelte";

  /**
   * A small fader for a bot's level: a cap that glides along a slot, the marks printed above it (a
   * click on one sets it exactly), and the level in a little display beside it. With `pick` it can be
   * moved (drag, click, arrow keys); it is picked when let go. Without, it only shows the level.
   * `scale` off: no marks, the one above it has them. `slim`: a lower slot.
   */
  let {
    value,
    pick,
    label,
    cell = 12,
    scale = true,
    slim = false,
  }: {
    value: BotLevel;
    pick?: ((level: BotLevel) => void) | undefined;
    label: string;
    cell?: number;
    scale?: boolean;
    slim?: boolean;
  } = $props();

  let slot: HTMLElement | undefined = $state();
  /** where it is being dragged to */
  let held: BotLevel | null = $state(null);
  const shown = $derived(held ?? value);

  function choose(level: BotLevel) {
    if (level !== value) pick?.(level);
  }
  /** the level under a pointer, from where it is along the slot */
  function under(e: PointerEvent): BotLevel {
    const box = slot?.getBoundingClientRect();
    return box ? levelAt(((e.clientX - box.left) / box.width) * LEVEL_MARKS.length + 0.5) : value;
  }
  function down(e: PointerEvent) {
    e.stopPropagation();
    if (!pick || e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    held = under(e);
  }
  function move(e: PointerEvent) {
    if (held !== null) held = under(e);
  }
  function up() {
    if (held !== null) choose(held);
    held = null;
  }
  function key(e: KeyboardEvent) {
    const next = pick && levelByKey(value, e.key);
    if (next === undefined || next === null) return;
    e.preventDefault();
    e.stopPropagation();
    choose(next);
  }
</script>

<span
  class="fader"
  style:--cell="{cell}px"
  style:--n={LEVEL_MARKS.length}
  class:live={pick !== undefined}
  class:slim
  role="slider"
  tabindex={pick ? 0 : -1}
  aria-label={label}
  aria-readonly={!pick}
  aria-valuemin={1}
  aria-valuemax={LEVEL_MARKS.length}
  aria-valuenow={placeOf(shown)}
  aria-valuetext={botLevel(shown)}
  onkeydown={key}
  onclick={(e) => {
    e.stopPropagation();
  }}
>
  {#if scale}
    <span class="scale" aria-hidden="true">
      {#each LEVEL_MARKS as mark, i (mark)}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <span
          class:on={placeOf(shown) === i + 1 && !slim}
          onpointerdown={() => {
            choose(levelAt(i + 1));
          }}
        >
          <PixelText text={mark} />
        </span>
      {/each}
    </span>
  {/if}
  <span
    class="slot"
    bind:this={slot}
    aria-hidden="true"
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={() => (held = null)}
  >
    <span class="cap" class:held={held !== null} style:--at={placeOf(shown) - 1}></span>
  </span>
  <span class="display" aria-hidden="true"><PixelText text={botLevel(shown)} /></span>
</span>

<style>
  .fader {
    display: inline-grid;
    grid-template-columns: auto auto;
    gap: 2px 3px;
    justify-items: start;
  }
  .fader.live {
    cursor: pointer;
  }
  .fader:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .scale {
    grid-column: 1;
    display: grid;
    grid-template-columns: repeat(var(--n), var(--cell));
    padding: 0 3px;
    font: 7px var(--font-pix);
    color: var(--print-dim);
    text-align: center;
  }
  :global(:root.big-text) .scale {
    font-size: 10px;
  }
  .scale .on {
    color: var(--star);
  }
  /* a recessed slot in the panel, the cap in it */
  .slot,
  .display {
    height: 14px;
    background: #05040a;
    border: 2px solid #07050c;
    box-shadow:
      inset 0 2px 0 #000,
      0 1px 0 #3a3150,
      0 -1px 0 #120e1b;
  }
  .slot {
    grid-column: 1;
    position: relative;
    width: calc(var(--cell) * var(--n) + 6px);
    touch-action: none;
  }
  /* a metal cap lit from the top left, with a line across that says where it is */
  .cap {
    position: absolute;
    top: 0;
    left: calc(1px + (var(--at) + 0.5) * var(--cell) - 4px);
    width: 9px;
    height: 10px;
    background: linear-gradient(90deg, #b4adc8 0 4px, #1a1424 4px 5px, #b4adc8 5px);
    border: 1px solid #07050c;
    background-origin: border-box;
    box-shadow:
      inset 1px 1px 0 #ebe6f6,
      inset -1px -1px 0 #5d5675;
    transition: left 80ms linear;
  }
  .cap.held {
    transition: none;
  }
  /* always as wide, whatever the level */
  .display {
    display: grid;
    place-items: center;
    width: 24px;
    font: 8px/1 var(--font-pix);
    color: var(--star);
  }
  :global(:root.big-text) .display {
    width: 30px;
    font-size: 10px;
  }
  .slim .slot,
  .slim .display {
    height: 11px;
  }
  .slim .cap {
    height: 7px;
  }
  :global(:root.big-text) .slim .slot,
  :global(:root.big-text) .slim .display {
    height: 14px;
  }
  :global(:root.big-text) .slim .cap {
    height: 10px;
  }
</style>
