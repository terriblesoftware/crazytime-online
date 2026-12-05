<script lang="ts">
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
  import { t } from "$i18n/en";
  import CrtScreen from "$ui/CrtScreen.svelte";
  import RuleText from "$ui/RuleText.svelte";

  /**
   * The rules wall: a riveted machine panel. Up top, a rack with the active rule cards. Below it,
   * a rule dispenser (a long engraved ADD RULE bar over its mail slot; host only) beside a card reader
   * holder sitting on a rack-mounted CRT. The CRT is off while the reader is empty, and shows the
   * red effect card of the rule in the reader. At the bottom, a shredder slot (host: drop a card in to remove the rule) and a
   * cooling grille.
   *
   * Clicking a rule moves it into the reader (its rack slot stays empty) until you click anywhere
   * else on the wall, the card itself, or another rule. Cards can be picked up and dragged into the
   * reader or the shredder ($input/cardDrag). Display only: the server owns the rules.
   */
  let { rules, host }: { rules: readonly RuleInfo[]; host: boolean } = $props();

  let selectedId: number | null = $state(null);
  let shredding: number | null = $state(null);
  let dispensing = $state(false);
  let drag: CardDragState = $state(DRAG_IDLE);
  /** the lifted card's size, taken from the card that was picked up */
  let dragWidth = $state(0);

  const selected = $derived(rules.find((r) => r.id === selectedId) ?? null);
  const dragged = $derived.by(() => {
    const d = drag;
    return d.kind === "dragging" ? (rules.find((r) => r.id === d.id) ?? null) : null;
  });
  /** the two default rules cannot be removed (server rule) */
  const removable = (rule: RuleInfo) => host && rule.id > 1;
  /** a card is out of its place while it is lifted or being shredded */
  const away = (id: number, from: CardSource) =>
    shredding === id || (drag.kind === "dragging" && drag.id === id && drag.from === from);

  function select(id: number | null) {
    if (id === selectedId) return;
    selectedId = id;
    session.sfx("click");
  }

  function shred(rule: RuleInfo) {
    if (!removable(rule) || shredding !== null) {
      session.sfx("deny");
      return;
    }
    shredding = rule.id;
    if (selectedId === rule.id) selectedId = null;
    session.sfx("shuffle");
    setTimeout(() => {
      session.send({ RemoveRule: rule.id });
      shredding = null;
    }, 700);
  }

  function dispense() {
    if (!host) {
      session.sfx("deny");
      return;
    }
    dispensing = true;
    session.sfx("flip");
    session.send("AddNewRule");
    setTimeout(() => (dispensing = false), 900);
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
        shred(rule);
        break;
      case null:
        // let go elsewhere: a card from the reader goes back to the rack
        if (outcome.from === "reader") select(null);
        break;
    }
  }

  function press(event: PointerEvent, rule: RuleInfo, from: CardSource) {
    if (event.button !== 0 || shredding !== null) return;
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
    if (target.closest("button, [data-rule]")) return;
    select(null);
  }
</script>

<!-- clicking the bare wall ejects the card; Escape does the same from the keyboard -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<aside
  class="wall"
  aria-label={t.rules.title}
  onclick={wallClick}
  onkeydown={(e) => {
    if (e.key === "Escape") select(null);
  }}
>
  <header class="plate"><span class="stencil">{t.rules.title}</span></header>

  <div class="rack">
    {#each rules as rule (rule.id)}
      <div class="cell">
        {#if rule.id !== selectedId && !away(rule.id, "rack")}
          <div
            class="card"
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
            <span class="text"><span><RuleText text={rule.criteria.english} /></span></span>
          </div>
        {/if}
      </div>
    {/each}
  </div>

  <div class="machine">
    <div class="feed">
      <div class="dispenser">
        <button
          class="bar"
          class:locked={!host}
          title={host ? t.rules.dispenseHint : t.rules.hostOnly}
          onclick={dispense}
        >
          <span class="engraved">{t.rules.dispense}</span>
        </button>
        <div class="mouth" class:busy={dispensing}>
          <span class="ejected" aria-hidden="true"></span>
          <span class="slit"></span>
        </div>
      </div>

      <div class="holder">
        <div
          class="reader"
          class:over={drag.kind === "dragging" && drag.over === "reader"}
          role="region"
          aria-label={t.rules.reader}
          title={t.rules.reader}
        >
          {#if selected && !away(selected.id, "reader")}
            {#key selected.id}
              <div
                class="card inserted"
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
                <span class="text"><span><RuleText text={selected.criteria.english} /></span></span>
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
        <div class="funnel"><CrtScreen thenText={selected?.rule.english ?? null} /></div>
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
      class:over={drag.kind === "dragging" && drag.over === "shredder"}
      role="region"
      aria-label={t.rules.shredder}
      title={t.rules.shredHint}
    >
      <span class="engraved small">{t.rules.shredder}</span>
      <div class="throat">
        <span class="slot"></span>
        {#if shredding !== null}
          <span class="strips" aria-hidden="true">
            {#each [0, 1, 2, 3, 4, 5, 6] as i (i)}<span></span>{/each}
          </span>
        {/if}
      </div>
    </div>

    <div class="grille" aria-hidden="true"></div>
  </div>
</aside>

{#if dragged && drag.kind === "dragging"}
  <div
    class="card lifted"
    style:left="{drag.x - drag.grabX}px"
    style:top="{drag.y - drag.grabY}px"
    style:width="{dragWidth}px"
    style:--size="{dragWidth}px"
    aria-hidden="true"
  >
    <span class="text"><span><RuleText text={dragged.criteria.english} /></span></span>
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
    --rivet: linear-gradient(135deg, #d8d0ee 0 50%, #3e3558 50% 100%);
    background:
      var(--rivet) 6px 6px / 6px 6px no-repeat,
      var(--rivet) calc(100% - 6px) 6px / 6px 6px no-repeat,
      var(--rivet) 6px calc(100% - 6px) / 6px 6px no-repeat,
      var(--rivet) calc(100% - 6px) calc(100% - 6px) / 6px 6px no-repeat,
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
  .engraved.small {
    font-size: 7px;
    color: #120d1a;
    text-shadow: 0 1px 0 rgb(255 255 255 / 18%);
  }

  /* ------------------------------------------------------------------ rule cards */
  /* hard plastic cards: a thin dark rim, a crisp glossy edge and a hard diagonal sheen */
  .card {
    position: absolute;
    inset: 4px;
    display: grid;
    place-items: center;
    padding: 6px;
    background:
      var(--art-criteria-front) center / cover no-repeat,
      var(--crit);
    border: 2px solid #1b1126;
    border-radius: 5px;
    box-shadow:
      inset 1px 1px 0 rgb(255 255 255 / 55%),
      inset -1px -1px 0 rgb(0 0 0 / 40%),
      0 3px 0 #07050c;
    color: var(--ink);
    font: 500 10px/1.2 var(--font-body);
    text-align: center;
    overflow-wrap: anywhere;
    cursor: grab;
    touch-action: none;
    user-select: none;
    animation: deal 380ms cubic-bezier(0.2, 1.3, 0.4, 1);
  }
  .card::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: 3px;
    background: linear-gradient(135deg, rgb(255 255 255 / 16%) 0 22%, transparent 22% 100%);
    pointer-events: none;
  }
  .card:hover {
    filter: brightness(1.06);
  }
  @keyframes deal {
    from {
      transform: scale(0.4) rotate(-8deg);
      opacity: 0;
    }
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
  .rack {
    flex: 1 1 auto;
    min-height: 90px;
    overflow: auto;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
    gap: 8px;
    align-content: start;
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

  /* ------------------------------------------------------------------ the machine */
  .machine {
    flex: 0 0 auto;
    display: grid;
  }
  .feed {
    display: grid;
    grid-template-columns: 1fr 1.35fr;
    gap: 12px;
    align-items: end;
    padding: 0 14px;
  }

  /* the dispenser: a long, thin engraved bar above the output mail slot */
  .dispenser {
    display: grid;
    gap: 8px;
    padding-bottom: 14px;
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
    position: relative;
    z-index: 1;
    width: 80%;
    height: 7px;
    background: #000;
    box-shadow:
      0 -2px 0 #120e1c,
      0 2px 0 #5c5278;
  }
  .ejected {
    position: absolute;
    left: 22%;
    width: 56%;
    top: 50%;
    aspect-ratio: 1;
    background: var(--art-criteria-back) center / cover no-repeat;
    border: 2px solid #1b1126;
    border-radius: 4px;
    opacity: 0;
  }
  .busy .ejected {
    animation: eject 900ms steps(6) both;
  }
  /* the new card slides out of the slot and drops away */
  @keyframes eject {
    0% {
      transform: translateY(-60%) scaleY(0.1);
      opacity: 1;
    }
    50% {
      transform: translateY(0) scaleY(1);
      opacity: 1;
    }
    100% {
      transform: translateY(70%);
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
  .bar:active {
    transform: translateY(2px);
    box-shadow:
      inset 0 2px 0 #4a4556,
      inset 0 -1px 0 #c9c3d4,
      0 1px 0 #1a1626;
  }
  .bar.locked {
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
    overflow: hidden;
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
    outline: 3px solid var(--gold);
    outline-offset: -3px;
  }
  .reader .card {
    inset: 12px 10px 4px;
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
  .inserted {
    animation: insert 260ms steps(4) both;
  }
  @keyframes insert {
    from {
      transform: translateY(-50%);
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
    transform: translateX(-50%) rotate(-2deg);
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
    grid-template-columns: auto 1fr;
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
  .strips {
    position: absolute;
    left: 10%;
    right: 10%;
    top: 60%;
    display: flex;
    justify-content: space-between;
    pointer-events: none;
  }
  .strips span {
    width: 5px;
    height: 22px;
    background: #f4f1e8;
    border-left: 2px solid #8fbf6f;
    animation: fall 700ms steps(5) forwards;
  }
  .strips span:nth-child(even) {
    animation-delay: 90ms;
  }
  @keyframes fall {
    from {
      transform: translateY(-14px);
      opacity: 1;
    }
    to {
      transform: translateY(30px);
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
