<script lang="ts">
  import { session } from "$app/session.svelte";
  import { runRuleReveal } from "$ui/ruleReveal";
  import { ruleWording } from "$ui/ruleWording";
  import type { RuleInfo } from "$protocol/generated/RuleInfo";
  import { t } from "$i18n/en";
  import RuleFace from "$ui/RuleFace.svelte";
  import { arriving } from "$ui/arrivals.svelte";
  import RuleSentence from "$ui/minimal/RuleSentence.svelte";

  /**
   * A new rule comes into play (minimal look): when and then, each a card that turns over with its
   * words beside it (under it where the screen is wide). Tap or any key continues; until then the
   * rule stays out of the rules bar.
   */
  let { rule, done }: { rule: RuleInfo; done: () => void } = $props();
  let flipped = $state(0);
  /** a wall of text: it is on the cards alone, and they are as big as they can be */
  const fine = $derived(ruleWording(rule.rule.english).fine === true);

  $effect(() => runRuleReveal((turned) => (flipped = turned), finish));

  let finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    arriving.delete(rule.id);
    done();
  }
</script>

<button
  class="reveal"
  class:fine
  class:scripted={session.scripted}
  data-tutorial="reveal"
  aria-label={t.game.continue}
  onclick={session.scripted ? undefined : finish}
>
  <span class="all">
    <span class="title">{t.min.newRule}</span>
    <span class="halves" data-tutorial="new-cards">
      {#each [["criteria", rule.criteria.english, t.min.when], ["effect", rule.rule.english, t.min.then]] as const as [side, text, label], i (side)}
        <span class="half {side}" class:up={flipped > i}>
          <span class="card">
            <span class="back"></span>
            <span class="face rule-card"><RuleFace {text} {side} /></span>
          </span>
          <span class="words">
            <strong>{label}</strong>{#if !fine}<RuleSentence english={text} {side} />{/if}
          </span>
        </span>
      {/each}
    </span>
    <span class="m-btn primary">{t.min.gotIt}</span>
  </span>
</button>

<style>
  .reveal {
    /* over the game view (its parent: the stage, or the whole screen on a phone) */
    position: absolute;
    container-type: size;
    inset: 0;
    z-index: 60;
    padding: 0;
    border: 0;
    background: color-mix(in srgb, var(--m-bg) 96%, transparent);
    color: var(--m-text);
    font: 500 17px/1.4 var(--m-font);
    text-align: left;
    cursor: pointer;
    animation: fade 200ms;
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
  .all {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: clamp(12px, 3cqh, 26px);
    width: min(100%, 460px);
    height: 100%;
    margin: 0 auto;
    padding: 20px;
  }
  .title {
    font: 900 clamp(28px, 5cqh, 40px) / 1 var(--m-font);
    letter-spacing: -0.02em;
  }
  .halves {
    display: grid;
    gap: clamp(12px, 3cqh, 26px);
  }
  .half {
    display: flex;
    align-items: center;
    gap: 18px;
  }
  .half.effect {
    flex-direction: row-reverse;
  }
  .words {
    flex: 1;
    min-width: 0;
    opacity: 0;
    transition: opacity 240ms 160ms;
  }
  .up .words {
    opacity: 1;
  }
  strong {
    display: block;
    margin-bottom: 4px;
    font: 900 26px/1.1 var(--m-font);
    color: var(--m-accent);
  }
  .card {
    position: relative;
    display: block;
    flex: none;
    width: min(52cqw, 30cqh, 200px);
    aspect-ratio: 1;
    transform-style: preserve-3d;
    transition: transform 420ms cubic-bezier(0.3, 1.3, 0.5, 1);
    transform: rotateY(180deg);
  }
  .up .card {
    transform: none;
  }
  .face,
  .back {
    position: absolute;
    inset: 0;
    display: block;
    backface-visibility: hidden;
    /* a shadow round the card's own corner (theme/art/scans.ts CARD_CORNER). Not a filter:
       a filter flattens the side, and its back would show the front mirrored */
    border-radius: 6.71%;
    box-shadow: 0 10px 18px rgb(0 0 0 / 30%);
  }
  /* (Firefox hides the reverse only of a side that is itself turned, if by nothing) */
  .face {
    transform: rotateY(0deg);
  }
  .back {
    transform: rotateY(180deg);
    background: center / cover;
  }
  .criteria .back {
    background-image: var(--art-criteria-back);
  }
  .effect .back {
    background-image: var(--art-effect-back);
  }
  /* a wall of text: only "when" and "then" beside the cards, which get all the room there is (what is
     taken off: those words; the title, the gaps and the tutorial's box) */
  .fine .all {
    width: min(100%, 620px);
  }
  .fine .half {
    gap: 12px;
  }
  .fine .words {
    flex: none;
  }
  .fine .card {
    width: min(100cqw - 132px, (89cqh - 170px) / 2);
  }
  /* (the tutorial goes on from its own box, at the bottom) */
  .reveal.scripted {
    cursor: default;
  }
  .scripted .all {
    padding-bottom: 150px;
  }
  .scripted .m-btn {
    display: none;
  }
  /* a wide view: the two side by side, the words under their card */
  @container (min-aspect-ratio: 1) {
    .all {
      width: min(100%, 580px);
    }
    .halves {
      grid-template-columns: 1fr 1fr;
      align-items: start;
      gap: 28px;
    }
    .half,
    .half.effect {
      flex-direction: column;
      align-items: stretch;
      gap: 14px;
    }
    .card {
      width: min(100%, 42cqh);
    }
    .fine .all {
      width: min(100%, 840px);
    }
    .fine .card {
      width: min(100%, 62cqh, 100cqh - 290px);
    }
  }
  /* phones on their side: room for the cards beside their words only */
  @container (min-aspect-ratio: 1) and (max-height: 460px) {
    .reveal,
    .words {
      font-size: 14px;
    }
    .half,
    .half.effect {
      flex-direction: row;
      align-items: center;
    }
    .card {
      width: 38cqh;
    }
    .all {
      width: min(100%, 700px);
      gap: 10px;
    }
    strong {
      font-size: 19px;
    }
    /* (those are too large for that. The tutorial's box is not below them here) */
    .fine .all {
      padding-bottom: 20px;
    }
    .fine .half {
      flex-direction: column;
      align-items: stretch;
      gap: 6px;
    }
    .fine .card {
      width: min(100%, 62cqh);
    }
  }
</style>
