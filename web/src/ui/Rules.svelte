<script lang="ts">
  import { session } from "$app/session.svelte";
  import type { RuleInfo } from "$protocol/generated/RuleInfo";
  import { t } from "$i18n/en";
  import RuleText from "$ui/RuleText.svelte";

  let { rules, host }: { rules: readonly RuleInfo[]; host: boolean } = $props();

  let column: HTMLElement | undefined = $state();
  let peek: { rule: RuleInfo; left: number; top: number; width: number } | null = $state(null);
  let confirming: number | null = $state(null);

  /** the two default rules cannot be removed (server rule) */
  const removable = (rule: RuleInfo) => host && rule.id > 1;

  function showPeek(rule: RuleInfo, anchor: HTMLElement) {
    if (!column || confirming === rule.id) return;
    const col = column.getBoundingClientRect();
    const box = anchor.getBoundingClientRect();
    const card = Math.max(120, Math.min(176, (col.width - 28) / 2));
    const width = card * 2 + 8;
    let left = box.left + box.width / 2 > col.left + col.width / 2 ? box.right - width : box.left;
    left =
      width > col.width - 12 ? col.left + 6 : Math.max(col.left + 6, Math.min(left, col.right - 6 - width));
    // just below the hovered card (above it if there is no room), so the card itself and its
    // remove button stay visible and clickable
    const below = box.bottom + 8;
    const top = below + card <= innerHeight - 8 ? below : Math.max(8, box.top - card - 8);
    peek = { rule, left, top, width: card };
  }
</script>

<aside class="rules pix" bind:this={column} aria-label={t.rules.title}>
  <h3 class="label">{t.rules.title}</h3>
  <div class="grid">
    {#each rules as rule (rule.id)}
      <div
        class="card crit"
        data-rule={rule.id}
        role="button"
        tabindex="0"
        onmouseenter={(e) => {
          showPeek(rule, e.currentTarget);
        }}
        onfocus={(e) => {
          showPeek(rule, e.currentTarget);
        }}
        onmouseleave={() => (peek = null)}
        onblur={() => (peek = null)}
      >
        <span class="text"><span><RuleText text={rule.criteria.english} /></span></span>
        {#if removable(rule)}
          <button
            class="x"
            aria-label={t.rules.remove}
            title={t.rules.remove}
            onclick={(e) => {
              e.stopPropagation();
              peek = null;
              confirming = rule.id;
            }}
          >
            X
          </button>
        {/if}
        {#if confirming === rule.id}
          <div class="confirm">
            {t.rules.confirm}
            <div>
              <button
                class="yes"
                onclick={() => {
                  session.send({ RemoveRule: rule.id });
                  confirming = null;
                }}
              >
                {t.rules.yes}
              </button>
              <!-- svelte-ignore a11y_autofocus -->
              <button class="no" autofocus onclick={() => (confirming = null)}>{t.rules.no}</button>
            </div>
          </div>
        {/if}
      </div>
    {/each}
    {#if host}
      <button class="add" onclick={() => session.send("AddNewRule")}>{t.rules.add}</button>
    {/if}
  </div>
</aside>

{#if peek}
  <div
    class="peek"
    style:left="{peek.left}px"
    style:top="{peek.top}px"
    style:--w="{peek.width}px"
    aria-hidden="true"
  >
    <div class="card crit big">
      <span class="text"><span><RuleText text={peek.rule.criteria.english} /></span></span><span class="k">
        {t.game.when}
      </span>
    </div>
    <div class="card eff big">
      <span class="text">{peek.rule.rule.english}</span><span class="k">{t.game.then}</span>
    </div>
  </div>
{/if}

<style>
  .rules {
    margin: 8px;
    padding: 12px;
    overflow: auto;
    min-height: 0;
  }
  h3 {
    margin: 0 0 10px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(86px, 1fr));
    gap: 8px;
    align-content: start;
  }
  .card {
    position: relative;
    aspect-ratio: 1;
    min-width: 0;
    background:
      var(--art-criteria-front) center / cover no-repeat,
      var(--crit);
    border-radius: 6%;
    color: var(--ink);
    font: 500 11px/1.2 var(--font-body);
    display: grid;
    place-items: center;
    text-align: center;
    padding: 6px;
    box-shadow: 0 2px 0 rgb(0 0 0 / 45%);
    overflow-wrap: anywhere;
    cursor: default;
    animation: deal 380ms cubic-bezier(0.2, 1.3, 0.4, 1);
  }
  @keyframes deal {
    from {
      transform: scale(0.4) rotate(-8deg);
      opacity: 0;
    }
  }
  .card.eff {
    background:
      var(--art-effect-front) center / cover no-repeat,
      var(--eff);
  }
  /* the white text panel; matches the blank panel in the art (tools/crop_cards.py RULE_PANEL) */
  .text {
    position: absolute;
    left: 12%;
    width: 76%;
    top: 48%;
    transform: translateY(-50%);
    min-height: 40%;
    display: grid;
    place-items: center;
    background: #fff;
    border-radius: 4.6%;
    padding: 4px 5px;
  }
  .card:hover {
    filter: brightness(1.05);
  }
  /* a small red remove key on the card's corner */
  .x {
    position: absolute;
    top: -6px;
    right: -6px;
    z-index: 2;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 2px solid #2a0806;
    border-radius: 6px;
    background: linear-gradient(#f26355, #c8342a);
    color: #fff;
    font: 700 11px var(--font-pix);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 35%),
      0 2px 0 #6e140d,
      0 3px 5px rgb(0 0 0 / 50%);
    display: none;
    cursor: pointer;
  }
  .x:hover {
    filter: brightness(1.12);
  }
  .card:hover .x,
  .card:focus-within .x {
    display: block;
  }
  .confirm {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    gap: 6px;
    background: rgb(29 24 38 / 95%);
    color: var(--face);
    font: 9px var(--font-pix);
  }
  .confirm div {
    display: flex;
    gap: 4px;
    justify-content: center;
  }
  .confirm button {
    border: 2px solid var(--face);
    background: none;
    font: 9px var(--font-pix);
    padding: 3px 5px;
  }
  .confirm .yes {
    background: var(--danger);
    border-color: var(--danger);
  }
  .add {
    aspect-ratio: 1;
    border: 3px dashed var(--frame);
    background: none;
    color: var(--muted);
    font: 10px var(--font-pix);
  }
  .add:hover {
    color: var(--fg);
    border-color: var(--frame-hi);
  }
  .peek {
    position: fixed;
    z-index: 40;
    display: flex;
    gap: 8px;
    pointer-events: none;
    filter: drop-shadow(0 10px 24px rgb(0 0 0 / 60%));
  }
  .big {
    width: var(--w);
    font-size: 14px;
    padding: 14px;
    animation: none;
  }
  .k {
    position: absolute;
    bottom: 7px;
    color: var(--face);
    text-shadow: 0 1px 0 rgb(0 0 0 / 70%);
    left: 0;
    right: 0;
    font: 8px var(--font-pix);
    opacity: 0.55;
  }
</style>
