<script lang="ts">
  import { session } from "$app/session.svelte";
  import { t } from "$i18n/en";
  import { hatch } from "$ui/hatch/hatch.svelte";
  import Icon from "$ui/minimal/Icon.svelte";
  import RuleFace from "$ui/RuleFace.svelte";
  import RuleSentence from "$ui/minimal/RuleSentence.svelte";
  import type { RuleSide } from "$ui/ruleWording";

  /**
   * The host makes a rule of the cards they pick (minimal look): every green card that is left, every
   * red one, and the two picked read out below, over the key that adds them. It stays open for
   * the next rule. What is left and what is picked is the classic hatch's own (hatch.svelte.ts).
   */
  let { rules }: { /** how many are in play */ rules: number } = $props();
  const M = t.min;
  const SIDES = [
    { side: "criteria", label: M.when, pick: M.pickGreen },
    { side: "effect", label: M.then, pick: M.pickRed },
  ] as const;

  /** the cards that can be picked, the picked one still in its place among them */
  const cards = (side: RuleSide) => {
    const left = new Set(hatch.pile(side));
    return hatch.all(side).filter((card) => left.has(card) || card === hatch.picked(side));
  };
  const ready = $derived(hatch.picked("criteria") !== null && hatch.picked("effect") !== null);

  function choose(side: RuleSide, card: string) {
    hatch.pick(side, hatch.picked(side) === card ? null : card);
    session.sfx("flip");
  }

  function keydown(event: KeyboardEvent) {
    if (event.key === "Escape") hatch.open = false;
  }

  let root: HTMLElement | undefined = $state();
  $effect(() => {
    root?.focus();
    // (still open: a turned phone only draws it anew, with what is picked)
    return () => {
      if (!hatch.open) hatch.reset();
    };
  });
</script>

<svelte:window onkeydown={keydown} />

<div
  class="maker"
  data-tutorial="cards"
  role="dialog"
  aria-labelledby="maker-title"
  tabindex="-1"
  bind:this={root}
>
  <header>
    <div>
      <h2 id="maker-title">{M.makeRule}</h2>
      <span>{M.rulesInPlay(rules)}</span>
    </div>
    <button
      class="close"
      data-tutorial="cards-close"
      aria-label={M.close}
      onclick={() => (hatch.open = false)}
    >
      <Icon name="close" size={20} />
    </button>
  </header>

  <div class="sides">
    {#each SIDES as { side, label } (side)}
      <section data-tutorial="pick-{side}">
        <h3>{label}</h3>
        <div class="cards {side}">
          {#each cards(side) as card (card)}
            {@const on = hatch.picked(side) === card}
            <button
              class="pick"
              class:on
              aria-pressed={on}
              aria-label={card}
              onclick={() => choose(side, card)}
            >
              <span class="face rule-card"><RuleFace text={card} {side} /></span>
            </button>
          {/each}
        </div>
      </section>
    {/each}
  </div>

  <footer>
    <!-- their room is always there, so nothing moves when a card is picked -->
    <dl>
      {#each SIDES as { side, label, pick } (side)}
        {@const card = hatch.picked(side)}
        <div>
          <dt>{label}</dt>
          <dd class:none={card === null}>
            {#if card === null}{pick}{:else}<RuleSentence english={card} {side} />{/if}
          </dd>
        </div>
      {/each}
    </dl>
    <button class="m-btn primary" data-tutorial="add-own" disabled={!ready} onclick={() => hatch.add()}>
      {M.addThisRule}
    </button>
  </footer>
</div>

<style>
  .maker {
    /* over the game view (its parent: the stage, or the whole screen on a phone) */
    position: absolute;
    container-type: size;
    inset: 0;
    z-index: 58;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    background: var(--m-bg);
    font: 500 15px/1.35 var(--m-font);
    outline: none;
    animation: up 180ms ease-out;
  }
  @keyframes up {
    from {
      opacity: 0;
      translate: 0 24px;
    }
  }
  header {
    flex: none;
    display: flex;
    align-items: center;
    gap: 14px;
  }
  h2 {
    margin: 0;
    font: 900 24px/1.1 var(--m-font);
    letter-spacing: -0.01em;
  }
  header div {
    flex: 1;
  }
  header span {
    color: var(--m-muted);
  }
  .close {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 0;
    border-radius: 14px;
    background: var(--m-raised);
    color: var(--m-text);
    cursor: pointer;
  }
  /* on a phone the green cards over the red ones */
  .sides {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-rows: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
  section {
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    border-radius: 18px;
    background: var(--m-surface);
    overflow: hidden;
  }
  h3 {
    margin: 0;
    padding: 12px 14px 8px;
    font: 800 17px/1.1 var(--m-font);
  }
  .cards {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    scrollbar-gutter: stable both-edges;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
    align-content: start;
    gap: 6px;
    padding: 0 4px 10px;
  }
  .pick {
    padding: 5px;
    border: 0;
    border-radius: 14px;
    background: none;
    cursor: pointer;
  }
  .pick:hover {
    background: var(--m-raised);
  }
  .pick.on {
    background: var(--m-accent);
  }
  .pick:focus-visible,
  .close:focus-visible {
    outline: 2px solid var(--m-text);
    outline-offset: -2px;
  }
  .face {
    position: relative;
    display: block;
    aspect-ratio: 1;
  }
  footer {
    flex: none;
    display: grid;
    gap: 12px;
  }
  dl {
    display: grid;
    gap: 6px 12px;
    margin: 0;
  }
  dl div {
    display: grid;
    grid-template-columns: 58px 1fr;
    /* three lines, whatever is picked: the longest card's words */
    height: 4.05em;
    overflow: hidden;
  }
  dt {
    font-weight: 800;
    color: var(--m-accent);
  }
  dd {
    margin: 0;
  }
  .none {
    color: var(--m-muted);
  }
  /* a wide view: side by side */
  @container (min-aspect-ratio: 3/4) {
    .sides {
      grid-template: minmax(0, 1fr) / repeat(2, minmax(0, 1fr));
    }
    dl {
      grid-template-columns: 1fr 1fr;
    }
  }
  /* a phone on its side: every bit of height for the cards */
  @container (max-height: 460px) {
    .maker > header div,
    h3 {
      display: none;
    }
    /* the way out, beside the key */
    header {
      position: absolute;
      right: 16px;
      bottom: 18px;
      z-index: 1;
    }
    footer .m-btn {
      margin-right: 56px;
    }
    dl {
      font-size: 13px;
    }
    dl div {
      grid-template-columns: 1fr;
    }
    dt {
      display: none;
    }
    .cards {
      padding-top: 8px;
    }
  }
</style>
