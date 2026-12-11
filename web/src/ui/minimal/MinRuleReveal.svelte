<script lang="ts">
  import type { RuleInfo } from "$protocol/generated/RuleInfo";
  import { t } from "$i18n/en";
  import RuleFace from "$ui/RuleFace.svelte";
  import { arriving } from "$ui/arrivals.svelte";
  import { plainRule } from "$ui/minimal/plain";

  /**
   * A new rule comes into play (minimal look): both its cards turn over side by side, with the rule
   * as one plain sentence. Tap or any key continues; until then the rule stays out of the rules bar.
   */
  let { rule, done }: { rule: RuleInfo; done: () => void } = $props();
  let flipped = $state(0);

  $effect(() => {
    const timers = [
      setTimeout(() => (flipped = 1), 300),
      setTimeout(() => (flipped = 2), 600),
      setTimeout(finish, 6500),
    ];
    const key = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      finish();
    };
    addEventListener("keydown", key, { capture: true });
    return () => {
      timers.forEach(clearTimeout);
      removeEventListener("keydown", key, { capture: true });
    };
  });

  let finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    arriving.delete(rule.id);
    done();
  }
</script>

<button class="reveal" aria-label={t.game.continue} onclick={finish}>
  <span class="title">{t.game.newRule}</span>
  <span class="pair">
    {#each [["criteria", rule.criteria.english, t.game.when], ["effect", rule.rule.english, t.game.then]] as const as [side, text, label], i (side)}
      <span class="col">
        <span class="card" class:up={flipped > i}>
          <span class="back {side}"></span>
          <span class="face rule-card"><RuleFace {text} {side} /></span>
        </span>
        <span class="label">{label}</span>
      </span>
    {/each}
  </span>
  <span class="text">{plainRule(rule)}</span>
  <span class="hint">{t.min.tapToContinue}</span>
</button>

<style>
  .reveal {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 18px;
    padding: 24px;
    border: 0;
    background: rgb(8 6 14 / 72%);
    color: #f4f1fa;
    font-family: var(--m-font);
    cursor: pointer;
    animation: fade 200ms;
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
  .title {
    font: 800 13px var(--m-font);
    letter-spacing: 0.14em;
  }
  .pair {
    display: flex;
    gap: 12px;
  }
  .col {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
  }
  .card {
    position: relative;
    display: block;
    width: min(42vw, 30vh, 240px);
    aspect-ratio: 1;
    transform-style: preserve-3d;
    transition: transform 420ms cubic-bezier(0.3, 1.3, 0.5, 1);
    transform: rotateY(180deg);
  }
  .card.up {
    transform: none;
  }
  .face,
  .back {
    position: absolute;
    inset: 0;
    border-radius: 9%;
    overflow: hidden;
    backface-visibility: hidden;
    box-shadow: 0 10px 30px rgb(0 0 0 / 45%);
  }
  .back {
    transform: rotateY(180deg);
    background: center / cover;
  }
  .back.criteria {
    background-image: var(--art-criteria-back);
  }
  .back.effect {
    background-image: var(--art-effect-back);
  }
  .face {
    display: block;
  }
  .label {
    font: 700 11px var(--m-font);
    letter-spacing: 0.12em;
    opacity: 0.75;
  }
  .text {
    max-width: 480px;
    font-size: 15px;
    line-height: 1.45;
    text-align: center;
  }
  .hint {
    font-size: 12px;
    opacity: 0.7;
  }
</style>
