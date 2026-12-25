<script lang="ts">
  import type { RuleInfo } from "$protocol/generated/RuleInfo";
  import { session } from "$app/session.svelte";
  import { t } from "$i18n/en";
  import RuleFace from "$ui/RuleFace.svelte";
  import RuleSentence from "$ui/minimal/RuleSentence.svelte";
  import { arriving } from "$ui/arrivals.svelte";
  import { isBuiltInRule, panel } from "$ui/panel.svelte";
  import Icon from "$ui/minimal/Icon.svelte";
  import { ruleWording } from "$ui/ruleWording";
  import { hatch } from "$ui/hatch/hatch.svelte";

  /**
   * The rules in the minimal look (D89): a list with each rule's green "when" card and its words;
   * opening one turns up its "then" card below, as the classic reader and screen do.
   * - `bar` (phones): a thin row of the cards that fit, and the list over the table.
   * - `column` (wide screens): the list, always open.
   * The host adds rules here, random ones or of cards they pick (MinRuleMaker), and removes them (the two built-in rules stay, as on the server).
   */
  let { rules, host, mode }: { rules: readonly RuleInfo[]; host: boolean; mode: "bar" | "column" } = $props();

  let expanded = $state(false);
  // the opened rule is the classic reader's rule (ui/panel.svelte.ts)
  const openId = $derived(panel.rule);

  // a rule still flying in with its reveal is not here yet
  const shown = $derived(rules.filter((rule) => !arriving.has(rule.id)));
  const STRIP = 5;
  const removable = (rule: RuleInfo) => host && !isBuiltInRule(rule);

  function pick(rule: RuleInfo) {
    panel.rule = openId === rule.id ? null : rule.id;
    session.sfx("click");
  }
</script>

{#snippet list()}
  <h2>{t.min.rulesInPlay(shown.length)}</h2>
  <ul>
    {#each shown as rule (rule.id)}
      {@const on = rule.id === openId}
      {@const fine = ruleWording(rule.criteria.english).fine}
      <li class="rule" data-tutorial="opened-{rule.id}" class:on>
        <button class="row" data-tutorial="rule-{rule.id}" aria-expanded={on} onclick={() => pick(rule)}>
          <span class="face rule-card"><RuleFace text={rule.criteria.english} side="criteria" /></span>
          <span class="words" class:fine>
            <RuleSentence english={rule.criteria.english} side="criteria" />
          </span>
          <span class="chev" class:up={on}><Icon name="chevron" size={18} stroke={2.4} /></span>
        </button>
        {#if on}
          <div class="then" data-tutorial="rule-text" class:fine>
            <span class="face rule-card"><RuleFace text={rule.rule.english} side="effect" /></span>
            <span class="words"><RuleSentence english={rule.rule.english} side="effect" /></span>
          </div>
          {#if removable(rule)}
            <button
              class="m-btn small danger remove"
              data-tutorial="shred-yes"
              onclick={() => {
                session.send({ RemoveRule: rule.id });
                panel.rule = null;
              }}
            >
              {t.min.removeRule}
            </button>
          {:else if host}
            <p class="m-note">{t.min.builtIn}</p>
          {/if}
        {/if}
      </li>
    {/each}
  </ul>
  {#if host}
    <button class="m-btn add" data-tutorial="add-rule" onclick={() => session.send("AddNewRule")}>
      <Icon name="plus" size={18} stroke={2.6} />{t.min.addRule}
    </button>
    <button
      class="m-btn own"
      data-tutorial="own-rule"
      onclick={() => {
        expanded = false;
        hatch.open = true;
      }}
    >
      {t.min.makeRule}
    </button>
  {/if}
{/snippet}

{#if mode === "column"}
  <div class="col"><div class="list">{@render list()}</div></div>
{:else}
  <button
    class="strip"
    data-tutorial="rules"
    aria-expanded={expanded}
    aria-label={t.min.showRules}
    onclick={() => {
      expanded = !expanded;
      session.sfx("click");
    }}
  >
    {#each shown.slice(0, STRIP) as rule (rule.id)}
      <span class="face mini rule-card m-card">
        <RuleFace text={rule.criteria.english} side="criteria" />
      </span>
    {/each}
    <span class="fill"></span>
    {#if shown.length > STRIP}<span class="more">+{shown.length - STRIP}</span>{/if}
    <span class="chev key" class:up={expanded}><Icon name="chevron" size={18} stroke={2.2} /></span>
  </button>
  {#if expanded}
    <button class="scrim" aria-label={t.min.close} onclick={() => (expanded = false)}></button>
    <div class="list drop">{@render list()}</div>
  {/if}
{/if}

<style>
  .face {
    position: relative;
    display: block;
    flex: none;
    aspect-ratio: 1;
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
    padding: 0 4px 0 8px;
    border: 0;
    border-radius: 16px;
    background: var(--m-surface);
    color: var(--m-text);
    overflow: hidden;
    cursor: pointer;
  }
  .mini {
    width: 36px;
  }
  .fill {
    flex: 1;
  }
  .more {
    font: 700 14px var(--m-font);
    color: var(--m-muted);
  }
  .chev {
    display: grid;
    place-items: center;
    flex: none;
    color: var(--m-muted);
    transition: rotate 160ms;
  }
  .chev.up {
    rotate: 180deg;
  }
  .chev.key {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    background: var(--m-raised);
    color: inherit;
  }
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 29;
    border: 0;
    background: var(--m-scrim);
    cursor: default;
  }
  .list {
    --face: 74px;
    --open: 104px;
    display: flex;
    flex-direction: column;
  }
  .drop {
    --face: 78px;
    --open: 132px;
    position: fixed;
    inset: 0 0 auto;
    z-index: 30;
    max-height: var(--app-h);
    overflow: auto;
    padding: 76px 16px 18px;
    border-radius: 0 0 24px 24px;
    background: var(--m-surface);
    animation: drop 180ms ease-out;
  }
  @keyframes drop {
    from {
      transform: translateY(-24px);
      opacity: 0;
    }
  }
  h2 {
    margin: 0 0 8px;
    font: 800 19px var(--m-font);
  }
  ul {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .rule.on {
    margin: 4px -8px;
    padding: 0 8px 8px;
    border-radius: 16px;
    background: var(--m-raised);
  }
  .row,
  .then {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    padding: 6px 0;
    border: 0;
    background: none;
    color: inherit;
    font: 400 15px/1.4 var(--m-font);
    text-align: left;
  }
  .row {
    cursor: pointer;
  }
  .row:focus-visible {
    outline: 2px solid var(--m-accent);
    border-radius: 10px;
  }
  .then {
    animation: turn 220ms ease-out;
  }
  @keyframes turn {
    from {
      opacity: 0;
      translate: 0 -10px;
    }
  }
  .row .face,
  .then .face {
    width: var(--face);
    transition: width 160ms;
  }
  .on .face {
    width: var(--open);
  }
  .words {
    flex: 1;
    min-width: 0;
  }
  /* a wall of text: its beginning, and opened all of the other card in small print */
  .words.fine {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 4;
    line-clamp: 4;
  }
  .then.fine {
    display: block;
    font-size: 12px;
  }
  .then.fine .face {
    float: left;
    width: var(--face);
    margin: 4px 10px 4px 0;
  }
  .remove {
    padding: 0;
  }
  .own {
    margin-top: 8px;
  }
  .add {
    margin-top: 12px;
    color: var(--m-accent);
  }
  /* a narrow column (a phone on its side): smaller, and the row itself says that it opens */
  .col {
    container-type: inline-size;
  }
  @container (max-width: 230px) {
    .list {
      --face: 54px;
      --open: 76px;
    }
    .row,
    .then {
      gap: 10px;
      font-size: 13px;
      line-height: 1.3;
    }
    .row .chev,
    .add :global(svg) {
      display: none;
    }
    .add,
    .own {
      padding: 0 8px;
      font-size: 14px;
    }
  }
</style>
