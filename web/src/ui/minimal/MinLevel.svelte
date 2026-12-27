<script lang="ts">
  import type { BotLevel } from "$protocol/generated/BotLevel";
  import { LEVEL_MARKS, botLevel, levelAt, levelByKey, placeOf } from "$ui/botLevels";
  import MinSlider from "$ui/minimal/MinSlider.svelte";

  /** a bot's level (or one side of it) on a slider: 1.0 to 5.0 in halves, and ∞ at its end; picked when let go */
  let {
    label,
    name,
    level,
    pick,
  }: { label: string; name: string; level: BotLevel; pick: (level: BotLevel) => void } = $props();

  /** where it is being dragged to */
  let held: BotLevel | null = $state(null);
  const shown = $derived(held ?? level);
</script>

<MinSlider
  {label}
  {name}
  shown={botLevel(shown)}
  value={placeOf(shown)}
  min={1}
  max={LEVEL_MARKS.length}
  step={0.5}
  marks={LEVEL_MARKS}
  input={(place: number) => {
    held = levelAt(place);
    return placeOf(held);
  }}
  change={() => {
    if (held !== null && held !== level) pick(held);
    held = null;
  }}
  key={(key: string) => {
    const next = levelByKey(level, key);
    if (next !== null && next !== level) pick(next);
    return next !== null;
  }}
/>
