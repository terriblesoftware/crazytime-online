<script lang="ts">
  import { session } from "$app/session.svelte";
  import { t } from "$i18n/en";
  import { extraArtUrl } from "$theme/art/scans";
  import { hatch } from "$ui/hatch/hatch.svelte";
  import Sheet from "$ui/hatch/Sheet.svelte";
  import type { RuleSide } from "$ui/ruleWording";
  import { tutorial } from "$ui/tutorial/tutorial.svelte";
  import { whenIdle } from "$lib/idle";

  /**
   * The cabinet behind the hatch, seen from the front. On its shelf lie two piles, one card
   * thick for every card that is left. The mouse's height goes through a pile: it opens there, and
   * that card stands up in the gap. A click drops it into the slot under the shelf; ADD RULE takes
   * both cards down out of their slots.
   */
  let { height }: { height: number } = $props();

  /** a card's thickness, and the size of the ones in the slots */
  const EDGE = 8;
  const SLOT = 212;
  const SHELF = 24;
  const SIDES = ["criteria", "effect"] as const;
  const most = $derived(Math.max(...SIDES.map((side) => hatch.all(side).length)));
  /** above the shelf; below it there is always the same room for the slots */
  const above = $derived(height - SHELF - SLOT - 82);
  const card = $derived(Math.floor(Math.min(330, above - 26 - most * EDGE)));

  /**
   * How many cards of each pile have their print already. Behind the shut hatch nobody sees them, and
   * setting the text of them all at once holds up whatever is moving: a few at a time, once you are in
   */
  let printed = $state(0);
  $effect(() => {
    if (printed < most && !tutorial.covered) return whenIdle(() => (printed += 2), 100);
    return undefined;
  });

  let at: Record<RuleSide, number> = $state({ criteria: 0, effect: 0 });
  let hot: RuleSide | null = $state(null);
  /** what still lies there, from the top down: cards of rules in play are on the wall */
  const piles = $derived(
    SIDES.map((side) => {
      const left = hatch.pile(side);
      return { side, left, now: hot === side ? Math.min(at[side], left.length - 1) : -1 };
    }),
  );
  /** nobody stacks cards perfectly: every card a few pixels off, always the same */
  const askew = (side: RuleSide, text: string) =>
    Math.round(((Math.sin((hatch.all(side).indexOf(text) + 1) * 12.9) * 43758.5) % 1) * 5);

  function through(event: PointerEvent, side: RuleSide, count: number) {
    const r = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const tall = count * EDGE + card;
    const y = ((event.clientY - r.top) / r.height) * above - (above - tall);
    // the open card stays about where the mouse is
    const n = Math.max(0, Math.min(count - 1, Math.floor(((y / tall - 0.12) / 0.76) * count)));
    if (hot === side && n === at[side]) return;
    hot = side;
    at[side] = n;
    session.sfx("click");
  }

  /** where the card in a slot came from, seen from the slot */
  let from: Record<RuleSide, string> = $state({ criteria: "none", effect: "none" });
  const slots: Partial<Record<RuleSide, HTMLElement>> = $state({});
  function put(event: MouseEvent, side: RuleSide, chosen: string | undefined) {
    const slot = slots[side];
    const face = (event.currentTarget as HTMLElement).querySelector(".now .face");
    if (!chosen || !slot || !face) return;
    const [a, b] = [face.getBoundingClientRect(), slot.getBoundingClientRect()];
    const k = SLOT / b.width;
    from[side] =
      `translate(${String((a.left - b.left) * k)}px, ${String((a.top - b.top) * k)}px) scale(${String(a.width / b.width)})`;
    hatch.pick(side, chosen);
    session.sfx("flip");
  }
  function key(event: KeyboardEvent, side: RuleSide, now: number, count: number) {
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!step) return;
    hot = side;
    at[side] = Math.max(0, Math.min(count - 1, now + step));
    event.preventDefault();
  }
</script>

<div class="cabinet" style:--above="{above}px" style:--card="{card}px" style:--edge="{EDGE}px">
  <div class="inside" style:height="{above}px"></div>
  {#each piles as { side, left, now } (side)}
    <button
      class="pile {side}"
      aria-label={left[now] ? `${t.rules.hatch[side]}: ${left[now]}` : t.rules.hatch[side]}
      data-tutorial="pile-{side}"
      onpointermove={(e) => {
        through(e, side, left.length);
      }}
      onpointerleave={() => (hot = null)}
      onblur={() => {
        // (a click on the other pile takes the focus away from this one)
        if (hot === side) hot = null;
      }}
      onkeydown={(e) => {
        key(e, side, now, left.length);
      }}
      onclick={(e) => {
        put(e, side, left[now]);
      }}
    >
      <span class="shadow"></span>
      <!-- the top card, seen at a flat angle -->
      <img
        class="lid"
        src={extraArtUrl(`${side}-front`)}
        alt=""
        draggable="false"
        style:transform="translateY({-left.length * EDGE - (now > 0 ? card : 0)}px) rotateX(86deg)"
        style:visibility={left.length > 0 && now !== 0 ? "inherit" : "hidden"}
      />
      {#each left as text, n (text)}
        <span
          class="card"
          class:now={n === now}
          style:transform="translate({n === now ? 0 : askew(side, text)}px, {-(left.length - 1 - n) * EDGE -
            (n < now ? card : 0)}px)"
        >
          <span class="edge"></span>
          <span class="face">
            {#if n < printed || hatch.open}<Sheet {text} {side} size={card} />{/if}
          </span>
        </span>
      {/each}
    </button>
  {/each}

  <div class="shelf" style:top="{above}px" style:height="{SHELF}px"></div>

  <div class="panel" style:top="{above + SHELF}px">
    {#each SIDES as side (side)}
      {@const chosen = hatch.picked(side)}
      <div class="tray {side}">
        <div class="mount">
          <div
            class="slot"
            data-tutorial="slots"
            bind:this={slots[side]}
            style:width="{SLOT}px"
            style:height="{SLOT}px"
          >
            {#if chosen !== null}
              {#key chosen}
                <button
                  class="put"
                  aria-label={t.rules.hatch.putBack}
                  style:--from={from[side]}
                  onclick={() => {
                    hatch.pick(side, null);
                    session.sfx("flip");
                  }}
                >
                  <Sheet text={chosen} {side} size={SLOT} />
                </button>
              {/key}
            {/if}
          </div>
          <span class="well">
            {#each hatch.falling as pair (pair.key)}
              <span class="falling"><Sheet text={pair[side]} {side} size={SLOT} /></span>
            {/each}
          </span>
        </div>
        <span class="ledge"></span>
      </div>
    {/each}
  </div>
</div>

<style>
  .cabinet {
    position: absolute;
    inset: 0;
    background: #120e1c;
  }
  /* back, sides and ceiling, straight from the front; a lamp under the ceiling */
  .inside {
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    border: 34px solid;
    border-bottom-width: 26px;
    border-color: #0c0914 #1d172c #3f365c #171223;
    background: radial-gradient(70% 90% at 50% 0, rgb(200 190 255 / 24%), transparent), var(--noise), #251e39;
    background-blend-mode: normal, overlay, normal;
  }
  .pile {
    position: absolute;
    top: 0;
    width: 420px;
    height: var(--above);
    padding: 0;
    border: 0;
    background: none;
    outline: none;
    cursor: pointer;
    touch-action: none;
  }
  .criteria {
    left: 62px;
  }
  .effect {
    right: 62px;
  }
  .shadow {
    position: absolute;
    left: calc(50% - var(--card) / 2 - 10px);
    bottom: 3px;
    width: calc(var(--card) + 34px);
    height: 16px;
    background: rgb(5 3 10 / 55%);
    clip-path: polygon(3% 0, 97% 0, 100% 100%, 0 100%);
  }
  .lid,
  .card {
    position: absolute;
    left: calc(50% - var(--card) / 2);
    bottom: 6px;
    width: var(--card);
    pointer-events: none;
    transition: transform 80ms linear;
  }
  .lid {
    height: var(--card);
    transform-origin: 50% 100%;
    border-radius: 6.7%;
    filter: brightness(0.8);
  }
  .card {
    height: var(--edge);
  }
  /* cardboard from the side: the printed face on top, white under it */
  .edge {
    position: absolute;
    inset: 0;
    border-radius: 2px;
    background: linear-gradient(#5f8a3c 0 2px, #f4f1ea 2px 5px, #c9c4bd 5px 6.5px, #1b1126 6.5px);
  }
  .effect .edge {
    background: linear-gradient(#c0562c 0 2px, #f4f1ea 2px 5px, #c9c4bd 5px 6.5px, #1b1126 6.5px);
  }
  /* it stands up out of the pile */
  .face {
    position: absolute;
    left: 0;
    bottom: 0;
    transform-origin: 50% 100%;
    transform: perspective(900px) rotateX(88deg);
    visibility: hidden;
  }
  .now {
    z-index: 2;
  }
  .now .edge {
    visibility: hidden;
  }
  .now .face {
    transform: none;
    visibility: inherit;
    transition: transform 80ms linear;
  }
  .pile:focus-visible .shadow {
    background: var(--accent);
  }

  .shelf {
    position: absolute;
    left: 0;
    right: 0;
    background: var(--noise), #6d6588;
    background-blend-mode: overlay, normal;
    border-block: 4px solid #07050c;
    box-shadow:
      inset 0 4px 0 #a69ec0,
      inset 0 -4px 0 #3a3352,
      0 10px 0 rgb(0 0 0 / 45%);
    z-index: 3;
  }
  .panel {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    background: var(--noise), #211a33;
    background-blend-mode: overlay, normal;
  }
  /* the wall's card reader (ui/Rules.svelte), twice */
  .tray {
    position: absolute;
    top: 28px;
    width: 272px;
  }
  .tray.criteria {
    left: 136px;
  }
  .tray.effect {
    right: 136px;
  }
  .mount {
    position: relative;
    height: 230px;
    margin: 0 10px;
    display: grid;
    justify-content: center;
    align-content: end;
    background: #0a0710;
    border: 4px solid #07050c;
    border-bottom: 0;
    box-shadow:
      inset 0 14px 0 #050309,
      inset 12px 0 0 #140f1d,
      inset -12px 0 0 #261f35,
      inset 0 -8px 0 #3d3454,
      0 0 0 4px #3a3150;
  }
  .ledge {
    position: relative;
    z-index: 5;
    display: block;
    height: 22px;
    background: linear-gradient(#c9c3d4 0 4px, #8c86a0 4px 14px, #4a4556 14px);
    border: 4px solid #07050c;
  }
  .slot {
    position: relative;
    z-index: 4;
  }
  .put {
    position: absolute;
    inset: 0;
    padding: 0;
    border: 0;
    background: none;
    transform-origin: 0 0;
    animation: put 130ms linear;
    cursor: pointer;
  }
  @keyframes put {
    from {
      transform: var(--from);
    }
  }
  /* down behind the ledge */
  .well {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }
  .falling {
    position: absolute;
    left: calc(50% - 106px);
    bottom: 0;
    animation: fall 260ms linear both;
  }
  @keyframes fall {
    to {
      transform: translateY(240px);
    }
  }
</style>
