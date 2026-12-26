<script lang="ts">
  import { t } from "$i18n/en";
  import { BOT_LEVELS, BOT_SKILLS, botLevel, showApart } from "$ui/panel.svelte";
  import type { BotLevel } from "$protocol/generated/BotLevel";
  import type { BotSkill } from "$protocol/generated/BotSkill";
  import BotSkillMark from "$ui/BotSkillMark.svelte";
  import { reading } from "$ui/reading.svelte";
  import SlideSwitch from "$ui/SlideSwitch.svelte";

  /**
   * How well a bot plays, 1-4 and ∞, on a five-position sideways slide switch. One switch sets its
   * accuracy and its speed together; set apart (advanced, or a bot whose two differ) it is two under
   * one printed scale, a bullseye and a lightning bolt beside them.
   */
  let { skill, pick, name }: { skill: BotSkill; pick?: (skill: BotSkill) => void; name: string } = $props();

  const marks = BOT_LEVELS.map(botLevel);
  const names = marks.map(t.lobby.level);
</script>

{#if showApart(skill)}
  <span class="two">
    {#each BOT_SKILLS as side, i (side)}
      {@const label = `${t.lobby.botLevel(name)}, ${t.lobby.skills[side]}`}
      <span class="mark"><BotSkillMark {side} /></span>
      <SlideSwitch
        value={skill[side]}
        options={BOT_LEVELS}
        {marks}
        names={marks.map((m) => `${t.lobby.skills[side]} ${m}`)}
        pick={pick && ((level: BotLevel) => pick({ ...skill, [side]: level }))}
        {label}
        scale={i === 0}
        slim
        cell={reading.bigText ? 15 : 12}
      />
    {/each}
  </span>
{:else}
  <SlideSwitch
    value={skill.speed}
    options={BOT_LEVELS}
    {marks}
    {names}
    pick={pick && ((level: BotLevel) => pick({ accuracy: level, speed: level }))}
    label={t.lobby.botLevel(name)}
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
