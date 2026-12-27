<script lang="ts">
  import type { PlayerId } from "$protocol/generated/PlayerId";
  import type { RuleCause } from "$protocol/generated/RuleCause";
  import type { End } from "$protocol/generated/judge/End";
  import type { JudgeRound } from "$protocol/generated/judge/JudgeRound";
  import type { JudgeRow } from "$protocol/generated/judge/JudgeRow";
  import type { Judged } from "$protocol/generated/judge/Judged";
  import { formatCount } from "$protocol/counts";
  import { tag } from "$protocol/tagged";
  import { t } from "$i18n/en";
  import { j } from "$i18n/judge";
  import { expectedWords } from "$ui/errorWords";
  import Icon from "$ui/minimal/Icon.svelte";
  import RuleSentence from "$ui/minimal/RuleSentence.svelte";
  import { actOf, isWrong, letterOf, stepOf } from "./steps";

  /** What a step was, how it was judged when it was played, and how the rules judge it now. */
  let { round, row, at, rulesNow }: { round: JudgeRound; row: JudgeRow; at: number; rulesNow: number } =
    $props();

  const step = $derived(round.steps[at]);
  const act = $derived(actOf(step));
  const name = (id: PlayerId) => letterOf(round, id);
  /** the rules behind what was expected: those after the step before */
  const causes = $derived((round.steps[at - 1]?.board ?? round.start).causes);
  /** the rules this very step set off */
  const setOff = $derived(
    (step?.board.causes ?? []).filter((c) => c.activated_by.action_number === (act?.index ?? -1) + 1),
  );
  const parted = $derived(row.difference ? stepOf(round.steps, row.difference.action) : null);
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const last = $derived(at === round.steps.length - 1);
  const wrongThen = $derived(!!step?.then && isWrong(step, step.then, round.ended_then));
  const wrongNow = $derived(!!step?.now && isWrong(step, step.now, round.ends_now));
  const agree = $derived(!!step?.then && same(step.then, step.now) && wrongThen === wrongNow);

  const headline = $derived.by(() => {
    if (!step) return j.dealt;
    const event = tag(step.event);
    switch (event.type) {
      case "Action": {
        const who = name(event.value.player);
        const { card } = event.value;
        const action = tag(event.value.action);
        switch (action.type) {
          case "Move": {
            const shown = card ? t.log.card(t.clockName(card.clock), formatCount(card.time)) : "";
            const said = act?.said ?? "";
            if (!said) return t.log.laid(who, shown);
            return card ? t.log.saidAndLaid(who, said, shown) : t.log.said(who, said);
          }
          case "Hit":
            return t.log.hit(who, t.hands[action.value]);
          case "ReportError":
            return t.log.reported(who);
          case "DeclareWin":
            return t.log.declared(who);
        }
        break;
      }
      case "TimeUp":
        return j.timeUp;
      case "Left":
        return j.left(name(event.value));
      case "Changed":
        return j.changed;
    }
    return "";
  });
  const trigger = ({ activated_by: by }: RuleCause) =>
    j.setOff(
      name(by.player),
      by.card
        ? `${t.clockName(by.card.clock)} ${formatCount(by.card.time)}`
        : by.said
          ? formatCount(by.said)
          : "",
    );
</script>

{#snippet judgement(judged: Judged, wrong: boolean)}
  <p class="mark" class:wrong>{wrong ? j.mistake : j.right}</p>
  <p>{j.expected}: {expectedWords(judged.expected, name)}</p>
{/snippet}

{#snippet nothing()}
  <p class="quiet">{act ? j.over : j.nothingToJudge}</p>
{/snippet}

{#snippet ending(end: End)}
  {j.ending[end.how]}. {end.losers.length > 0 ? j.takes(end.losers.map(name).join(", ")) : ""}
{/snippet}

<!-- Every box is always there, in the same place and size, whatever there is to say in it. -->
<section>
  <h2>{headline}</h2>
  <p class="after">{parted !== null && at > parted ? j.after : ""}</p>

  <article class="version">
    <h3>{j.then(row.rules_version)}</h3>
    {#if step?.then}{@render judgement(step.then, wrongThen)}{:else}{@render nothing()}{/if}
  </article>
  <article class="version">
    <h3>{j.now(rulesNow)}</h3>
    {#if agree}<p class="ditto" role="img" aria-label={j.same} title={j.same}>
        <Icon name="same" size={52} stroke={1.4} />
      </p>
    {:else if step?.now}{@render judgement(step.now, wrongNow)}{:else}{@render nothing()}{/if}
  </article>

  <article class="why">
    <h3>{j.because}</h3>
    {#if !step?.now || step.now.expected === "ReportError"}<p class="quiet">—</p>
    {:else}
      {#each causes as cause (`${String(cause.rule_id)} ${String(cause.activated_by.action_number)}`)}
        <p class="cause" class:cancelled={cause.cancelled}>
          <RuleSentence english={cause.effect} side="effect" />
          <small>{trigger(cause)}{cause.cancelled ? `, ${j.cancelled}` : ""}</small>
        </p>
      {:else}<p>{j.noRule}</p>{/each}
    {/if}
  </article>

  <article class="next">
    <h3>{j.afterwards}</h3>
    {#if last && (round.ended_then ?? round.ends_now)}
      {#if same(round.ended_then, round.ends_now) && round.ends_now}
        <p>{@render ending(round.ends_now)}</p>
      {:else}
        <p>
          {j.oldRules}: {#if round.ended_then}{@render ending(round.ended_then)}{:else}{j.goesOn}{/if}
        </p>
        <p>
          {j.newRules}: {#if round.ends_now}{@render ending(round.ends_now)}{:else}{j.goesOn}{/if}
        </p>
      {/if}
    {:else if setOff.length > 0}
      {#if setOff.some((c) => c.cancelled)}<p class="quiet">{j.setsOffTwo}</p>{/if}
      {#each setOff as cause (cause.rule_id)}
        <p class="cause" class:cancelled={cause.cancelled}>
          <RuleSentence english={cause.effect} side="effect" />
        </p>
      {/each}
    {:else}<p class="quiet">{last ? "—" : j.goesOn}</p>{/if}
  </article>
</section>

<style>
  section {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
  }
  /* room for two lines, there or not */
  h2 {
    flex: none;
    display: flex;
    align-items: flex-end;
    height: 46px;
    margin: 0 6px;
    font: 800 18px/23px var(--m-font);
  }
  .after {
    flex: none;
    height: 18px;
    margin: -4px 6px 0;
    font: 500 13px/18px var(--m-font);
    color: var(--m-muted);
  }
  article {
    box-sizing: border-box;
    padding: 10px 16px;
    border-radius: 18px;
    background: var(--m-surface);
    font: 500 14.5px/20px var(--m-font);
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--m-line) transparent;
  }
  .version {
    position: relative;
    flex: none;
    height: 90px;
  }
  .why {
    flex: 1;
    min-height: 84px;
  }
  .next {
    flex: none;
    height: 82px;
  }
  h3 {
    float: right;
    margin: 0 0 0 12px;
    font: 600 13.5px/24px var(--m-font);
    color: var(--m-muted);
  }
  article p {
    margin: 0;
  }
  article .mark {
    margin-bottom: 4px;
    font: 800 18px/24px var(--m-font);
  }
  .mark.wrong {
    color: var(--m-danger);
  }
  .ditto {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    color: var(--m-muted);
  }
  .quiet {
    color: var(--m-muted);
  }
  article .cause + .cause {
    margin-top: 6px;
  }
  .cause small {
    display: block;
    font-size: 13px;
    color: var(--m-muted);
  }
  .cancelled :global(span) {
    text-decoration: line-through;
  }
</style>
