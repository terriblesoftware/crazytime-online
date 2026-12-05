<script lang="ts">
  import type { RuleInfo } from "$protocol/generated/RuleInfo";
  import { t } from "$i18n/en";
  import RuleText from "$ui/RuleText.svelte";
  import { arriving } from "$ui/arrivals.svelte";

  let { rule, done }: { rule: RuleInfo; done: () => void } = $props();
  let flipped = $state(0);
  let first: HTMLElement | undefined = $state();

  $effect(() => {
    const timers = [
      setTimeout(() => (flipped = 1), 350),
      setTimeout(() => (flipped = 2), 650),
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
      // inline, not !important CSS: the face's own inset would otherwise stretch it
      flyer.style.inset = "auto";
      Object.assign(flyer.style, {
        left: `${String(from.left)}px`,
        top: `${String(from.top)}px`,
        width: `${String(from.width)}px`,
        height: `${String(from.height)}px`,
      });
      document.body.append(flyer);
      // the rack card sits 4px inside its slot; scaling keeps the text in proportion
      const scale = (to.width - 8) / from.width;
      const dx = to.left + 4 - from.left;
      const dy = to.top + 4 - from.top;
      flyer
        .animate(
          [
            { transform: "translate(0, 0) scale(1)" },
            { transform: `translate(${String(dx)}px, ${String(dy)}px) scale(${String(scale)})` },
          ],
          { duration: 480, easing: "cubic-bezier(.5,0,.2,1)", fill: "forwards" },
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
  role="dialog"
  aria-label={t.game.newRule}
  tabindex="-1"
  onclick={finish}
  onkeydown={finish}
>
  <div class="pair">
    <div class="rc" class:flip={flipped >= 1} bind:this={first}>
      <div class="in">
        <div class="bk crit"></div>
        <div class="fc crit">
          <span class="text"><span><RuleText text={rule.criteria.english} /></span></span>
        </div>
      </div>
    </div>
    <div class="rc" class:flip={flipped >= 2}>
      <div class="in">
        <div class="bk eff"></div>
        <div class="fc eff"><span class="text">{rule.rule.english}</span></div>
      </div>
    </div>
  </div>
  <div class="cap">{t.game.newRule} · {t.game.continue}</div>
</div>

<style>
  .reveal {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: grid;
    place-items: center;
    background: rgb(5 4 8 / 62%);
    cursor: pointer;
    animation: fade 200ms;
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
  .pair {
    display: flex;
    gap: 22px;
  }
  .rc {
    width: min(220px, 38vw);
    aspect-ratio: 1;
    perspective: 900px;
    animation: fly 420ms cubic-bezier(0.2, 1.2, 0.4, 1);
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
  }
  .bk,
  .fc {
    border-radius: 6%;
    box-shadow: 0 6px 0 rgb(0 0 0 / 40%);
  }
  .bk.crit {
    background:
      var(--art-criteria-back) center / cover no-repeat,
      var(--crit);
  }
  .bk.eff {
    background:
      var(--art-effect-back) center / cover no-repeat,
      var(--eff);
  }
  .fc {
    transform: rotateY(180deg);
    color: var(--ink);
    font: 500 17px/1.25 var(--font-body);
    padding: 20px;
  }
  .fc.crit {
    background:
      var(--art-criteria-front) center / cover no-repeat,
      var(--crit);
  }
  .fc.eff {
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
    padding: 10px 12px;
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
  :global(.rule-flyer) {
    position: fixed !important;
    z-index: 70 !important;
    transform-origin: 0 0;
    pointer-events: none;
  }
</style>
