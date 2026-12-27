<script lang="ts">
  import type { Card } from "$protocol/generated/Card";
  import type { JudgeRound } from "$protocol/generated/judge/JudgeRound";
  import type { JudgeStep } from "$protocol/generated/judge/JudgeStep";
  import { tag } from "$protocol/tagged";
  import { t } from "$i18n/en";
  import { j } from "$i18n/judge";
  import { clockArtUrl } from "$theme/art/scans";
  import HandSign from "$ui/minimal/HandSign.svelte";
  import Icon from "$ui/minimal/Icon.svelte";
  import { didWords } from "$ui/errorWords";
  import { formatCount } from "$protocol/counts";
  import { actOf, letterOf } from "./steps";

  /** Every step of the round in a row, the one shown lit; `parted`: where the versions part. */
  let {
    round,
    at = $bindable(),
    parted,
  }: { round: JudgeRound; at: number; parted: number | null } = $props();

  const cardOf = (step: JudgeStep): Card | null => {
    const event = tag(step.event);
    return event.type === "Action" ? event.value.card : null;
  };
  /** a step in short: what was said, or what else happened */
  function short(step: JudgeStep): string {
    const event = tag(step.event);
    switch (event.type) {
      case "Action": {
        const act = actOf(step);
        const action = tag(event.value.action);
        if (act?.said) return act.said;
        if (act?.hit) return t.hands[act.hit];
        return action.type === "Move" ? t.trace.laid : didWords(action.type as "ReportError" | "DeclareWin");
      }
      case "TimeUp":
        return j.timeUp;
      case "Left":
        return j.left(letterOf(round, event.value));
      case "Changed":
        return j.changed;
    }
  }
  let strip: HTMLElement | undefined = $state();
  $effect(() => {
    strip?.children[at + 1]?.scrollIntoView({ block: "nearest", inline: "center" });
  });
</script>

<div class="bar">
  <button class="m-btn small" aria-label={j.back} disabled={at < 0} onclick={() => at--}>
    <span class="turn"><Icon name="chevron" size={20} /></span>
  </button>
  <div class="strip" bind:this={strip} title={j.keys}>
    <button class="step" aria-current={at === -1} onclick={() => (at = -1)}>
      <span class="who">{letterOf(round, round.starter)}</span><span class="what long">{j.dealt}</span>
    </button>
    {#each round.steps as step, i (i)}
      {@const act = actOf(step)}
      {@const card = cardOf(step)}
      <button
        class="step"
        class:parted={i === parted}
        class:after={parted !== null && i > parted}
        aria-current={i === at}
        title={i === parted ? j.parted : undefined}
        onclick={() => (at = i)}
      >
        <span class="who">{act ? letterOf(round, act.player) : ""}</span>
        <span class="what" class:long={short(step).length > 7}>{short(step)}</span>
        {#if card}
          <img src={clockArtUrl(card.clock)} alt={t.clockName(card.clock)} draggable="false" />
          <small>{formatCount(card.time)}</small>
        {:else if act?.hit}<span class="sign"><HandSign hit={act.hit} /></span>{/if}
      </button>
    {/each}
  </div>
  <button
    class="m-btn small"
    aria-label={j.forward}
    disabled={at >= round.steps.length - 1}
    onclick={() => at++}
  >
    <span class="turn forth"><Icon name="chevron" size={20} /></span>
  </button>
</div>

<style>
  .bar {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 8px;
  }
  :global(html.min) .bar > .m-btn {
    height: 100%;
  }
  .turn {
    display: grid;
    rotate: 90deg;
  }
  .turn.forth {
    rotate: -90deg;
  }
  .strip {
    position: relative;
    display: flex;
    gap: 6px;
    overflow-x: auto;
    padding-bottom: 6px;
    scrollbar-width: thin;
    scrollbar-color: var(--m-line) transparent;
  }
  .step {
    flex: none;
    display: grid;
    grid-template-rows: 20px 34px 44px 18px;
    justify-items: center;
    align-items: center;
    width: 84px;
    padding: 8px 6px;
    border: 2px solid transparent;
    border-radius: 14px;
    background: var(--m-surface);
    color: var(--m-text);
    cursor: pointer;
  }
  .step:first-child {
    margin-left: auto;
  }
  .step:last-child {
    margin-right: auto;
  }
  .step[aria-current="true"] {
    background: var(--m-raised);
    border-color: var(--m-text);
  }
  .step.parted {
    box-shadow: inset 0 0 0 100px color-mix(in srgb, var(--m-accent) 28%, transparent);
  }
  .step.after > * {
    opacity: 0.5;
  }
  .step:focus-visible {
    outline: 2px solid var(--m-accent);
    outline-offset: -4px;
  }
  .who {
    font: 700 14px var(--m-font);
    color: var(--m-muted);
  }
  .what {
    font: 700 17px/1.1 var(--m-font);
    text-align: center;
  }
  .what.long {
    font: 600 11.5px/1.15 var(--m-font);
  }
  .step img {
    width: 42px;
    height: 42px;
  }
  .step small {
    font: 600 12.5px var(--m-font);
    color: var(--m-muted);
  }
  .sign {
    height: 38px;
    color: var(--m-muted);
  }
</style>
