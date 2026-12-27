<script lang="ts">
  import { t } from "$i18n/en";
  import { BOT_SKILLS, showApart } from "$ui/panel.svelte";
  import type { BotLevel } from "$protocol/generated/BotLevel";
  import type { BotSkill } from "$protocol/generated/BotSkill";
  import BotSkillMark from "$ui/BotSkillMark.svelte";
  import LevelFader from "$ui/LevelFader.svelte";
  import { reading } from "$ui/reading.svelte";

  /**
   * How well a bot plays, 1.0 to 5.0 and ∞, on a small fader. One fader sets its accuracy and its
   * speed together; set apart (advanced, or a bot whose two differ) it is two under one printed
   * scale, a bullseye and a lightning bolt beside them.
   */
  let { skill, pick, name }: { skill: BotSkill; pick?: (skill: BotSkill) => void; name: string } = $props();

  const cell = $derived(reading.bigText ? 13 : 12);
</script>

{#if showApart(skill)}
  <span class="two">
    {#each BOT_SKILLS as side, i (side)}
      <span class="mark"><BotSkillMark {side} /></span>
      <LevelFader
        value={skill[side]}
        pick={pick && ((level: BotLevel) => pick({ ...skill, [side]: level }))}
        label={`${t.lobby.botLevel(name)}, ${t.lobby.skills[side]}`}
        scale={i === 0}
        slim
        {cell}
      />
    {/each}
  </span>
{:else}
  <LevelFader
    value={skill.speed}
    pick={pick && ((level: BotLevel) => pick({ accuracy: level, speed: level }))}
    label={t.lobby.botLevel(name)}
    {cell}
  />
{/if}

<style>
  .two {
    display: grid;
    grid-template-columns: 9px auto;
    gap: 2px 3px;
    align-items: end;
  }
  .mark {
    display: grid;
    margin-bottom: 1px;
  }
</style>
