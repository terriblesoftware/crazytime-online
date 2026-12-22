<script lang="ts">
  import type { ActionError } from "$protocol/generated/ActionError";
  import type { Card } from "$protocol/generated/Card";
  import type { RuleCause } from "$protocol/generated/RuleCause";
  import { formatCount } from "$protocol/counts";
  import { t } from "$i18n/en";
  import { didWords, expectedWords } from "$ui/errorWords";

  /**
   * One mistake, explained like a compiler error with a traceback: what was done (the "source
   * line"), what the table expected instead, and the chain of rules behind that expectation,
   * each with the card that triggered it. Everything comes from the server's judging.
   */
  let {
    error,
    name,
    loser = false,
  }: { error: ActionError; name: (id: number) => string; loser?: boolean } = $props();

  const T = t.trace;
  const expected = $derived(error.context ? expectedWords(error.context.expected, name) : null);

  const card = (c: Card) => `${t.clockName(c.clock)} ${formatCount(c.time)}`;
  function trigger(cause: RuleCause): string {
    const a = cause.activated_by;
    const by = a.card ? card(a.card) : a.said ? T.theCall(formatCount(a.said)) : "";
    return T.activatedBy(name(a.player), by, a.action_number);
  }

  const causes = $derived(error.context?.causes.filter((c) => !c.cancelled) ?? []);
  const cancelled = $derived(error.context?.causes.filter((c) => c.cancelled) ?? []);
</script>

<article class="trace" class:loser>
  <header>
    <span class="kind">{T.error}</span>
    <span class="what">{name(error.player)} {t.verdict.errorReasons[error.reason]}</span>
    {#if error.context}<span class="where">{T.move(error.context.action_number)}</span>{/if}
    {#if loser}<span class="loses">{t.verdict.loses}</span>{/if}
  </header>
  {#if error.context}
    <pre class="source"><span class="gutter">{error.context.action_number} │</span> {name(
        error.player,
      )} {didWords(error.context.action)}</pre>
    <ul class="chain">
      <li><span class="tag expected">{T.expectedLabel}</span><span>{expected}</span></li>
      {#each causes as cause, i (i)}
        <li>
          <span class="tag because">{i === 0 ? T.becauseLabel : T.andLabel}</span>
          <span>
            <span class="rule">
              <span class="chip crit"></span>{cause.criteria}<span class="arrow">→</span><span
                class="chip eff"
              ></span>{cause.effect}
            </span>
            <span class="by">{trigger(cause)}</span>
          </span>
        </li>
      {/each}
      {#if cancelled[0]}
        <li>
          <span class="tag note">{T.noteLabel}</span>
          <span>
            {T.doubleRule(cancelled.map((c) => `“${c.criteria}”`))}
            <span class="by">{trigger(cancelled[0])}</span>
          </span>
        </li>
      {/if}
      {#if causes.length === 0 && cancelled.length === 0}
        <li><span class="tag note">{T.noteLabel}</span><span>{T.plain}</span></li>
      {/if}
    </ul>
  {/if}
</article>

<style>
  .trace {
    display: grid;
    gap: 6px;
    padding: 8px 10px;
    border-left: 3px solid var(--danger);
    border-radius: 0;
    background: rgb(0 0 0 / 28%);
    font: 13px/1.35 var(--font-body);
    text-align: left;
  }
  .trace.loser {
    border-left-color: #ff8a80;
    background: rgb(226 70 59 / 10%);
  }
  header {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 8px;
    align-items: baseline;
  }
  .kind {
    font: 700 10px var(--font-pix);
    color: var(--danger);
  }
  .what {
    font-weight: 700;
  }
  .where {
    font: 10px var(--font-pix);
    color: var(--muted);
  }
  .loses {
    font: 10px var(--font-pix);
    color: #ff8a80;
  }
  .source {
    margin: 0;
    padding: 5px 8px;
    border-radius: 0;
    background: #08060d;
    font: 17px/1.1 var(--font-term);
    color: var(--fg);
    white-space: pre-wrap;
  }
  .gutter {
    color: var(--faint);
  }
  .chain {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 4px;
  }
  .chain li {
    display: grid;
    grid-template-columns: 74px 1fr;
    gap: 8px;
    align-items: baseline;
  }
  .tag {
    font: 700 9px var(--font-pix);
    text-align: right;
  }
  .tag.expected {
    color: var(--ok);
  }
  .tag.because {
    color: var(--star);
  }
  .tag.note {
    color: var(--accent);
  }
  .rule {
    display: inline;
  }
  .chip {
    display: inline-block;
    width: 9px;
    height: 9px;
    margin-right: 4px;
    border-radius: 0;
    vertical-align: -1px;
  }
  .chip.crit {
    background: var(--crit);
  }
  .chip.eff {
    background: var(--eff);
  }
  .arrow {
    margin: 0 5px;
    color: var(--muted);
  }
  .by {
    display: block;
    color: var(--muted);
    font-size: 12px;
  }
</style>
