<script lang="ts">
  import { t } from "$i18n/en";
  import type { BotSkill } from "$protocol/generated/BotSkill";

  /** the sign for one side of how well a bot plays: a bullseye (accuracy) or a lightning bolt (speed) */
  let { side }: { side: keyof BotSkill } = $props();
</script>

<svg viewBox="0 0 9 9" shape-rendering="crispEdges" aria-hidden="true">
  <title>{t.lobby.skills[side]}: {t.lobby.skillHints[side]}</title>
  {#if side === "accuracy"}
    <path
      d="M3 0h3v1H3zM3 8h3v1H3zM0 3h1v3H0zM8 3h1v3H8zM1 1h2v1H2v1H1zM6 1h2v2H7V2H6zM1 6h1v1h1v1H1zM7 6h1v2H6V7h1zM3 3h3v3H3z"
    />
  {:else}
    <path d="M5 0h2v1H6v1H5v1h2v1H6v1H5v1H4v1H3v1H2V7h1V6h1V5H2V4h1V3h1V1h1z" />
  {/if}
</svg>

<style>
  svg {
    width: 9px;
    height: 9px;
    fill: #8d83a8;
  }
</style>
