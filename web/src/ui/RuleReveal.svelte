<script lang="ts">
  import { session } from "$app/session.svelte";
  import { runRuleReveal } from "$ui/ruleReveal";
  import type { RuleInfo } from "$protocol/generated/RuleInfo";
  import { t } from "$i18n/en";
  import { ruleWording } from "$ui/ruleWording";
  import RuleFace from "$ui/RuleFace.svelte";
  import { arriving } from "$ui/arrivals.svelte";

  let { rule, done }: { rule: RuleInfo; done: () => void } = $props();
  let flipped = $state(0);
  let first: HTMLElement | undefined = $state();

  $effect(() => runRuleReveal((turned) => (flipped = turned), finish));

  let finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    // fly this very card into its (still empty) slot in the rules rack; it shows up there on landing
    const face = first?.querySelector<HTMLElement>(".fc");
    const from = face?.getBoundingClientRect();
    const to = document
      .querySelector<HTMLElement>(`[data-slot="${String(rule.id)}"]`)
      ?.getBoundingClientRect();
    // the reveal unmounts before the card lands, taking its props with it
    const id = rule.id;
    const land = () => arriving.delete(id);
    if (face && from && to) {
      const flyer = face.cloneNode(true) as HTMLElement;
      flyer.classList.add("rule-flyer");
      // the page is scaled to fit the screen (ui/zoom), and so is the flyer: measure in its pixels
      const zoom = face.currentCSSZoom || 1;
      const px = (length: number) => `${String(length / zoom)}px`;
      // inline, not !important CSS: the face's own inset would otherwise stretch it
      flyer.style.inset = "auto";
      Object.assign(flyer.style, {
        zoom: String(zoom),
        left: px(from.left),
        top: px(from.top),
        width: px(from.width),
        height: px(from.height),
      });
      document.body.append(flyer);
      // the rack card sits 4px inside its slot; scaling keeps the text in proportion
      const inset = 4 * zoom;
      const scale = (to.width - 2 * inset) / from.width;
      flyer
        .animate(
          [
            { transform: "translate(0, 0) scale(1)" },
            {
              transform: `translate(${px(to.left + inset - from.left)}, ${px(to.top + inset - from.top)}) scale(${String(scale)})`,
            },
          ],
          {
            // animations off (the page is `still`): straight into the slot
            duration: document.documentElement.classList.contains("still") ? 1 : 480,
            easing: "cubic-bezier(.5,0,.2,1)",
            fill: "forwards",
          },
        )
        .finished.then(() => {
          land();
          flyer.remove();
        })
        .catch(() => {
          land();
          flyer.remove();
        });
    } else land();
    done();
  }
</script>

<div
  class="reveal"
  class:scripted={session.scripted}
  data-tutorial="reveal"
  role="dialog"
  aria-label={t.game.newRule}
  tabindex="-1"
  onclick={session.scripted ? undefined : finish}
  onkeydown={session.scripted ? undefined : finish}
>
  <div class="pair" data-tutorial="new-cards" class:fine={ruleWording(rule.rule.english).fine}>
    <div class="rc" class:flip={flipped >= 1} bind:this={first}>
      <div class="in">
        <div class="bk crit"></div>
        <div class="fc crit rule-card">
          <RuleFace text={rule.criteria.english} side="criteria" />
        </div>
      </div>
    </div>
    <div class="rc" class:flip={flipped >= 2}>
      <div class="in">
        <div class="bk eff"></div>
        <div class="fc eff rule-card">
          <RuleFace text={rule.rule.english} side="effect" />
        </div>
      </div>
    </div>
  </div>
  <div class="cap">{t.game.newRule}{session.scripted ? "" : ` · ${t.game.continue}`}</div>
</div>

<style>
  /* centred on the table (the stage in ui/Game.svelte), not on the screen: the columns beside it are
     not equally wide */
  .reveal {
    position: absolute;
    inset: 0;
    z-index: 60;
    display: grid;
    place-content: center;
    cursor: pointer;
    animation: fade 200ms;
  }
  /* but all of the screen goes dark, and takes the click */
  .reveal::before {
    content: "";
    position: fixed;
    inset: 0;
    background: rgb(5 4 8 / 62%);
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
  .pair {
    position: relative;
    display: flex;
    gap: 22px;
  }
  .rc {
    width: min(220px, 38vw);
    aspect-ratio: 1;
    perspective: 900px;
    animation: fly 420ms cubic-bezier(0.2, 1.2, 0.4, 1);
  }
  :global(:root.big-text) .pair:not(.fine) .rc {
    width: min(340px, 38vw);
  }
  /* a wall of text: as big as the table allows */
  .fine .rc {
    width: min(390px, 38vw);
  }
  @keyframes fly {
    from {
      transform: translateY(40vh) rotate(-10deg) scale(0.5);
    }
  }
  .in {
    position: relative;
    width: 100%;
    height: 100%;
    transform-style: preserve-3d;
    transition: transform 550ms cubic-bezier(0.3, 1.25, 0.4, 1);
  }
  .flip .in {
    transform: rotateY(180deg);
  }
  .bk,
  .fc {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    text-align: center;
    backface-visibility: hidden;
    /* the card's own corner (theme/art/scans.ts CARD_CORNER) */
    border-radius: 6.71%;
    box-shadow: 0 6px 0 rgb(0 0 0 / 40%);
  }
  .bk.crit {
    background: var(--art-criteria-back) center / cover no-repeat;
  }
  .bk.eff {
    background: var(--art-effect-back) center / cover no-repeat;
  }
  .fc {
    transform: rotateY(180deg);
    color: var(--ink);
    font: 500 17px/1.25 var(--font-body);
    padding: 20px;
  }
  .fc.crit {
    background: var(--art-criteria-front) center / cover no-repeat;
  }
  .fc.eff {
    background: var(--art-effect-front) center / cover no-repeat;
  }
  /* (the tutorial's own button goes on) */
  .reveal.scripted {
    cursor: default;
  }
  .cap {
    position: absolute;
    bottom: 12%;
    left: 0;
    right: 0;
    text-align: center;
    color: var(--muted);
    font: 11px var(--font-pix);
  }
  :global(:root.big-text) .cap {
    bottom: 21%;
    color: var(--fg);
    font-size: 17px;
  }
  :global(.rule-flyer) {
    position: fixed !important;
    z-index: 70 !important;
    transform-origin: 0 0;
    pointer-events: none;
  }
</style>
