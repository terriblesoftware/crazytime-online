<script lang="ts">
  /**
   * A rotary knob mounted on the panel: a printed scale around it, a ribbed cap lit from the top
   * left with an indicator line, and the level on a small readout. Turn it by dragging up/down,
   * with the mouse wheel or the arrow keys (it is a slider for assistive tech). Value 0..1.
   */
  let {
    value,
    label,
    oninput,
    onchange,
    size = 76,
  }: {
    value: number;
    label: string;
    /** px across */
    size?: number;
    oninput: (value: number) => void;
    onchange?: (value: number) => void;
  } = $props();

  const SWEEP = 270; // degrees from 0 to full
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const angle = $derived(-SWEEP / 2 + clamp(value) * SWEEP);
  const ticks = Array.from({ length: 11 }, (_, i) => -SWEEP / 2 + (i / 10) * SWEEP);

  let drag: { y: number; from: number } | null = null;

  function set(v: number, done = false) {
    const next = Math.round(clamp(v) * 100) / 100;
    if (next !== value) oninput(next);
    if (done) onchange?.(next);
  }

  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { y: e.clientY, from: value };
  }
  function move(e: PointerEvent) {
    if (!drag) return;
    // 160 px of travel turns it all the way
    set(drag.from + (drag.y - e.clientY) / 160);
  }
  function up() {
    if (!drag) return;
    drag = null;
    onchange?.(value);
  }
  function wheel(e: WheelEvent) {
    e.preventDefault();
    set(value + (e.deltaY < 0 ? 0.05 : -0.05), true);
  }
  function key(e: KeyboardEvent) {
    const step = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05 }[e.key];
    if (step !== undefined) set(value + step, true);
    else if (e.key === "Home") set(0, true);
    else if (e.key === "End") set(1, true);
    else return;
    e.preventDefault();
  }
</script>

<div class="knob">
  <div
    class="dial"
    style:width="{size}px"
    role="slider"
    tabindex="0"
    aria-label={label}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={Math.round(value * 100)}
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    onwheel={wheel}
    onkeydown={key}
  >
    <svg viewBox="0 0 64 64" shape-rendering="crispEdges" aria-hidden="true">
      <!-- the printed scale on the panel -->
      {#each ticks as tick, i (i)}
        <rect
          x="31"
          y={i % 5 === 0 ? 2 : 3}
          width="2"
          height={i % 5 === 0 ? 6 : 4}
          fill={clamp(value) * 10 >= i ? "#8ce8ff" : "#4a4068"}
          transform="rotate({tick} 32 32)"
        />
      {/each}
      <!-- the knob: a dark well, the cap's lit and shaded edge, the ribbed top -->
      <circle cx="32" cy="33.5" r="21" fill="#07050c" />
      <circle cx="32" cy="32" r="20" fill="#120e1b" />
      <circle cx="31" cy="31" r="18" fill="#6f6592" />
      <circle cx="33" cy="33" r="18" fill="#241d33" />
      <circle cx="32" cy="32" r="17" fill="#3a3150" />
      {#each Array.from({ length: 24 }, (_, i) => i * 15) as rib (rib)}
        <rect x="31.5" y="15.5" width="1" height="2" fill="#2a2238" transform="rotate({rib} 32 32)" />
      {/each}
      <circle cx="32" cy="32" r="12" fill="#2e2742" />
      <circle cx="31" cy="31" r="11" fill="#3d3454" />
      <!-- the indicator line -->
      <g transform="rotate({angle} 32 32)">
        <rect x="30.5" y="17" width="3" height="10" fill="#07050c" />
        <rect x="31" y="17" width="2" height="9" fill="#e8e2f6" />
      </g>
    </svg>
  </div>
  <span class="readout">{Math.round(value * 100)}</span>
  <span class="name">{label}</span>
</div>

<style>
  .knob {
    display: grid;
    justify-items: center;
    gap: 3px;
  }
  .dial {
    aspect-ratio: 1;
    cursor: ns-resize;
    touch-action: none;
  }
  .dial svg {
    display: block;
    width: 100%;
    height: 100%;
  }
  .dial:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  /* a tiny recessed readout */
  .readout {
    min-width: 4ch;
    padding: 1px 5px;
    background: var(--lcd);
    color: var(--seg);
    font: 16px/1 var(--font-term);
    text-align: center;
    box-shadow:
      inset 0 2px 0 #000,
      0 1px 0 #3a3150;
  }
  .name {
    font: 8px var(--font-pix);
    color: #cfc6e4;
    letter-spacing: 0.08em;
  }
  :global(:root.big-text) .name {
    font-size: 11px;
    letter-spacing: 0;
  }
</style>
