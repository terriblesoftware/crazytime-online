<script lang="ts">
  import type { Snippet } from "svelte";
  import type { RoundTerminationType } from "$protocol/generated/RoundTerminationType";
  import { tag } from "$protocol/tagged";
  import { t } from "$i18n/en";

  let {
    end,
    name,
    children,
  }: { end: RoundTerminationType; name: (id: number) => string; children?: Snippet } = $props();
  let expanded = $state(false);

  const view = $derived.by(() => {
    const e = tag(end);
    const r = t.verdict.reasons;
    const takes = (ids: number[]) => {
      const names = ids.map(name);
      const list =
        names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
      return names.length > 1 ? t.verdict.take(list) : t.verdict.takes(list);
    };
    switch (e.type) {
      case "ErrorReported": {
        const loser = e.value.errors.at(-1)?.player;
        return {
          title: t.verdict.ErrorReported,
          text: `${loser === undefined ? "" : takes([loser])} ${r.reported(name(e.value.reporter))}`,
          errors: e.value.errors.map((error) => ({
            text: `${name(error.player)} ${t.verdict.errorReasons[error.reason]}`,
            loser: error.player === loser,
          })),
        };
      }
      case "HitPileLast":
        return {
          title: t.verdict.HitPileLast,
          text: `${takes([e.value])} ${r.hitLast(name(e.value))}`,
          errors: [],
        };
      case "Timeout":
        return { title: t.verdict.Timeout, text: `${takes(e.value)} ${r.timeout}`, errors: [] };
      case "FaultyWinDeclaration":
        return {
          title: t.verdict.FaultyWinDeclaration,
          text: `${takes([e.value])} ${r.faultyWin(name(e.value))}`,
          errors: [],
        };
      case "FaultyErrorReport":
        return {
          title: t.verdict.FaultyErrorReport,
          text: `${takes([e.value])} ${r.faultyReport(name(e.value))}`,
          errors: [],
        };
      case "PlayerWonMatch":
        return { title: t.verdict.wins(name(e.value)), text: r.newRule, errors: [] };
      case "Voided":
        return { title: t.verdict.Voided, text: r.voided(name(e.value.player_left)), errors: [] };
    }
  });
</script>

<div class="verdict pix" role="status">
  <div class="title">{view.title}</div>
  <div class="text">{view.text}</div>
  {#if view.errors.length > 0}
    <button onclick={() => (expanded = !expanded)}>{expanded ? t.game.hideErrors : t.game.seeErrors}</button>
    {#if expanded}
      <ol>
        {#each view.errors as error, i (i)}
          <li class:loser={error.loser}>
            {error.text}{#if error.loser}&nbsp;{t.verdict.loses}{/if}
          </li>
        {/each}
      </ol>
    {/if}
  {/if}
  {#if children}<div class="footer">{@render children()}</div>{/if}
</div>

<style>
  .verdict {
    position: absolute;
    left: 50%;
    top: 3cqmin;
    transform: translateX(-50%);
    z-index: 24;
    width: min(64cqmin, 82%);
    padding: 1.8cqmin 2.6cqmin;
    display: grid;
    gap: 0.8cqmin;
    animation: drop 250ms steps(5);
  }
  @keyframes drop {
    from {
      transform: translate(-50%, -140%);
    }
  }
  .title {
    font: 700 2.4cqmin var(--font-pix);
    color: var(--gold);
  }
  .text {
    font-size: 2.1cqmin;
  }
  button {
    justify-self: start;
    padding: 0;
    border: 0;
    background: none;
    font: 1.6cqmin var(--font-pix);
    color: var(--accent);
  }
  ol {
    margin: 0;
    padding-left: 2.8cqmin;
    font-size: 2cqmin;
    display: grid;
    gap: 0.4cqmin;
  }
  .loser {
    color: #ff8a80;
  }
  .footer {
    display: flex;
    gap: 1cqmin;
    align-items: center;
    margin-top: 0.4cqmin;
    padding-top: 1cqmin;
    border-top: 2px solid var(--frame);
  }
</style>
