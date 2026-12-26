<script lang="ts" generics="T extends string">
  import PixelText from "$ui/PixelText.svelte";

  /**
   * A slide switch lying sideways: a recessed slot with a ribbed slider cap that snaps to one of
   * the positions, their marks printed above it. With `pick` it can be moved (click a position,
   * drag the cap, arrow keys); without, it only shows the value. `names` are read out and shown on
   * hover; `marks` are printed (not with `scale` off: the one above it has them). `slim`: a lower slot.
   * `locked`: why it cannot be moved for now; it lies there dimmed.
   */
  let {
    value,
    options,
    marks,
    names,
    pick,
    label,
    cell = 13,
    scale = true,
    slim = false,
    locked,
  }: {
    value: T;
    options: readonly T[];
    marks: readonly string[];
    names?: readonly string[];
    pick?: (value: T) => void;
    label: string;
    cell?: number;
    scale?: boolean;
    slim?: boolean;
    locked?: string | undefined;
  } = $props();

  const index = $derived(Math.max(0, options.indexOf(value)));
  const name = $derived(names?.[index] ?? value);
  let slot: HTMLElement | undefined = $state();
  let dragging = false;

  function choose(i: number) {
    const next = options[Math.max(0, Math.min(options.length - 1, i))];
    if (pick && !locked && next && next !== value) pick(next);
  }
  /** the position under a pointer, from where it is along the slot */
  function at(clientX: number): number {
    const box = slot?.getBoundingClientRect();
    if (!box) return index;
    return Math.floor(((clientX - box.left) / box.width) * options.length);
  }
  function down(e: PointerEvent) {
    e.stopPropagation();
    if (!pick || locked || e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragging = true;
    choose(at(e.clientX));
  }
  function move(e: PointerEvent) {
    if (dragging) choose(at(e.clientX));
  }
  function up() {
    dragging = false;
  }
  function key(e: KeyboardEvent) {
    if (!pick) return;
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    choose(index + step);
  }
</script>

<span
  class="switch"
  style:--cell="{cell}px"
  style:--n={options.length}
  class:live={pick !== undefined && !locked}
  class:locked
  class:slim
  role="slider"
  tabindex={pick ? 0 : -1}
  aria-label={label}
  aria-readonly={!pick}
  aria-disabled={locked !== undefined}
  aria-valuemin={1}
  aria-valuemax={options.length}
  aria-valuenow={index + 1}
  aria-valuetext={name}
  title={locked ?? name}
  onkeydown={key}
  onclick={(e) => {
    e.stopPropagation();
  }}
>
  {#if scale}
    <span class="scale" aria-hidden="true">
      {#each options as l, i (l)}<span class:on={i === index && !slim}>
          <PixelText text={marks[i] ?? String(i + 1)} />
        </span>{/each}
    </span>
  {/if}
  <span
    class="slot"
    bind:this={slot}
    aria-hidden="true"
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
  >
    <span class="cap" style:--at={index}></span>
  </span>
</span>

<style>
  .switch {
    display: inline-grid;
    gap: 2px;
    justify-items: start;
  }
  .switch.live {
    cursor: pointer;
  }
  .switch.locked {
    opacity: 0.4;
  }
  .switch:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  /* the printed positions */
  .scale {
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
  /* a recessed slot in the panel, the slider cap in it */
  .slot {
    position: relative;
    width: calc(var(--cell) * var(--n) + 6px);
    height: 14px;
    background: #05040a;
    border: 2px solid #07050c;
    box-shadow:
      inset 0 2px 0 #000,
      0 1px 0 #3a3150,
      0 -1px 0 #120e1b;
    touch-action: none;
  }
  /* a ribbed metal cap, lit from the top left, sitting at its position */
  .cap {
    position: absolute;
    top: 0;
    left: calc(1px + var(--at) * var(--cell));
    width: calc(var(--cell) + 2px);
    height: 10px;
    background:
      repeating-linear-gradient(90deg, transparent 0 3px, rgb(0 0 0 / 35%) 3px 4px) 3px 2px / calc(100% - 6px)
        calc(100% - 4px) no-repeat,
      #b4adc8;
    border: 1px solid #07050c;
    box-shadow:
      inset 1px 1px 0 #ebe6f6,
      inset -1px -1px 0 #5d5675;
    transition: left 80ms steps(2);
  }
  .slim .slot {
    height: 11px;
  }
  .slim .cap {
    height: 7px;
  }
</style>
