<script lang="ts">
  import type { JudgeRound } from "$protocol/generated/judge/JudgeRound";
  import { j } from "$i18n/judge";
  import RuleCard from "./RuleCard.svelte";

  /**
   * The round's rules as their cards, when over then, always in the same place. Lit: behind what was
   * expected at the step shown. Pointing at one shows it large.
   */
  let { round, at }: { round: JudgeRound; at: number } = $props();
  const causes = $derived((round.steps[at - 1]?.board ?? round.start).causes);
  const lit = $derived(new Set(causes.filter((c) => !c.cancelled).map((c) => c.rule_id)));
  // more rules than fit: the ones at work come into view
  let strip: HTMLElement | undefined = $state();
  $effect(() => {
    const first = round.rules.findIndex((rule) => lit.has(rule.id));
    strip?.children[first]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
  let near: number | null = $state(null);
  const large = $derived(round.rules.find((rule) => rule.id === near) ?? null);
</script>

<section aria-label={j.rules}>
  <ul bind:this={strip}>
    {#each round.rules as rule (rule.id)}
      <li
        class:lit={lit.has(rule.id)}
        onpointerenter={() => (near = rule.id)}
        onpointerleave={() => (near = null)}
      >
        <RuleCard english={rule.criteria.english} side="criteria" />
        <RuleCard english={rule.rule.english} side="effect" />
      </li>
    {/each}
  </ul>
  {#if large}
    <div class="large">
      <RuleCard english={large.criteria.english} side="criteria" />
      <RuleCard english={large.rule.english} side="effect" />
    </div>
  {/if}
</section>

<style>
  section {
    position: relative;
    z-index: 2;
    min-width: 0;
  }
  ul {
    display: flex;
    margin: 0;
    padding: 0;
    overflow-x: auto;
    /* room for the scroll bar, there or not */
    height: 166px;
    list-style: none;
    scrollbar-width: thin;
    scrollbar-color: var(--m-line) transparent;
  }
  li {
    /* (one size for any number of rules, so the table below keeps its own) */
    flex: 0 0 84px;
    min-width: 0;
    display: grid;
    gap: 3px;
    box-sizing: border-box;
    padding: 5px;
    border: 3px solid transparent;
    border-radius: 14px;
  }
  li:first-child {
    margin-left: auto;
  }
  li:last-child {
    margin-right: auto;
  }
  li :global(.card) {
    opacity: 0.45;
  }
  li.lit {
    border-color: var(--m-accent);
    background: color-mix(in srgb, var(--m-accent) 24%, transparent);
  }
  li:is(.lit, :hover) :global(.card) {
    opacity: 1;
  }
  .large {
    position: absolute;
    top: calc(100% + 6px);
    left: 50%;
    translate: -50% 0;
    display: grid;
    grid-template-columns: 250px 250px;
    gap: 10px;
    padding: 14px;
    border-radius: 22px;
    background: var(--m-surface);
    box-shadow: 0 12px 40px var(--m-shade);
    pointer-events: none;
  }
</style>
