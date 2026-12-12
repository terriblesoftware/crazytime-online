<script lang="ts">
  import { t } from "$i18n/en";
  import { BOT_LEVELS, botLevel } from "$ui/panel.svelte";
  import type { BotDifficulty } from "$protocol/generated/BotDifficulty";
  import SlideSwitch from "$ui/SlideSwitch.svelte";

  /** A bot's difficulty on a four-position sideways slide switch, 1-4 (easiest to hardest). */
  let { level, pick, label }: { level: BotDifficulty; pick?: (level: BotDifficulty) => void; label: string } =
    $props();
</script>

<SlideSwitch
  value={level}
  options={BOT_LEVELS}
  marks={BOT_LEVELS.map((d) => String(botLevel(d)))}
  names={BOT_LEVELS.map((d) => t.lobby.difficulty(botLevel(d)))}
  {pick}
  {label}
/>
