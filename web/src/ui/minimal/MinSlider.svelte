<script lang="ts">
  /**
   * A slider like the volume on Android: the filled part, a thin tall bar with a gap on either side,
   * and the empty part with a dot at its end; at its lowest nothing is filled. What it is at stands
   * above it (`shown`), and `marks` below it if it has any.
   */
  let {
    label,
    shown,
    name,
    value,
    min = 0,
    max = 1,
    step,
    marks,
    input,
    change,
    key,
  }: {
    label: string;
    shown: string;
    /** what it is called when read out, if more than its label */
    name?: string;
    value: number;
    min?: number;
    max?: number;
    step: number;
    marks?: readonly string[];
    /** while it moves; says where the bar goes, if elsewhere */
    input?: (value: number) => number | undefined;
    /** once it is let go */
    change?: () => void;
    /** a key of its own; true if that did something */
    key?: (key: string) => boolean;
  } = $props();
</script>

<label class="slider" style:--v={(value - min) / (max - min)}>
  <span>{label}</span><b>{shown}</b>
  <span class="track" aria-hidden="true"><i></i><i></i></span>
  <input
    type="range"
    {min}
    {max}
    {step}
    {value}
    aria-label={name}
    aria-valuetext={shown}
    oninput={(e) => {
      const to = input?.(Number(e.currentTarget.value));
      if (to !== undefined) e.currentTarget.value = String(to);
    }}
    onchange={() => change?.()}
    onkeydown={(e) => {
      if (key?.(e.key)) e.preventDefault();
    }}
  />
  {#if marks}
    <span class="marks" aria-hidden="true">
      {#each marks as mark (mark)}<span>{mark}</span>{/each}
    </span>
  {/if}
</label>

<style>
  .slider {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 5px 8px;
    font: 500 16px/1.2 var(--m-font);
  }
  .slider b {
    font-variant-numeric: tabular-nums;
    color: var(--m-muted);
  }
  /* the input over the track is only the bar */
  .track,
  .slider input {
    grid-area: 2 / 1 / 3 / -1;
    height: 40px;
  }
  .track {
    --bar-w: 4px;
    --gap: 5px;
    --at: calc((100% - var(--bar-w)) * var(--v));
    position: relative;
  }
  .track i {
    position: absolute;
    top: 6px;
    bottom: 6px;
    overflow: hidden;
  }
  .track i:first-child {
    left: 0;
    width: max(0px, var(--at) - var(--gap));
    border-radius: 10px 3px 3px 10px;
    background: var(--m-accent);
  }
  .track i:last-child {
    left: min(100%, var(--at) + var(--bar-w) + var(--gap));
    right: 0;
    border-radius: 3px 10px 10px 3px;
    background: var(--m-raised);
  }
  .track i:last-child::after {
    content: "";
    position: absolute;
    top: calc(50% - 2.5px);
    right: 11px;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--m-accent);
  }
  .slider input {
    position: relative;
    appearance: none;
    width: 100%;
    margin: 0;
    border-radius: 10px;
    background: none;
    cursor: grab;
  }
  .slider input:focus-visible {
    outline: 2px solid var(--m-text);
    outline-offset: 2px;
  }
  .slider input::-webkit-slider-thumb {
    appearance: none;
    width: 4px;
    height: 40px;
    border-radius: 2px;
    background: var(--m-accent);
  }
  .slider input::-moz-range-thumb {
    width: 4px;
    height: 40px;
    border: 0;
    border-radius: 2px;
    background: var(--m-accent);
  }
  .slider input::-moz-range-track {
    background: none;
  }
  /* each centred under the place of the bar it stands for */
  .marks {
    grid-column: 1 / -1;
    display: flex;
    justify-content: space-between;
    margin-top: -2px;
    font-size: 12px;
    color: var(--m-muted);
  }
  .marks span {
    display: grid;
    justify-items: center;
    width: 4px;
  }
</style>
