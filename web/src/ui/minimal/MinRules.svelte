<script lang="ts">
  import type { RuleInfo } from "$protocol/generated/RuleInfo";
  import { plainRule } from "$ui/minimal/plain";
  import { session } from "$app/session.svelte";
  import { t } from "$i18n/en";
  import RuleFace from "$ui/RuleFace.svelte";
  import { arriving } from "$ui/arrivals.svelte";
  import { isBuiltInRule, panel } from "$ui/panel.svelte";
  import Icon from "$ui/minimal/Icon.svelte";

  /**
   * The rules in the minimal look (D89). Only the green "when" cards show, as in the classic rack;
   * opening one shows both its cards and a plain sentence, as the classic reader and screen do.
   * - `bar` (phones): a thin row of the cards that fit, expanding down over the table to show all.
   * - `column` (wide screens): all of them in a column, always open.
   * The host adds rules here and removes them (the two built-in rules stay, as on the server).
   */
  let { rules, host, mode }: { rules: readonly RuleInfo[]; host: boolean; mode: "bar" | "column" } = $props();

  let expanded = $state(false);
  // the opened rule is the classic reader's rule (ui/panel.svelte.ts)
  const openId = $derived(panel.rule);

  // a rule still flying in with its reveal is not here yet
  const shown = $derived(rules.filter((rule) => !arriving.has(rule.id)));
  const open = $derived(shown.find((rule) => rule.id === openId) ?? null);
  const perRow = $derived(mode === "bar" ? 4 : 3);
  const rows = $derived.by(() => {
    const out: RuleInfo[][] = [];
    for (let i = 0; i < shown.length; i += perRow) out.push(shown.slice(i, i + perRow));
    return out;
  });
  const STRIP = 5;
  const removable = (rule: RuleInfo) => host && !isBuiltInRule(rule);

  function pick(rule: RuleInfo) {
    panel.rule = openId === rule.id ? null : rule.id;
    session.sfx("click");
  }
</script>

{#snippet grid()}
  <div class="head">
    <span class="m-label">{t.min.rulesInPlay(shown.length)}</span>
    <span class="hint">{t.min.rulesHint}</span>
  </div>
  {#each rows as row, r (r)}
    <div class="row" style:--per={perRow}>
      {#each row as rule (rule.id)}
        <button
          class="card"
          class:on={rule.id === openId}
          aria-expanded={rule.id === openId}
          aria-label={plainRule(rule)}
          onclick={() => pick(rule)}
        >
          <span class="face rule-card"><RuleFace text={rule.criteria.english} side="criteria" /></span>
        </button>
      {/each}
      {#if host && r === rows.length - 1 && row.length < perRow}
        <button class="card add" onclick={() => session.send("AddNewRule")}>
          <Icon name="plus" size={20} stroke={2.4} />{t.min.addRule}
        </button>
      {/if}
    </div>
    {#if open && row.includes(open)}
      <div class="detail">
        <div class="pair">
          <figure>
            <span class="face big rule-card"><RuleFace text={open.criteria.english} side="criteria" /></span>
            <figcaption>{t.game.when}</figcaption>
          </figure>
          <figure>
            <span class="face big rule-card"><RuleFace text={open.rule.english} side="effect" /></span>
            <figcaption>{t.game.then}</figcaption>
          </figure>
        </div>
        <p>{plainRule(open)}</p>
        {#if removable(open)}
          <button
            class="m-btn danger small"
            onclick={() => {
              session.send({ RemoveRule: open.id });
              panel.rule = null;
            }}
          >
            {t.min.removeRule}
          </button>
        {:else if host}
          <p class="m-note">{t.min.builtIn}</p>
        {/if}
      </div>
    {/if}
  {/each}
  {#if host && (rows.length === 0 || (rows.at(-1)?.length ?? 0) === perRow)}
    <div class="row" style:--per={perRow}>
      <button class="card add" onclick={() => session.send("AddNewRule")}>
        <Icon name="plus" size={20} stroke={2.4} />{t.min.addRule}
      </button>
    </div>
  {/if}
{/snippet}

{#if mode === "column"}
  <div class="column">{@render grid()}</div>
{:else}
  <button
    class="strip"
    aria-expanded={expanded}
    aria-label={t.min.showRules}
    onclick={() => {
      expanded = !expanded;
      session.sfx("click");
    }}
  >
    {#each shown.slice(0, STRIP) as rule (rule.id)}
      <span class="face mini rule-card"><RuleFace text={rule.criteria.english} side="criteria" /></span>
    {/each}
    <span class="fill"></span>
    {#if shown.length > STRIP}<span class="more">+{shown.length - STRIP}</span>{/if}
    <span class="chev" class:up={expanded}><Icon name="chevron" size={18} stroke={2.2} /></span>
  </button>
  {#if expanded}
    <button class="scrim" aria-label={t.min.close} onclick={() => (expanded = false)}></button>
    <div class="drop">{@render grid()}</div>
  {/if}
{/if}

<style>
  .face {
    position: relative;
    display: block;
    aspect-ratio: 1;
    border-radius: 12%;
    overflow: hidden;
    box-shadow: 0 1px 3px var(--m-shade);
  }
  .strip {
    position: relative;
    z-index: 31;
    flex: 1;
    min-width: 0;
    height: 52px;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 6px 0 8px;
    border: 0;
    border-radius: 26px;
    background: var(--m-surface);
    box-shadow: inset 0 0 0 1.5px var(--m-line);
    color: var(--m-text);
    overflow: hidden;
    cursor: pointer;
  }
  .mini {
    width: 36px;
    flex: none;
    border-radius: 6px;
  }
  .fill {
    flex: 1;
  }
  .more {
    font: 700 12px var(--m-font);
    color: var(--m-muted);
  }
  .chev {
    display: grid;
    place-items: center;
    flex: none;
    width: 32px;
    height: 32px;
    border-radius: 16px;
    background: var(--m-raised);
    transition: transform 150ms;
  }
  .chev.up {
    transform: rotate(180deg);
  }
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 29;
    border: 0;
    background: var(--m-scrim);
    cursor: default;
  }
  .drop {
    position: fixed;
    left: 0;
    right: 0;
    top: 0;
    z-index: 30;
    max-height: 100%;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 76px 16px 16px;
    border-radius: 0 0 28px 28px;
    background: var(--m-surface);
    box-shadow: 0 12px 40px var(--m-shade);
    animation: drop 180ms ease-out;
  }
  @keyframes drop {
    from {
      transform: translateY(-24px);
      opacity: 0;
    }
  }
  .column {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }
  .hint {
    font-size: 12px;
    color: var(--m-muted);
  }
  .row {
    display: grid;
    grid-template-columns: repeat(var(--per), minmax(0, 1fr));
    gap: 10px;
  }
  .card {
    display: grid;
    place-items: center;
    aspect-ratio: 1;
    padding: 9%;
    border: 0;
    border-radius: 16px;
    background: none;
    box-shadow: inset 0 0 0 1.5px var(--m-line);
    color: var(--m-text);
    cursor: pointer;
  }
  .card .face {
    width: 100%;
  }
  .card.on {
    background: var(--m-raised);
    box-shadow: inset 0 0 0 2px var(--m-accent);
  }
  .card.add {
    display: flex;
    flex-direction: column;
    gap: 4px;
    color: var(--m-accent);
    font: 700 12px var(--m-font);
  }
  .detail {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px;
    border-radius: 20px;
    background: var(--m-raised);
  }
  .pair {
    display: flex;
    gap: 12px;
    justify-content: center;
  }
  figure {
    flex: 1;
    max-width: 200px;
    margin: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
  }
  .big {
    width: 100%;
    border-radius: 10%;
  }
  figcaption {
    font: 700 11px var(--m-font);
    letter-spacing: 0.1em;
    color: var(--m-muted);
  }
  .detail p {
    margin: 0;
    font-size: 15px;
    line-height: 1.45;
  }
  .detail .m-btn {
    align-self: flex-start;
  }
</style>
