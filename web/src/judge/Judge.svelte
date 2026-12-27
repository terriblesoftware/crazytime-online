<script lang="ts">
  import type { JudgeChoice } from "$protocol/generated/judge/JudgeChoice";
  import type { JudgeList } from "$protocol/generated/judge/JudgeList";
  import type { JudgeRound } from "$protocol/generated/judge/JudgeRound";
  import { j } from "$i18n/judge";
  import Decision from "./Decision.svelte";
  import Rounds from "./Rounds.svelte";
  import RulesInPlay from "./RulesInPlay.svelte";
  import Table from "./Table.svelte";
  import Timeline from "./Timeline.svelte";
  import Verdicts from "./Verdicts.svelte";
  import { decide, loadRound, loadRounds } from "./api";
  import { actOf, nextOpen, stepOf, type Tab } from "./steps";

  /**
   * Rounds for a person to judge (`just judge`): the list on the left, the round played step by step
   * in the middle, and on the right what the rules said when it was played and what they say now.
   */
  let list = $state.raw<JudgeList | null>(null);
  let round = $state.raw<JudgeRound | null>(null);
  let tab: Tab = $state("todo");
  /** the step shown; -1: the cards are dealt */
  let at = $state(0);
  let problem: string | null = $state(null);
  let busy = $state(false);

  const row = $derived(list?.rounds.find((r) => r.id === round?.id) ?? null);
  /** the step a decision is about: where the versions part, else the one shown */
  const about = $derived.by(() => {
    if (!round || !row) return null;
    if (row.decision) return stepOf(round.steps, row.decision.action);
    return row.difference ? stepOf(round.steps, row.difference.action) : null;
  });

  async function attempt(work: () => Promise<void>): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      await work();
      problem = null;
    } catch (error) {
      problem = error instanceof Error && error.message ? error.message : j.offline;
    } finally {
      busy = false;
    }
  }
  async function show(id: string): Promise<void> {
    const loaded = await loadRound(id);
    round = loaded;
    const found = list?.rounds.find((r) => r.id === id);
    at = stepOf(loaded.steps, found?.decision?.action ?? found?.difference?.action ?? null);
  }
  const open = (id: string) => attempt(() => show(id));

  void attempt(async () => {
    list = await loadRounds();
    const first = list.rounds.find((r) => r.status === "Open") ?? list.rounds.at(-1);
    if (first?.status !== "Open") tab = "all";
    if (first) await show(first.id);
  });

  function say(choice: JudgeChoice, note: string, alike: boolean): Promise<void> {
    return attempt(async () => {
      if (!round || !row || !list) return;
      // (a round without a difference: the step looked at)
      const action = row.difference ? row.difference.action : (actOf(round.steps[at])?.index ?? null);
      const before = list;
      list = await decide({ round: round.id, action, choice, note, alike });
      const next = choice === "Undo" || tab !== "todo" ? null : nextOpen(before, list, round.id);
      if (next) await show(next);
    });
  }

  function keys(event: KeyboardEvent) {
    if (event.target instanceof HTMLTextAreaElement || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!round) return;
    if (event.key === "ArrowRight") at = Math.min(round.steps.length - 1, at + 1);
    else if (event.key === "ArrowLeft") at = Math.max(-1, at - 1);
    else return;
    event.preventDefault();
  }
</script>

<svelte:window onkeydown={keys} />

<main>
  <aside class="rounds">
    <h1>{j.title}</h1>
    {#if list}<Rounds {list} bind:tab chosen={round?.id ?? null} {open} />{/if}
  </aside>

  {#if round && row && list}
    <section class="stage">
      <RulesInPlay {round} {at} />
      <Table {round} {at} />
      <Timeline {round} bind:at parted={row.difference ? stepOf(round.steps, row.difference.action) : null} />
    </section>
    <aside class="said">
      <Verdicts {round} {row} {at} rulesNow={list.rules_version} />
      <!-- (a note belongs to its round, or to its step if any could be meant) -->
      {#key `${round.id} ${row.status} ${String(about ?? at)}`}
        <Decision
          {round}
          {row}
          {at}
          {about}
          {busy}
          alike={list.rounds.filter(
            (r) => r.id !== row.id && r.status === "Open" && r.difference?.kind === row.difference?.kind,
          ).length}
          {say}
          go={(step: number) => (at = step)}
        />
      {/key}
    </aside>
  {/if}
  {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
</main>

<style>
  :global(html, body, #app) {
    height: 100%;
    margin: 0;
  }
  main {
    display: grid;
    grid-template-columns: 290px minmax(0, 1fr) 400px;
    gap: 12px;
    height: 100%;
    box-sizing: border-box;
    padding: 12px;
  }
  h1 {
    margin: 4px 6px 12px;
    font: 800 22px/1.2 var(--m-font);
  }
  aside {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .rounds {
    border-radius: 22px;
    background: var(--m-surface);
    padding: 12px;
  }
  .said {
    gap: 12px;
  }
  .stage {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    gap: 8px;
    min-width: 0;
    min-height: 0;
  }
  .problem {
    position: fixed;
    left: 50%;
    bottom: 20px;
    translate: -50% 0;
    margin: 0;
    padding: 12px 18px;
    border-radius: 14px;
    background: var(--m-hard);
    color: #fff;
    font-weight: 600;
  }
</style>
