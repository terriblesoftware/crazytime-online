<script lang="ts">
  import type { ActionError } from "$protocol/generated/ActionError";
  import type { Card } from "$protocol/generated/Card";
  import type { InputPlayerMove } from "$protocol/generated/InputPlayerMove";
  import type { PlayerActionType } from "$protocol/generated/PlayerActionType";
  import type { RuleCause } from "$protocol/generated/RuleCause";
  import { formatCount, formatTime } from "$protocol/counts";
  import { tag } from "$protocol/tagged";
  import { t } from "$i18n/en";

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
  /** every time a card can show, as the clock prints them (01:00 … 12:30) */
  const ALL_TIMES = Array.from({ length: 24 }, (_, i) => {
    const hour = String(1 + Math.floor(i / 2)).padStart(2, "0");
    return `${hour}:${i % 2 === 0 ? "00" : "30"}`;
  });
  const card = (c: Card) => `${T.clock(c.clock)} ${formatTime(c.time)}`;

  function did(action: PlayerActionType): string {
    const a = tag(action);
    switch (a.type) {
      case "Move": {
        const m = tag(a.value);
        switch (m.type) {
          // the card is face down until it is laid, so it is never part of the mistake itself
          case "CountAndLayCard":
            return T.saidAndLaid(formatCount(m.value.count));
          case "Count":
            return T.said(formatCount(m.value));
          case "LayCard":
            return T.laid;
        }
        break;
      }
      case "Hit":
        return T.hit(t.hands[a.value].toLowerCase());
      case "ReportError":
        return T.reported;
      case "DeclareWin":
        return T.declared;
    }
    return "";
  }

  function move(m: InputPlayerMove): string {
    const v = tag(m);
    switch (v.type) {
      case "CountAndLayCard":
        return T.sayAndLay(formatCount(v.value));
      case "Count":
        return T.sayOnly(formatCount(v.value));
      case "LayCard":
        return T.layOnly;
    }
  }

  const who = (ids: readonly number[]) => {
    const names = ids.map(name);
    return names.length <= 1
      ? (names[0] ?? "")
      : `${names.slice(0, -1).join(", ")} ${T.or} ${names.at(-1) ?? ""}`;
  };

  const expected = $derived.by(() => {
    const context = error.context;
    if (!context) return null;
    const e = tag(context.expected);
    switch (e.type) {
      case "Move": {
        const moves = e.value.moves;
        let what = moves.map(move).join(` ${T.or} `);
        if (moves.length > 4) {
          // "say any time except …": name the few times that were not allowed
          const allowed = new Set(
            moves.map((m) => {
              const v = tag(m);
              return v.type === "LayCard" ? "" : formatCount(v.value);
            }),
          );
          const banned = ALL_TIMES.filter((time) => !allowed.has(time));
          what =
            banned.length > 0 && banned.length <= 3 ? T.anyExcept(banned.join(", ")) : T.anyOf(moves.length);
        }
        return T.expectedMove(who(e.value.players), what);
      }
      case "Hit":
        return T.expectedHit(who(e.value.players), t.hands[e.value.hit_type].toLowerCase());
      case "ReportError":
        return T.expectedReport;
    }
  });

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
    <pre class="source"><span class="gutter">{error.context.action_number} │</span> {name(error.player)} {did(
        error.context.action,
      )}</pre>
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
    border-radius: 6px;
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
    border-radius: 4px;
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
    color: var(--gold);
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
    border-radius: 2px;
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
