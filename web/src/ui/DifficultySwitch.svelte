<script lang="ts">
  import { BOT_LEVELS } from "$ui/panel.svelte";
  import type { BotDifficulty } from "$protocol/generated/BotDifficulty";
  import SlideSwitch from "$ui/SlideSwitch.svelte";

  /** A bot's difficulty on a four-position sideways slide switch, 1-4 (rookie to ace). */
  let { level, pick, label }: { level: BotDifficulty; pick?: (level: BotDifficulty) => void; label: string } =
    $props();
</script>

<SlideSwitch value={level} options={BOT_LEVELS} marks={["1", "2", "3", "4"]} {pick} {label} />
