<script lang="ts">
  import { session } from "$app/session.svelte";
  import type { RuleInfo } from "$protocol/generated/RuleInfo";
  import { t } from "$i18n/en";
  import RuleText from "$ui/RuleText.svelte";

  /**
   * The rules wall: a riveted machine panel. Up top, a rack with the active rule cards. Below it,
   * a rule dispenser (host: a new rule drops out of its mail slot) beside a card reader; the card
   * in the reader is shown on a rack-mounted CRT. At the bottom, a shredder slot (host: removes
   * the rule) and a cooling grille.
   *
   * Clicking a rule moves it into the reader (its place in the rack stays empty) until you click
   * anywhere else on the wall or another rule. Cards can also be dragged into the reader or the
   * shredder. Hovering a rule previews it on the screen. Display only: the server owns the rules.
   */
  let { rules, host }: { rules: readonly RuleInfo[]; host: boolean } = $props();

  const DRAG_TYPE = "application/x-chaoz-rule";

  let selectedId: number | null = $state(null);
  let hoverId: number | null = $state(null);
  let armed = $state(false);
  let shredding: number | null = $state(null);
  let dispensing = $state(false);
  let dragOver: "reader" | "shredder" | null = $state(null);
  let armTimer: ReturnType<typeof setTimeout> | undefined;

  const selected = $derived(rules.find((r) => r.id === selectedId) ?? null);
  const hovered = $derived(rules.find((r) => r.id === hoverId) ?? null);
  /** what the screen shows: a hovered card previews over the one in the reader */
  const shown = $derived(hovered && hovered.id !== selectedId ? hovered : selected);
  /** the two default rules cannot be removed (server rule) */
  const removable = (rule: RuleInfo | null) => host && rule !== null && rule.id > 1;

  function select(id: number | null) {
    if (id !== selectedId) disarm();
    selectedId = id;
    session.sfx("click");
  }

  function disarm() {
    armed = false;
    clearTimeout(armTimer);
  }

  function shred(rule: RuleInfo) {
    if (!removable(rule) || shredding !== null) return;
    disarm();
    selectedId = rule.id;
    shredding = rule.id;
    session.sfx("shuffle");
    // the card sinks into the shredder, then the server removes it
    setTimeout(() => {
      session.send({ RemoveRule: rule.id });
      shredding = null;
      if (selectedId === rule.id) selectedId = null;
    }, 650);
  }

  function pressShred() {
    if (!selected || !removable(selected)) {
      session.sfx("deny");
      return;
    }
    if (!armed) {
      armed = true;
      session.sfx("click");
      armTimer = setTimeout(() => (armed = false), 4000);
      return;
    }
    shred(selected);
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

  function dragStart(event: DragEvent, rule: RuleInfo) {
    event.dataTransfer?.setData(DRAG_TYPE, String(rule.id));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
  }

  function dropped(event: DragEvent): RuleInfo | null {
    event.preventDefault();
    dragOver = null;
    const id = Number(event.dataTransfer?.getData(DRAG_TYPE));
    return rules.find((r) => r.id === id) ?? null;
  }

  function allowDrop(event: DragEvent, where: "reader" | "shredder") {
    if (!event.dataTransfer?.types.includes(DRAG_TYPE)) return;
    event.preventDefault();
    dragOver = where;
  }

  /** a click on the bare wall (not a card or control) takes the card out of the reader */
  function wallClick(event: MouseEvent) {
    const target = event.target as HTMLElement;
    if (target.closest("button, [data-rule], .reader")) return;
    if (selectedId !== null) select(null);
  }
</script>

<!-- clicking the bare wall ejects the card; Escape does the same from the keyboard -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<aside
  class="wall"
  aria-label={t.rules.title}
  onclick={wallClick}
  onkeydown={(e) => {
    if (e.key === "Escape" && selectedId !== null) select(null);
  }}
>
  <header class="plate">
    <span class="stencil">{t.rules.title}</span>
    <span class="count">{t.rules.count(rules.length)}</span>
  </header>

  <div class="rack">
    {#each rules as rule (rule.id)}
      <div class="bay-cell">
        {#if rule.id === selectedId}
          <span class="hollow" aria-hidden="true"></span>
        {:else}
          <button
            class="card crit"
            data-rule={rule.id}
            draggable="true"
            aria-label={rule.criteria.english}
            ondragstart={(e) => {
              dragStart(e, rule);
            }}
            onclick={() => {
              select(rule.id);
            }}
            onmouseenter={() => (hoverId = rule.id)}
            onmouseleave={() => (hoverId = null)}
            onfocus={() => (hoverId = rule.id)}
            onblur={() => (hoverId = null)}
          >
            <span class="text"><span><RuleText text={rule.criteria.english} /></span></span>
          </button>
        {/if}
      </div>
    {/each}
  </div>

  <div class="machine">
    <div class="feed">
      <div class="dispenser">
        <div class="mouth" class:busy={dispensing}>
          <span class="slit"></span>
          <span class="ejected" aria-hidden="true"></span>
        </div>
        <button
          class="push"
          class:locked={!host}
          title={host ? t.rules.dispenseHint : t.rules.hostOnly}
          aria-label={t.rules.dispenseHint}
          onclick={dispense}
        >
          <span class="cap"></span>
        </button>
        <span class="tag">{host ? t.rules.dispense : t.rules.hostOnly}</span>
      </div>

      <div
        class="reader"
        class:over={dragOver === "reader"}
        role="region"
        aria-label={t.rules.reader}
        title={t.rules.reader}
        ondragover={(e) => {
          allowDrop(e, "reader");
        }}
        ondragleave={() => (dragOver = null)}
        ondrop={(e) => {
          const rule = dropped(e);
          if (rule) select(rule.id);
        }}
      >
        <span class="lip"></span>
        {#if selected}
          {#key selected.id}
            <button
              class="card crit inserted"
              class:shredding={shredding === selected.id}
              data-rule={selected.id}
              draggable="true"
              aria-label={selected.criteria.english}
              ondragstart={(e) => {
                dragStart(e, selected);
              }}
              onclick={() => {
                select(null);
              }}
            >
              <span class="text"><span><RuleText text={selected.criteria.english} /></span></span>
            </button>
          {/key}
        {:else}
          <span class="insert">▼ {t.rules.insert} ▼</span>
        {/if}
      </div>
    </div>

    <div class="monitor">
      <span class="handle left" aria-hidden="true"></span>
      <div class="bezel">
        <span class="sticker">{t.rules.sticker}</span>
        <div class="tube">
          <div class="screen" aria-live="polite">
            {#if shown}
              <p class="line dim">
                {t.rules.ruleNo(shown.id)}{#if shown !== selected}&nbsp;· {t.rules.preview}{/if}
              </p>
              <p class="line"><span class="key">{t.rules.when}</span></p>
              <div class="body"><RuleText text={shown.criteria.english} /></div>
              <p class="line"><span class="key">{t.rules.then}</span></p>
              <div class="body">{shown.rule.english}</div>
              {#if shown.id <= 1}<p class="line dim">{t.rules.builtIn}</p>{/if}
              <span class="cursor">█</span>
            {:else}
              {#each t.rules.idle as line, i (i)}<p class="line" class:dim={i > 0}>{line}</p>{/each}
              <p class="line dim">{t.rules.count(rules.length)}<span class="cursor">█</span></p>
            {/if}
          </div>
        </div>
        <div class="controls" aria-hidden="true">
          <span class="led"></span>
          <span class="knob"></span>
          <span class="knob"></span>
        </div>
      </div>
      <span class="handle right" aria-hidden="true"></span>
    </div>

    <div
      class="shredder"
      class:over={dragOver === "shredder"}
      role="region"
      aria-label={t.rules.shredder}
      ondragover={(e) => {
        if (host) allowDrop(e, "shredder");
      }}
      ondragleave={() => (dragOver = null)}
      ondrop={(e) => {
        const rule = dropped(e);
        if (rule) shred(rule);
        else session.sfx("deny");
      }}
    >
      <span class="hazard" aria-hidden="true"></span>
      <div class="throat">
        <span class="slot"></span>
        {#if shredding !== null}
          <span class="strips" aria-hidden="true">
            {#each [0, 1, 2, 3, 4, 5] as i (i)}<span></span>{/each}
          </span>
        {/if}
      </div>
      <button
        class="shred pbtn small danger"
        class:armed
        disabled={!removable(selected)}
        title={t.rules.shredHint}
        onclick={pressShred}
      >
        {selected && !removable(selected) && host
          ? t.rules.locked
          : armed
            ? t.rules.shredArmed
            : t.rules.shred}
      </button>
      <span class="hazard" aria-hidden="true"></span>
    </div>

    <div class="grille" aria-hidden="true"></div>
  </div>
</aside>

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
    display: flex;
    justify-content: space-between;
    align-items: center;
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
  .count {
    font: 9px var(--font-pix);
    color: var(--seg);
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
  /* every rack spot is a recess in the wall; a card sits in it */
  .bay-cell {
    position: relative;
    aspect-ratio: 1;
    min-width: 0;
    background: #0d0a15;
    box-shadow:
      inset 3px 3px 0 #000,
      inset -2px -2px 0 #3a3150;
  }
  /* the empty recess a card leaves behind while it is in the reader */
  .hollow {
    position: absolute;
    inset: 0;
    background: #0d0a15;
    box-shadow:
      inset 3px 3px 0 #000,
      inset -2px -2px 0 #3a3150;
    border: 2px dashed #3a3150;
  }
  .rack .card {
    inset: 4px;
    width: auto;
    font-size: 10px;
  }
  .card {
    position: absolute;
    inset: 0;
    width: 100%;
    aspect-ratio: 1;
    border: 0;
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
    box-shadow: 0 3px 0 rgb(0 0 0 / 55%);
    overflow-wrap: anywhere;
    cursor: grab;
    animation: deal 380ms cubic-bezier(0.2, 1.3, 0.4, 1);
  }
  .card:hover {
    filter: brightness(1.06);
    transform: translateY(-2px);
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

  /* ------------------------------------------------------------------ the machine */
  .machine {
    flex: 0 0 auto;
    display: grid;
    gap: 8px;
  }
  .feed {
    display: grid;
    grid-template-columns: 1fr 1.45fr;
    gap: 10px;
    align-items: end;
  }

  /* the dispenser: a square mail slot with a push button below */
  .dispenser {
    display: grid;
    justify-items: center;
    gap: 6px;
  }
  .mouth {
    position: relative;
    width: 100%;
    aspect-ratio: 1.6;
    background: #2b2340;
    border: 3px solid #07050c;
    box-shadow:
      inset 3px 3px 0 #4c4268,
      inset -3px -3px 0 #120e1c;
    display: grid;
    place-items: end center;
    padding-bottom: 14%;
    overflow: hidden;
  }
  .slit {
    width: 76%;
    height: 22%;
    background: #000;
    box-shadow:
      0 -3px 0 #120e1c,
      0 3px 0 #4c4268;
  }
  .ejected {
    position: absolute;
    left: 24%;
    width: 52%;
    bottom: 22%;
    aspect-ratio: 1;
    background: var(--art-criteria-back, var(--crit)) center / cover no-repeat;
    border-radius: 6%;
    transform: translateY(110%);
    clip-path: inset(0 0 0 0);
    opacity: 0;
  }
  .busy .ejected {
    animation: eject 900ms steps(6) both;
  }
  @keyframes eject {
    0% {
      transform: translateY(40%);
      opacity: 1;
    }
    45% {
      transform: translateY(-38%);
      opacity: 1;
    }
    100% {
      transform: translateY(-140%);
      opacity: 0;
    }
  }
  .push {
    width: 52%;
    aspect-ratio: 1.4;
    padding: 4px;
    border: 3px solid #07050c;
    background: #3a3150;
    box-shadow: inset 2px 2px 0 #5c5278;
    cursor: pointer;
  }
  .cap {
    display: block;
    height: 100%;
    background: var(--gold);
    box-shadow:
      inset 3px 3px 0 #fff0b0,
      inset -3px -3px 0 var(--gold-deep),
      0 4px 0 #3c1f09;
    transform: translateY(-3px);
    transition: transform 60ms steps(2);
  }
  .push:active .cap {
    transform: translateY(1px);
    box-shadow:
      inset 3px 3px 0 #fff0b0,
      inset -3px -3px 0 var(--gold-deep),
      0 0 0 #3c1f09;
  }
  .push.locked .cap {
    background: #6b6380;
    box-shadow:
      inset 3px 3px 0 #9b92b0,
      inset -3px -3px 0 #3a3450,
      0 4px 0 #1a1626;
  }
  .tag {
    font: 8px var(--font-pix);
    color: #cfc6e4;
    background: #0d0a15;
    padding: 2px 5px;
    white-space: nowrap;
  }

  /* the card reader: a deep 3D bay sitting on top of the monitor */
  .reader {
    position: relative;
    aspect-ratio: 1.08;
    padding: 9% 12% 0;
    background: #0a0710;
    border: 3px solid #07050c;
    border-bottom: 0;
    box-shadow:
      inset 0 10px 0 #000,
      inset 6px 0 0 #18121f,
      inset -6px 0 0 #2a2238,
      inset 0 -8px 0 #3d3454;
    display: grid;
    place-items: center;
    /* a shredded card sinks down into the reader, out of sight */
    overflow: hidden;
  }
  .reader.over {
    outline: 3px solid var(--gold);
    outline-offset: -3px;
  }
  .lip {
    position: absolute;
    left: -3px;
    right: -3px;
    bottom: 0;
    height: 9px;
    background: #4c4268;
    border-top: 3px solid #6f6592;
    z-index: 2;
  }
  .reader .card {
    position: relative;
    inset: auto;
    width: 100%;
    font-size: clamp(11px, 4.2cqi, 16px);
    cursor: pointer;
    z-index: 1;
  }
  .inserted {
    animation: insert 260ms steps(4) both;
  }
  @keyframes insert {
    from {
      transform: translateY(-45%);
    }
  }
  .inserted.shredding {
    animation: sink 650ms steps(6) forwards;
  }
  @keyframes sink {
    to {
      transform: translateY(140%);
      opacity: 0;
    }
  }
  .insert {
    font: 8px var(--font-pix);
    color: #4c4268;
    text-align: center;
  }

  /* the rack-mounted CRT */
  .monitor {
    position: relative;
    display: grid;
    grid-template-columns: 10px 1fr 10px;
    align-items: stretch;
    margin-top: -8px;
  }
  .handle {
    margin: 18% 0;
    border: 3px solid #07050c;
    background: #8c86a0;
    box-shadow:
      inset 2px 0 0 #c9c3d4,
      inset -2px 0 0 #4a4556;
  }
  .handle.left {
    border-right: 0;
  }
  .handle.right {
    border-left: 0;
  }
  .bezel {
    position: relative;
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 8px;
    padding: 16px 8px 12px 12px;
    background: #2e2742;
    border: 3px solid #07050c;
    box-shadow:
      inset 3px 3px 0 #4c4268,
      inset -3px -3px 0 #16111f;
  }
  .sticker {
    position: absolute;
    top: 3px;
    left: 50%;
    transform: translateX(-50%) rotate(-1deg);
    padding: 0 6px;
    background: #ddd6c4;
    color: #2a2233;
    font: 7px var(--font-pix);
    white-space: nowrap;
  }
  .tube {
    padding: 6px;
    background: #0f0b16;
    box-shadow:
      inset 3px 3px 0 #000,
      inset -2px -2px 0 #3d3454;
  }
  .screen {
    position: relative;
    min-height: 150px;
    padding: 8px 10px;
    color: var(--seg);
    font: clamp(15px, 5cqi, 20px) / 1 var(--font-term);
    background: repeating-linear-gradient(transparent 0 2px, rgb(0 0 0 / 38%) 2px 3px), #06130b;
    /* a rounded tube face, in steps */
    clip-path: polygon(
      0 8px,
      3px 8px,
      3px 4px,
      8px 4px,
      8px 0,
      calc(100% - 8px) 0,
      calc(100% - 8px) 4px,
      calc(100% - 3px) 4px,
      calc(100% - 3px) 8px,
      100% 8px,
      100% calc(100% - 8px),
      calc(100% - 3px) calc(100% - 8px),
      calc(100% - 3px) calc(100% - 4px),
      calc(100% - 8px) calc(100% - 4px),
      calc(100% - 8px) 100%,
      8px 100%,
      8px calc(100% - 4px),
      3px calc(100% - 4px),
      3px calc(100% - 8px),
      0 calc(100% - 8px)
    );
    text-shadow: 0 0 0 currentcolor;
    overflow-wrap: anywhere;
  }
  /* glare on the glass */
  .screen::after {
    content: "";
    position: absolute;
    top: 6px;
    right: 10px;
    width: 22%;
    height: 8px;
    background: rgb(255 255 255 / 7%);
    pointer-events: none;
  }
  .line {
    margin: 0 0 4px;
  }
  .dim {
    color: #3d9c58;
  }
  .key {
    background: var(--seg);
    color: #06130b;
    padding: 0 4px;
  }
  .body {
    margin: 0 0 8px;
    padding-left: 8px;
    border-left: 2px solid #2c6e3f;
  }
  /* the clock painting and time flaps from the rule text, as the phosphor shows them */
  .body :global(.picture) {
    width: 3.2em;
    height: 3.2em;
    margin: 4px 0;
    filter: grayscale(1) sepia(1) hue-rotate(80deg) saturate(2.4) brightness(0.9);
  }
  .body :global(.flap) {
    background: #0b2a15;
    color: var(--seg);
    box-shadow: 0 0 0 2px #1d5a31;
    border-radius: 0;
  }
  .cursor {
    animation: blink 1s steps(1) infinite;
  }
  @keyframes blink {
    50% {
      opacity: 0;
    }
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

  /* the shredder: a thin slot between hazard stripes */
  .shredder {
    display: grid;
    grid-template-columns: 14px 1fr auto 14px;
    gap: 8px;
    align-items: center;
    padding: 6px 8px;
    background: #2e2742;
    border: 3px solid #07050c;
    box-shadow:
      inset 3px 3px 0 #4c4268,
      inset -3px -3px 0 #16111f;
  }
  .shredder.over {
    outline: 3px solid var(--danger);
    outline-offset: -3px;
  }
  .hazard {
    align-self: stretch;
    background: repeating-linear-gradient(-45deg, #e6c35c 0 5px, #15101f 5px 10px);
    border: 2px solid #07050c;
  }
  .throat {
    position: relative;
    height: 22px;
    display: grid;
    align-items: center;
  }
  .slot {
    height: 8px;
    background: #000;
    box-shadow:
      0 -3px 0 #120e1c,
      0 3px 0 #5c5278;
    /* teeth glinting inside the slot */
    background-image: repeating-linear-gradient(90deg, transparent 0 6px, #3a3150 6px 8px);
  }
  .strips {
    position: absolute;
    left: 15%;
    right: 15%;
    top: 70%;
    display: flex;
    justify-content: space-between;
    pointer-events: none;
  }
  .strips span {
    width: 6px;
    height: 22px;
    background: #f4f1e8;
    border-left: 2px solid #8fbf6f;
    animation: fall 650ms steps(5) forwards;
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
      transform: translateY(26px);
      opacity: 0;
    }
  }
  .shred {
    min-width: 9ch;
  }
  .shred.armed {
    animation: blink 400ms steps(1) infinite;
  }

  /* the cooling grille */
  .grille {
    height: 26px;
    margin: 0 16px;
    background: repeating-linear-gradient(90deg, #07050c 0 4px, #3a3150 4px 6px, #2a2238 6px 10px);
    border: 3px solid #07050c;
    box-shadow:
      inset 0 3px 0 #000,
      0 2px 0 #4c4268;
  }
</style>
