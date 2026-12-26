<script lang="ts">
  import { untrack } from "svelte";
  import { SvelteMap } from "svelte/reactivity";
  import { rackLayout, rackPlaces } from "$ui/rackLayout";
  // pointer positions are screen px; the page may be zoomed to fit the screen (ui/zoom)
  import { zoom } from "$ui/zoom.svelte";
  import { isBuiltInRule, panel } from "$ui/panel.svelte";
  import { session } from "$app/session.svelte";
  import type { RuleInfo } from "$protocol/generated/RuleInfo";
  import {
    DRAG_IDLE,
    cardDragStep,
    type CardDragEvent,
    type CardDragState,
    type CardSource,
    type DropTarget,
  } from "$input/cardDrag";
  import { SHRED_IDLE, isWaiting, shredStep, type ShredEvent, type ShredState } from "$input/shredder";
  import { t } from "$i18n/en";
  import CrtScreen from "$ui/CrtScreen.svelte";
  import RuleFace from "$ui/RuleFace.svelte";
  import { arriving } from "$ui/arrivals.svelte";
  import Hatch from "$ui/hatch/Hatch.svelte";
  import { hatch } from "$ui/hatch/hatch.svelte";

  /**
   * The rules wall: a riveted machine panel. Up top, a rack with the active rule cards. Below it,
   * a rule dispenser (a long engraved ADD RULE bar over its mail slot; host only) under a locked hatch,
   * behind which the host picks the cards of a rule themselves (hatch/Hatch.svelte), beside a card reader
   * holder sitting on a rack-mounted CRT. The CRT is off while the reader is empty (between matches a
   * clock melts and bounces about on it), and shows the
   * red effect card of the rule in the reader. At the bottom, a shredder slot and a cooling grille.
   * The host feeds the shredder a card (drop it in, or click the shredder to feed it the card in
   * the reader); after a confirmation the rule is removed and its card pulled into the wall
   * ($input/shredder).
   *
   * Clicking a rule moves it into the reader (its rack slot stays empty) until you click anywhere
   * else on the wall, the card itself, or another rule. Cards can be picked up and dragged into the
   * reader or the shredder ($input/cardDrag). Display only: the server owns the rules.
   */
  let {
    rules,
    host,
    waiting,
  }: {
    rules: readonly RuleInfo[];
    host: boolean;
    /** between matches: the CRT may play its screensaver */
    waiting: boolean;
  } = $props();

  // the rule in the reader is shared with the minimal look's opened rule (ui/panel.svelte.ts)
  const selectedId = $derived(panel.rule);
  let shredder: ShredState = $state(SHRED_IDLE);
  let dispensing = $state(false);
  let plate: HTMLElement | undefined = $state();
  let drag: CardDragState = $state(DRAG_IDLE);
  /** the lifted card's size, taken from the card that was picked up */
  let dragWidth = $state(0);

  const selected = $derived(rules.find((r) => r.id === selectedId) ?? null);
  const dragged = $derived.by(() => {
    const d = drag;
    return d.kind === "dragging" ? (rules.find((r) => r.id === d.id) ?? null) : null;
  });
  /** the two default rules cannot be removed (server rule) */
  const removable = (rule: RuleInfo) => host && !isBuiltInRule(rule);
  /** the rules of the cards at the shredder: a card is still being chewed when its rule is gone */
  const fedRules = new SvelteMap<number, RuleInfo>();
  /** the cards at (or going into) the shredder, with their rules */
  const fed = $derived(
    shredder.cards.flatMap((card) => {
      const rule = fedRules.get(card.id);
      return rule ? [{ card, rule }] : [];
    }),
  );
  $effect(() => {
    const ids = rules.map((r) => r.id);
    untrack(() => {
      shred({ type: "rules", ids });
    });
  });
  const asking = $derived(isWaiting(shredder));
  /** the rack: a rule's slot goes the moment the shredder starts on its card */
  const racked = $derived(
    rules.filter((r) => !shredder.cards.some((c) => c.id === r.id && c.phase === "chewing")),
  );
  /** a card is out of its place while it is lifted or at the shredder */
  const away = (id: number, from: CardSource) =>
    shredder.cards.some((c) => c.id === id) ||
    (drag.kind === "dragging" && drag.id === id && drag.from === from);
  /** how long the shredder takes to chew a card */
  const CHEW_MS = 1900;
  /** and until it pulls in the next one of a pile (the server takes 40 messages a second at most) */
  const NEXT_MS = 40;
  /** cards of a pile that have yet to go in */
  const pile: ReturnType<typeof setTimeout>[] = [];
  $effect(() => () => {
    for (const timer of pile) clearTimeout(timer);
  });

  function select(id: number | null) {
    if (id === selectedId) return;
    panel.rule = id;
    session.sfx("click");
  }

  function shred(event: ShredEvent) {
    const step = shredStep(shredder, event);
    shredder = step.state;
    const outcome = step.outcome;
    if (!outcome) return;
    switch (outcome.kind) {
      case "refused":
        session.sfx("deny");
        return;
      case "returned":
        // a card that came from the reader goes back into it; one from the rack, to the rack
        session.sfx("click");
        return;
      case "chewing": {
        if (selectedId !== null && outcome.ids.includes(selectedId)) panel.rule = null;
        // (without animations they are gone at once: kept out of the rack until the server has answered)
        const moving = session.settings.animations;
        const ms = moving ? CHEW_MS : 400;
        session.sfx("shuffle");
        const whole = ms + (outcome.ids.length - 1) * NEXT_MS;
        if (moving)
          for (let at = ms / 2; at < whole; at += ms / 2) setTimeout(() => session.sfx("shuffle"), at);
        outcome.ids.forEach((id, turn) => {
          const goIn = () => {
            // (all the rules may have been reset meanwhile)
            if (rules.some((r) => r.id === id)) session.send({ RemoveRule: id });
            setTimeout(() => {
              shred({ type: "chewed", id });
            }, ms);
          };
          if (turn === 0) {
            goIn();
            return;
          }
          pile.push(setTimeout(goIn, turn * NEXT_MS));
        });
        return;
      }
    }
  }

  function offer(rule: RuleInfo, from: CardSource) {
    fedRules.set(rule.id, rule);
    shred({ type: "offer", id: rule.id, from, allowed: removable(rule) });
  }

  /** clicking the shredder feeds it the card in the reader */
  function feedReaderCard() {
    if (selected) offer(selected, "reader");
    else session.sfx("deny");
  }

  function dispense() {
    if (!host) {
      session.sfx("deny");
      return;
    }
    // behind the open hatch it makes the rule of the two cards picked there
    if (!hatch.open) session.send("AddNewRule");
    else if (!hatch.add()) {
      session.sfx("deny");
      return;
    }
    dispensing = true;
    session.sfx("flip");
    setTimeout(() => (dispensing = false), 1100);
  }

  // ---------------------------------------------------------------- picking cards up

  function targetAt(x: number, y: number): DropTarget {
    for (const element of document.elementsFromPoint(x, y)) {
      if (element.closest(".reader")) return "reader";
      if (element.closest(".shredder")) return "shredder";
    }
    return null;
  }

  function feed(event: CardDragEvent) {
    const step = cardDragStep(drag, event);
    drag = step.state;
    const outcome = step.outcome;
    if (!outcome) return;
    const rule = rules.find((r) => r.id === outcome.id);
    if (!rule) return;
    if (outcome.kind === "click") {
      select(outcome.from === "reader" ? null : rule.id);
      return;
    }
    switch (outcome.target) {
      case "reader":
        select(rule.id);
        break;
      case "shredder":
        offer(rule, outcome.from);
        break;
      case null:
        // let go elsewhere: a card from the reader goes back to the rack
        if (outcome.from === "reader") select(null);
        break;
    }
  }

  function press(event: PointerEvent, rule: RuleInfo, from: CardSource) {
    if (event.button !== 0) return;
    event.preventDefault();
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    dragWidth = box.width;
    feed({
      type: "down",
      id: rule.id,
      from,
      x: event.clientX,
      y: event.clientY,
      grabX: event.clientX - box.left,
      grabY: event.clientY - box.top,
    });
    const stop = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", cancel);
    };
    const move = (e: PointerEvent) => {
      feed({ type: "move", x: e.clientX, y: e.clientY, over: targetAt(e.clientX, e.clientY) });
    };
    const up = (e: PointerEvent) => {
      stop();
      feed({ type: "up", over: targetAt(e.clientX, e.clientY) });
    };
    const cancel = () => {
      stop();
      feed({ type: "cancel" });
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", cancel);
  }

  function keyed(event: KeyboardEvent, rule: RuleInfo, from: CardSource) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    select(from === "reader" ? null : rule.id);
  }

  /** a click on the bare wall (not a card or control) takes the card out of the reader */
  function wallClick(event: MouseEvent) {
    const target = event.target as HTMLElement;
    if (target.closest("button, [data-rule], .shredder, .confirm")) return;
    select(null);
  }

  // the rack's cards: two or three to a row, filling its width (ui/rackLayout)
  let rackW = $state(0);
  let rackH = $state(0);
  /** the rack's padding and the gap between its cards (as in its style) */
  const RACK_PAD = 4;
  const RACK_GAP = 8;
  const layout = $derived(rackLayout(rackW - RACK_PAD * 2, RACK_GAP));
  const places = $derived(rackPlaces(racked.length, layout, rackH - RACK_PAD * 2, RACK_GAP));
</script>

<!-- clicking the bare wall ejects the card; Escape does the same from the keyboard -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<aside
  class="wall"
  aria-label={t.rules.title}
  onclick={wallClick}
  onkeydown={(e) => {
    if (e.key !== "Escape") return;
    if (asking) shred({ type: "cancel" });
    else select(null);
  }}
>
  <header class="plate"><span class="stencil">{t.rules.title}</span></header>

  <div
    class="rack"
    bind:clientWidth={rackW}
    bind:clientHeight={rackH}
    style:grid-template-columns="repeat({layout.columns}, {layout.size}px)"
  >
    {#each racked as rule (rule.id)}
      <!-- (the tutorial means the place: it is still there while the card is dragged) -->
      <div class="cell" data-slot={rule.id} data-tutorial="rule-{rule.id}">
        {#if rule.id !== selectedId && !away(rule.id, "rack") && !arriving.has(rule.id)}
          <div
            class="card rule-card"
            data-rule={rule.id}
            role="button"
            tabindex="0"
            aria-label={rule.criteria.english}
            onpointerdown={(e) => {
              press(e, rule, "rack");
            }}
            onkeydown={(e) => {
              keyed(e, rule, "rack");
            }}
          >
            <RuleFace text={rule.criteria.english} side="criteria" />
          </div>
        {/if}
      </div>
    {/each}
    <!-- places for the rules to come -->
    {#each { length: Math.max(0, places - racked.length) }, i (i)}<div class="cell empty"></div>{/each}
  </div>

  <div class="machine">
    <div class="feed">
      <div class="dispenser">
        <!-- the locked hatch where the host makes their own rules -->
        <div class="lockplate" bind:this={plate} aria-hidden="true">
          <span class="hinge top"></span>
          <span class="hinge bottom"></span>
          <svg class="lock" viewBox="0 0 24 24" shape-rendering="crispEdges">
            <circle cx="12" cy="12.8" r="11.2" fill="#05040a" opacity="0.6" />
            <circle cx="12" cy="12" r="11" fill="#07050c" />
            <circle cx="12" cy="12" r="10" fill="#4a4556" />
            <circle cx="11.3" cy="11.3" r="9" fill="#c9c3d4" />
            <circle cx="12" cy="12" r="8.6" fill="#8c86a0" />
            <circle cx="12" cy="12" r="6.4" fill="#2a2433" />
            <circle cx="12.6" cy="12.6" r="5.8" fill="#4a4556" />
            <circle cx="12" cy="12" r="5.6" fill="#5d5675" />
            <!-- the keyway -->
            <circle cx="12" cy="10" r="2" fill="#07050c" />
            <rect x="11" y="10" width="2" height="6" fill="#07050c" />
            <rect x="13" y="10" width="1" height="6" fill="#2a2433" />
          </svg>
        </div>
        {#if plate}<Hatch {plate} {host} />{/if}
        <button
          class="bar"
          data-tutorial="add-rule"
          class:locked={!host}
          title={host ? t.rules.dispenseHint : t.rules.hostOnly}
          onclick={dispense}
        >
          <span class="engraved">{t.rules.dispense}</span>
        </button>
        <div class="mouth" class:busy={dispensing}>
          <span class="slit"></span>
          <!-- the new card comes out of the slit: hidden above its lip, in front of what is below -->
          <span class="exit" aria-hidden="true"><span class="ejected"></span></span>
        </div>
      </div>

      <div class="holder">
        <div
          class="reader"
          data-tutorial="reader"
          class:over={drag.kind === "dragging" && drag.over === "reader"}
          role="region"
          aria-label={t.rules.reader}
          title={t.rules.reader}
        >
          {#if selected && !away(selected.id, "reader")}
            {#key selected.id}
              <div
                class="card rule-card inserted"
                data-rule={selected.id}
                role="button"
                tabindex="0"
                aria-label={selected.criteria.english}
                onpointerdown={(e) => {
                  press(e, selected, "reader");
                }}
                onkeydown={(e) => {
                  keyed(e, selected, "reader");
                }}
              >
                <RuleFace text={selected.criteria.english} side="criteria" />
              </div>
            {/key}
          {/if}
        </div>
        <span class="ledge" aria-hidden="true"></span>
      </div>
    </div>

    <div class="monitor">
      <span class="handle" aria-hidden="true"></span>
      <div class="bezel">
        <span class="tape">
          {t.rules.sticker.before} <u>{t.rules.sticker.stress}</u>
          {t.rules.sticker.after}
        </span>
        <div class="funnel" data-tutorial="rule-text">
          <CrtScreen thenText={selected?.rule.english ?? null} {waiting} />
        </div>
        <div class="controls" aria-hidden="true">
          <span class="led"></span>
          <span class="knob"></span>
          <span class="knob"></span>
        </div>
      </div>
      <span class="handle" aria-hidden="true"></span>
    </div>

    <div
      class="shredder"
      data-tutorial="shredder"
      class:over={drag.kind === "dragging" && drag.over === "shredder"}
      role="button"
      tabindex="0"
      aria-label={t.rules.shredHint}
      title={t.rules.shredHint}
      onclick={feedReaderCard}
      onkeydown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          feedReaderCard();
        }
      }}
    >
      {#if asking}
        <div class="yn">
          <span class="ask" data-tutorial="shred-ask" role="alert">{t.rules.shredAsk}</span>
          <button
            class="key yes"
            data-tutorial="shred-yes"
            aria-label={t.rules.shredYes}
            title={t.rules.shredYes}
            onclick={(e) => {
              e.stopPropagation();
              shred({ type: "confirm" });
            }}
          >
            <svg viewBox="0 0 10 10" shape-rendering="crispEdges" aria-hidden="true">
              <path fill="currentColor" d="M8 1h2v2H9v2H8v1H7v2H6v1H4V8H3V7H2V6H1V4h2v1h1v1h1V4h1V3h1V2h1z" />
            </svg>
          </button>
          <!-- svelte-ignore a11y_autofocus -->
          <button
            class="key no"
            data-tutorial="shred-no"
            aria-label={t.rules.shredNo}
            title={t.rules.shredNo}
            autofocus
            onclick={(e) => {
              e.stopPropagation();
              shred({ type: "cancel" });
            }}
          >
            <svg viewBox="0 0 10 10" shape-rendering="crispEdges" aria-hidden="true">
              <path
                fill="currentColor"
                d="M1 1h2v1h1v1h2V2h1V1h2v2H8v1H7v2h1v1h1v2H7V8H6V7H4v1H3v1H1V7h1V6h1V4H2V3H1z"
              />
            </svg>
          </button>
        </div>
      {:else}
        <span aria-hidden="true"></span>
      {/if}
      <div class="throat">
        <!-- cards in the slot, in layers, the newest in front: only the part above the slot shows -->
        {#each fed as { card, rule } (card.id)}
          <div
            class="feeder"
            style:--x={card.lie.x}
            style:--lean="{card.lie.lean * 6}deg"
            style:--sunk="{12 + card.lie.depth * 18}%"
            style:--wait="{card.turn * NEXT_MS}ms"
            aria-hidden="true"
          >
            <div class="card rule-card fed-card" class:chewing={card.phase === "chewing"}>
              <RuleFace text={rule.criteria.english} side="criteria" />
            </div>
          </div>
        {/each}
        <span class="slot"></span>
      </div>
    </div>

    <div class="grille" aria-hidden="true"></div>
  </div>
</aside>

{#if dragged && drag.kind === "dragging"}
  <div
    class="card rule-card lifted"
    style:left="{(drag.x - drag.grabX) / zoom.value}px"
    style:top="{(drag.y - drag.grabY) / zoom.value}px"
    style:width="{dragWidth / zoom.value}px"
    style:--size="{dragWidth / zoom.value}px"
    aria-hidden="true"
  >
    <RuleFace text={dragged.criteria.english} side="criteria" />
  </div>
{/if}

<style>
  /* ------------------------------------------------------------------ the wall */
  .wall {
    container-type: inline-size;
    margin: 8px;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px;
    position: relative;
    background:
      var(--screw-a) 6px 6px / 10px 10px no-repeat,
      var(--screw-b) calc(100% - 6px) 6px / 10px 10px no-repeat,
      var(--screw-c) 6px calc(100% - 6px) / 10px 10px no-repeat,
      var(--screw-d) calc(100% - 6px) calc(100% - 6px) / 10px 10px no-repeat,
      var(--noise),
      #211a33;
    background-blend-mode: normal, normal, normal, normal, overlay, normal;
    border: var(--px) solid #07050c;
    box-shadow:
      inset var(--px) var(--px) 0 #4a4068,
      inset calc(var(--px) * -1) calc(var(--px) * -1) 0 #0f0b19,
      0 var(--px) 0 #07050c;
  }
  .plate {
    padding: 4px 10px;
    margin: 0 10px;
    background: #15101f;
    border: 2px solid #07050c;
    box-shadow:
      inset 0 2px 0 #000,
      0 2px 0 #3a3150;
  }
  .stencil {
    font: 700 12px var(--font-pix);
    color: #cfc6e4;
    letter-spacing: 0.15em;
  }
  :global(:root.big-text) .stencil {
    font-size: 15px;
  }
  :global(:root.strong-contrast) .wall {
    background: #0c0915;
  }
  /* letters cut into metal: dark holes with a lit lower lip */
  .engraved {
    font: 700 9px var(--font-pix);
    letter-spacing: 0.2em;
    color: #241d30;
    text-shadow:
      0 1px 0 rgb(255 255 255 / 45%),
      0 -1px 0 rgb(0 0 0 / 35%);
    white-space: nowrap;
  }

  :global(:root.big-text) .engraved {
    color: #120d1c;
    font-size: 13px;
    letter-spacing: 0.06em;
  }
  :global(:root.strong-contrast) .engraved {
    color: #000;
    text-shadow: none;
  }

  /* ------------------------------------------------------------------ rule cards */
  /* hard plastic cards: a thin dark rim, a crisp glossy edge and a hard diagonal sheen */
  .card {
    position: absolute;
    inset: 4px;
    display: grid;
    place-items: center;
    padding: 6px;
    /* the whole printed card (rounded corners included) in a thin rigid plastic rim */
    background: var(--art-criteria-front) center / cover no-repeat;
    border-radius: 6.71%;
    /* the rim sits outside the card, so the art (and the text panel on it) keeps its own frame */
    box-shadow:
      0 0 0 2px #1b1126,
      inset 1px 1px 0 rgb(255 255 255 / 55%),
      inset -1px -1px 0 rgb(0 0 0 / 40%),
      0 4px 0 #07050c;
    color: var(--ink);
    font: 500 10px/1.2 var(--font-body);
    text-align: center;
    overflow-wrap: anywhere;
    cursor: grab;
    touch-action: none;
    user-select: none;
  }
  .card::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: linear-gradient(135deg, rgb(255 255 255 / 16%) 0 22%, transparent 22% 100%);
    pointer-events: none;
  }
  .card:hover {
    filter: brightness(1.06);
  }
  /* a card in the hand, following the pointer */
  .lifted {
    position: fixed;
    inset: auto;
    z-index: 60;
    aspect-ratio: 1;
    font-size: clamp(10px, calc(var(--size) * 0.085), 15px);
    cursor: grabbing;
    pointer-events: none;
    transform: rotate(-4deg) scale(1.06);
    filter: drop-shadow(6px 10px 0 rgb(0 0 0 / 45%));
    animation: none;
  }

  /* ------------------------------------------------------------------ the rack */
  /* the columns and card size come from ui/rackLayout (set on the element) */
  .rack {
    /* its height is the wall's leftover, never its cards' (they are sized from it) */
    flex: 1 1 0;
    min-height: 90px;
    overflow: auto;
    display: grid;
    gap: 8px;
    align-content: start;
    justify-content: center;
    padding: 4px;
  }
  /* every rack spot is a recess in the wall */
  .cell {
    position: relative;
    aspect-ratio: 1;
    min-width: 0;
    background: #0d0a15;
    box-shadow:
      inset 3px 3px 0 #000,
      inset -2px -2px 0 #3a3150;
  }

  /* a shallower recess, with a notch to lift a card out by */
  .empty {
    background:
      linear-gradient(#0d0a15, #0d0a15) 50% 100% / 26% 7px no-repeat,
      #15101f;
    box-shadow:
      inset 3px 3px 0 #0a0711,
      inset -2px -2px 0 #342b49;
  }

  /* ------------------------------------------------------------------ the machine */
  .machine {
    flex: 0 0 auto;
    display: grid;
  }
  .feed {
    position: relative;
    z-index: 4;
    display: grid;
    grid-template-columns: 1fr 1.35fr;
    gap: 12px;
    align-items: end;
    padding: 0 14px;
  }

  /* the dispenser: a long, thin engraved bar above the output mail slot */
  .dispenser {
    position: relative;
    display: grid;
    grid-template-rows: 1fr auto auto;
    gap: 8px;
    align-self: stretch;
    padding-bottom: 14px;
  }
  /* a hatch in the wall, hinged on its left and held shut by the lock near its top (no screws:
     the key is what opens it: hatch/Hatch.svelte) */
  .lockplate {
    position: relative;
    display: grid;
    justify-items: center;
    align-content: start;
    padding-top: 14px;
    min-height: 60px;
    background: var(--noise), #262038;
    background-blend-mode: overlay, normal;
    border: 2px solid #07050c;
    /* the gap around the door */
    outline: 2px solid #0d0a15;
    box-shadow:
      inset 2px 2px 0 #3d3454,
      inset -2px -2px 0 #120e1b,
      0 2px 0 #07050c;
  }
  .lock {
    width: 34px;
    height: 34px;
  }
  .hinge {
    position: absolute;
    left: -6px;
    width: 6px;
    height: 16px;
    border: 2px solid #07050c;
    border-right: 0;
    background: #8c86a0;
    box-shadow:
      inset 1px 0 0 #c9c3d4,
      inset 0 -2px 0 #4a4556;
  }
  .hinge.top {
    top: 10px;
  }
  .hinge.bottom {
    bottom: 10px;
  }
  .mouth {
    position: relative;
    height: 30px;
    background: #2b2340;
    border: 3px solid #07050c;
    box-shadow:
      inset 3px 3px 0 #4c4268,
      inset -3px -3px 0 #120e1c;
    display: grid;
    place-items: center;
  }
  .slit {
    width: 80%;
    height: 7px;
    background: #000;
    box-shadow:
      0 -2px 0 #120e1c,
      0 2px 0 #5c5278;
  }
  /* everything above the slit's lower edge is inside the machine */
  .exit {
    position: absolute;
    left: 0;
    right: 0;
    top: calc(50% + 2px);
    height: 120px;
    overflow: hidden;
    pointer-events: none;
    z-index: 6;
  }
  .ejected {
    position: absolute;
    left: 50%;
    top: 0;
    width: 66%;
    aspect-ratio: 1;
    background: var(--art-criteria-back) center / cover no-repeat border-box;
    border: 2px solid #1b1126;
    border-radius: 6.71%;
    box-shadow: inset 1px 1px 0 rgb(255 255 255 / 40%);
    transform: translate(-50%, -102%);
  }
  /* pushed out in jerks by the rollers, hangs a moment, then is pulled off (to the reader) */
  .busy .ejected {
    animation: eject 1100ms steps(1) both;
  }
  @keyframes eject {
    0% {
      transform: translate(-50%, -102%);
    }
    12% {
      transform: translate(-50%, -80%);
    }
    24% {
      transform: translate(-50%, -58%);
    }
    36% {
      transform: translate(-50%, -36%);
    }
    48% {
      transform: translate(-50%, -16%);
    }
    60% {
      transform: translate(-50%, -4%);
    }
    88% {
      transform: translate(-50%, -4%);
      opacity: 1;
    }
    100% {
      transform: translate(-50%, 10%);
      opacity: 0;
    }
  }
  .bar {
    height: 18px;
    padding: 0;
    display: grid;
    place-items: center;
    border: 2px solid #07050c;
    background: var(--noise), #8c86a0;
    background-blend-mode: overlay, normal;
    box-shadow:
      inset 0 2px 0 #c9c3d4,
      inset 0 -2px 0 #4a4556,
      0 3px 0 #1a1626;
    cursor: pointer;
  }
  :global(:root.big-text) .bar {
    height: 24px;
  }
  :global(:root.strong-contrast) .bar {
    background: #e9e4f6;
  }
  .bar:active {
    transform: translateY(2px);
    box-shadow:
      inset 0 2px 0 #4a4556,
      inset 0 -1px 0 #c9c3d4,
      0 1px 0 #1a1626;
  }
  .bar:is(.locked, :global(.barred)) {
    filter: brightness(0.7);
    cursor: not-allowed;
  }

  /* the card reader: a deep holder with a protruding ledge, sitting on the monitor */
  .holder {
    display: grid;
  }
  .reader {
    position: relative;
    aspect-ratio: 1;
    background: #0a0710;
    border: 3px solid #07050c;
    border-bottom: 0;
    /* depth: dark ceiling, side walls in perspective, a lit floor */
    box-shadow:
      inset 0 12px 0 #050309,
      inset 7px 0 0 #140f1d,
      inset -7px 0 0 #261f35,
      inset 0 -6px 0 #3d3454,
      inset 0 0 0 3px #3a3150;
  }
  .reader::before {
    /* the frame's lit top rim */
    content: "";
    position: absolute;
    inset: 0 0 auto;
    height: 3px;
    background: #6f6592;
    z-index: 2;
  }
  .reader.over {
    outline: 3px solid var(--star);
    outline-offset: -3px;
  }
  .reader .card {
    /* square, like the card: its art and its words would not fit together otherwise */
    inset: auto 9px 5px;
    aspect-ratio: 1;
    z-index: 3;
    font-size: clamp(10px, 3.8cqi, 15px);
  }
  .ledge {
    position: relative;
    z-index: 3;
    height: 12px;
    margin: 0 -8px;
    background: #4c4268;
    border: 3px solid #07050c;
    box-shadow:
      inset 0 3px 0 #8279a6,
      inset 0 -3px 0 #2b2340;
  }
  /* set into the holder from the front: it comes in a little large (closer) and settles */
  .inserted {
    animation: insert 220ms steps(4) both;
  }
  @keyframes insert {
    from {
      transform: scale(1.16) translateY(-4%);
      filter: drop-shadow(4px 8px 0 rgb(0 0 0 / 45%));
    }
  }

  /* the rack-mounted CRT */
  .monitor {
    display: grid;
    grid-template-columns: 10px 1fr 10px;
    align-items: stretch;
  }
  .handle {
    margin: 20% 0;
    border: 3px solid #07050c;
    background: #8c86a0;
    box-shadow:
      inset 2px 0 0 #c9c3d4,
      inset -2px 0 0 #4a4556;
  }
  .handle:first-child {
    border-right: 0;
  }
  .handle:last-child {
    border-left: 0;
  }
  .bezel {
    position: relative;
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 8px;
    padding: 16px 8px 14px 12px;
    background: var(--noise), #2e2742;
    background-blend-mode: overlay, normal;
    border: 3px solid #07050c;
    box-shadow:
      inset 3px 3px 0 #4c4268,
      inset -3px -3px 0 #16111f;
  }
  /* a strip of masking tape with torn ends and a handwritten note */
  .tape {
    position: absolute;
    top: -5px;
    left: 50%;
    transform: translateX(-50%) rotate(-0.6deg);
    padding: 1px 16px 0;
    background: var(--noise), #e4d6ab;
    background-blend-mode: soft-light, normal;
    color: #1d1a2c;
    font: 15px/1.1 var(--font-hand);
    white-space: nowrap;
    opacity: 0.94;
    box-shadow: inset 0 -2px 0 rgb(120 100 60 / 25%);
    /* ragged, torn ends */
    clip-path: polygon(
      0 8%,
      5px 0,
      calc(100% - 7px) 0,
      100% 14%,
      calc(100% - 4px) 30%,
      calc(100% - 1px) 46%,
      calc(100% - 5px) 63%,
      100% 80%,
      calc(100% - 3px) 100%,
      4px 100%,
      0 86%,
      4px 70%,
      1px 52%,
      5px 36%,
      2px 20%
    );
    z-index: 2;
  }
  .tape u {
    text-decoration-thickness: 2px;
    text-underline-offset: 2px;
  }
  /* the sloped walls of the bezel down to the tube: each side a different shade */
  .funnel {
    border-style: solid;
    border-width: 9px 10px 11px;
    border-color: #110c19 #241d33 #463c60 #1a1427;
    background: #000;
    box-shadow: 0 0 0 2px #07050c;
  }
  .controls {
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 10px;
  }
  .led {
    width: 6px;
    height: 6px;
    background: var(--seg);
    box-shadow: 0 0 0 2px #07050c;
  }
  .knob {
    width: 14px;
    height: 14px;
    background: #15101f;
    border: 2px solid #07050c;
    box-shadow:
      inset 2px 2px 0 #6f6592,
      inset -2px -2px 0 #000;
  }

  /* the shredder: just an open, thin slot in a plate */
  .shredder {
    display: grid;
    /* blank metal on the left, where the confirm keys appear */
    grid-template-columns: 52px 1fr;
    /* a fixed height: the confirm keys appearing never move anything */
    height: 42px;
    gap: 10px;
    align-items: center;
    margin: 10px 14px 0;
    padding: 8px 12px;
    background: var(--noise), #2e2742;
    background-blend-mode: overlay, normal;
    border: 3px solid #07050c;
    box-shadow:
      inset 3px 3px 0 #4c4268,
      inset -3px -3px 0 #16111f;
  }
  .shredder.over .slot {
    box-shadow:
      0 -2px 0 #120e1c,
      0 2px 0 #5c5278,
      0 0 0 3px var(--danger);
  }
  .throat {
    position: relative;
    height: 16px;
    display: grid;
    align-items: center;
  }
  .slot {
    height: 6px;
    background: #000;
    box-shadow:
      0 -2px 0 #120e1c,
      0 2px 0 #5c5278;
  }
  /* a card at the shredder: it stands in the slot, then is pulled into the wall bit by bit */
  .shredder {
    position: relative;
    cursor: pointer;
    --card: 76px;
  }
  /* anywhere along the slot; what is under its edge is inside the wall */
  .feeder {
    position: absolute;
    left: calc(var(--x) * (100% - var(--card)));
    bottom: 50%;
    width: var(--card);
    height: var(--card);
    clip-path: inset(-40px -20px 0);
    pointer-events: none;
    z-index: 5;
  }
  .fed-card {
    inset: 0;
    font-size: 8px;
    cursor: default;
    animation: offer 200ms steps(3) backwards;
    transform: translateY(var(--sunk)) rotate(var(--lean));
  }
  @keyframes offer {
    from {
      transform: translateY(-30%) rotate(var(--lean));
    }
  }
  .fed-card.chewing {
    animation:
      chew 1900ms var(--wait) steps(16) forwards,
      judder 120ms var(--wait) steps(2) infinite;
  }
  @keyframes chew {
    to {
      transform: translateY(112%) rotate(var(--lean));
    }
  }
  @keyframes judder {
    50% {
      margin-left: 1px;
    }
  }
  /* the confirmation: a green and a red key take the label's place, with a note popping out above */
  .yn {
    position: relative;
    display: flex;
    gap: 6px;
  }
  .key {
    width: 22px;
    height: 18px;
    padding: 0;
    display: grid;
    place-items: center;
    border: 2px solid #07050c;
    color: #fff;
    cursor: pointer;
    transform: translateY(-2px);
    animation: pop-in 140ms steps(3) both;
  }
  .key svg {
    width: 10px;
    height: 10px;
  }
  .key.yes {
    background: #3fae4f;
    box-shadow:
      inset 2px 2px 0 #8fe69e,
      inset -2px -2px 0 #1f6b26,
      0 3px 0 #0e3312;
  }
  .key.no {
    background: #d23a2e;
    box-shadow:
      inset 2px 2px 0 #ff8a80,
      inset -2px -2px 0 #6e140d,
      0 3px 0 #3a0905;
  }
  .key:active {
    transform: translateY(1px);
    box-shadow: none;
  }
  .ask {
    position: absolute;
    left: -6px;
    bottom: calc(100% + 10px);
    z-index: 8;
    padding: 4px 8px;
    background: #f1eee6;
    color: var(--ink);
    border: 2px solid #07050c;
    box-shadow: 0 3px 0 rgb(0 0 0 / 55%);
    font: 12px var(--font-body);
    white-space: nowrap;
    animation: pop-in 160ms steps(3) both;
  }
  :global(:root.big-text) .ask {
    font-size: 16px;
  }
  /* a pixel tail pointing down at the keys */
  .ask::after {
    content: "";
    position: absolute;
    left: 12px;
    top: 100%;
    width: 8px;
    height: 6px;
    background: #f1eee6;
    border: solid #07050c;
    border-width: 0 2px 2px;
    clip-path: polygon(0 0, 100% 0, 0 100%);
  }
  @keyframes pop-in {
    from {
      transform: scale(0.6);
      opacity: 0;
    }
  }

  /* the cooling grille */
  .grille {
    height: 24px;
    margin: 10px 24px 0;
    background: repeating-linear-gradient(90deg, #07050c 0 4px, #3a3150 4px 6px, #2a2238 6px 10px);
    border: 3px solid #07050c;
    box-shadow:
      inset 0 3px 0 #000,
      0 2px 0 #4c4268;
  }
</style>
