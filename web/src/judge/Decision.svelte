<script lang="ts">
  import type { JudgeChoice } from "$protocol/generated/judge/JudgeChoice";
  import type { JudgeRound } from "$protocol/generated/judge/JudgeRound";
  import type { JudgeRow } from "$protocol/generated/judge/JudgeRow";
  import { j } from "$i18n/judge";
  import { expectedWords } from "$ui/errorWords";
  import { actOf, letterOf } from "./steps";

  /**
   * What you say about a round: which version is right where the two part or, where they agree,
   * whether the step shown is judged right.
   */
  let {
    round,
    row,
    at,
    about,
    busy,
    alike,
    say,
    go,
  }: {
    round: JudgeRound;
    row: JudgeRow;
    at: number;
    /** the step it is about; null: the one shown */
    about: number | null;
    busy: boolean;
    /** how many undecided rounds have the same difference */
    alike: number;
    say: (choice: JudgeChoice, note: string, alike: boolean) => void;
    go: (step: number) => void;
  } = $props();

  let note = $state("");
  let all = $state(false);
  const decision = $derived(row.decision);
  const choices = $derived<[JudgeChoice, string][]>(
    row.difference
      ? [
          ["Then", j.oldRules],
          ["Now", j.newRules],
          ["Neither", j.neither],
        ]
      : [
          ["Now", j.yes],
          ["Neither", j.no],
        ],
  );
  /** there is something to say about: an action, or where the versions part */
  const possible = $derived(about !== null || actOf(round.steps[at]) !== null);
</script>

<section>
  <header>
    <h2>
      {decision
        ? row.status === "Asked"
          ? j.youSaid.open
          : j.youSaid.right
        : row.difference
          ? j.whichIsRight
          : j.isItRight}
    </h2>
    {#if about !== null && about !== at}
      <button class="m-btn small" onclick={() => go(about)}>{j.goThere}</button>
    {/if}
  </header>
  {#each row.reports as report, i (i)}<p class="m-note">{j.reported}: “{report}”</p>{/each}
  {#if decision}
    {#if decision.right}
      <p>
        {decision.right.mistake ? j.mistake : j.right}. {j.expected}: {expectedWords(
          decision.right.expected,
          (id) => letterOf(round, id),
        )}
      </p>
    {/if}
    {#if decision.note}<p>“{decision.note}”</p>{/if}
    <p class="m-note" class:bad={row.status === "Against"}>
      {row.status === "Asked" ? j.openNote : row.status === "Against" ? j.mustChange : j.tested}
    </p>
    <button class="m-btn" disabled={busy} onclick={() => say("Undo", "", false)}>{j.undo}</button>
  {:else}
    <textarea class="m-field" rows="2" maxlength="300" placeholder={j.note} bind:value={note}></textarea>
    {#if row.difference && alike > 0}
      <label><input class="m-switch" type="checkbox" bind:checked={all} />{j.alike(alike)}</label>
    {/if}
    <div class="keys">
      {#each choices as [choice, label] (choice)}
        <button class="m-btn" disabled={busy || !possible} onclick={() => say(choice, note, all)}>
          {label}
        </button>
      {/each}
    </div>
  {/if}
</section>

<style>
  /* the same height whatever there is to say, the buttons at its bottom */
  section {
    flex: none;
    box-sizing: border-box;
    height: 240px;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--m-line) transparent;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px 16px 16px;
    border-radius: 22px;
    background: var(--m-surface);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 40px;
  }
  h2 {
    margin: 0;
    font: 800 18px/1.25 var(--m-font);
  }
  p {
    margin: 0;
    font: 500 14.5px/1.4 var(--m-font);
  }
  .bad {
    color: var(--m-danger);
  }
  :global(html.min) textarea.m-field {
    padding: 10px 12px;
    resize: none;
  }
  textarea::placeholder {
    color: var(--m-muted);
    opacity: 1;
  }
  label {
    display: flex;
    align-items: center;
    gap: 12px;
    font: 500 14.5px var(--m-font);
    cursor: pointer;
  }
  section > :last-child {
    margin-top: auto;
  }
  .keys {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    gap: 8px;
  }
  :global(html.min) .keys .m-btn {
    background: var(--m-accent);
    color: var(--m-on-accent);
  }
</style>
