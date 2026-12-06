<script lang="ts">
  import type { BotDifficulty } from "$protocol/generated/BotDifficulty";
  import SlideSwitch from "$ui/SlideSwitch.svelte";

  /** A bot's difficulty on a four-position sideways slide switch, 1-4 (rookie to ace). */
  let { level, pick, label }: { level: BotDifficulty; pick?: (level: BotDifficulty) => void; label: string } =
    $props();

  const LEVELS: readonly BotDifficulty[] = ["Rookie", "Casual", "Sharp", "Ace"];
</script>

<SlideSwitch value={level} options={LEVELS} marks={["1", "2", "3", "4"]} {pick} {label} />
