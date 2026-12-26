<script lang="ts">
  import type { Snippet } from "svelte";
  import type { RoundTerminationType } from "$protocol/generated/RoundTerminationType";
  import { t } from "$i18n/en";
  import ErrorTrace from "$ui/ErrorTrace.svelte";
  import { verdictView } from "$ui/verdictView";

  let {
    end,
    name,
    children,
  }: { end: RoundTerminationType; name: (id: number) => string; children?: Snippet } = $props();
  // the explanation is the interesting part: show it straight away
  let expanded = $state(true);

  const view = $derived(verdictView(end, name));
</script>

<div class="verdict pix" data-tutorial="verdict" role="status">
  <div class="title">{view.title}</div>
  <div class="text">{view.text}</div>
  {#if view.errors.length > 0}
    <button onclick={() => (expanded = !expanded)}>{expanded ? t.game.hideErrors : t.game.seeErrors}</button>
    {#if expanded}
      <div class="traces">
        {#each view.errors as item, i (i)}
          <ErrorTrace error={item.error} {name} loser={item.loser} />
        {/each}
      </div>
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
    width: min(66cqmin, 86%);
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
    font: 700 2.7cqmin var(--font-pix);
    color: var(--star);
  }
  .text {
    font-size: 2.45cqmin;
    line-height: 1.3;
  }
  button {
    justify-self: start;
    padding: 0;
    border: 0;
    background: none;
    font: 1.9cqmin var(--font-pix);
    color: var(--accent);
  }
  .traces {
    display: grid;
    gap: 6px;
    max-height: 54cqmin;
    overflow: auto;
    /* grows with the table, like all else on it (ui/ErrorTrace) */
    --trace: 2.05cqmin;
    --trace-columns: 12cqmin 1fr;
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
