<script lang="ts">
  import { session } from "$app/session.svelte";
  import { playerName, revealedOf, type LobbyModel } from "$model/model";
  import type { Card } from "$protocol/generated/Card";
  import type { HandSkin } from "$protocol/generated/HandSkin";
  import type { PlayerId } from "$protocol/generated/PlayerId";
  import { formatCount } from "$protocol/counts";
  import { extraArtUrl, preloadCardArt, scannedFaceUrl } from "$theme/art/scans";
  import { FLAT_HAND_H, FLAT_HAND_W, FLAT_TIP } from "$theme/art/flatHand";
  import { t } from "$i18n/en";
  import FlatHand from "$ui/minimal/FlatHand.svelte";
  import { play } from "$ui/play.svelte";

  /**
   * The minimal look's table (D89): an abstract round table, the stop card in the middle and the
   * seats in a ring, you at the bottom and the next player on your left, as in the classic look.
   * A seat shows the top card of its revealed pile and how many cards are still hidden. Hits are
   * flat hands reaching in from the hitter's seat, fingertips on the middle, the latest on top.
   * Presentation only: what was said and hit comes from the director's cues, the rest from the model.
   */
  let {
    lobby,
    urgency,
    pulse,
  }: {
    lobby: LobbyModel;
    /** 0..1, the last seconds before a timeout (presentation of the server's timer setting) */
    urgency: number;
    /** bumps once per tick-tack */
    pulse: number;
  } = $props();

  let artReady = $state(false);
  void preloadCardArt().then(() => (artReady = true));
  const stop = extraArtUrl("stop");

  interface SeatView {
    readonly id: PlayerId;
    readonly name: string;
    readonly skin: HandSkin | undefined;
    /** the revealed pile, the top card last */
    readonly cards: readonly Card[];
    readonly hidden: number | null;
    readonly isYou: boolean;
    readonly starts: boolean;
    readonly offline: boolean;
    readonly ghost: boolean;
    /** in the ring: angle (degrees, 90 = bottom) */
    readonly angle: number;
  }

  const match = $derived(lobby.game?.match ?? null);
  const seats = $derived.by((): SeatView[] => {
    const player = (id: PlayerId) => lobby.players.find((p) => p.id === id);
    let list: Omit<SeatView, "angle">[];
    if (match) {
      const round = match.round;
      const opened = round?.actions.some(
        (action) => typeof action.type === "object" && "Move" in action.type,
      );
      list = match.seats.map((seat) => {
        const cards = revealedOf(round, seat.id);
        return {
          id: seat.id,
          name: playerName(lobby, seat.id),
          skin: player(seat.id)?.skin,
          cards,
          hidden: seat.hidden,
          isYou: seat.id === lobby.you,
          starts: round?.starter === seat.id && opened === false,
          offline: player(seat.id)?.online === false,
          ghost: false,
        };
      });
    } else {
      list = lobby.players.map((p) => ({
        id: p.id,
        name: p.name,
        skin: p.skin,
        cards: [],
        hidden: null,
        isYou: p.id === lobby.you,
        starts: false,
        offline: !p.online,
        ghost: false,
      }));
      // empty chairs until there are enough to play
      for (let i = list.length; i < 3; i++)
        list.push({
          id: -1 - i,
          name: t.min.emptySeat,
          skin: undefined,
          cards: [],
          hidden: null,
          isYou: false,
          starts: false,
          offline: false,
          ghost: true,
        });
    }
    // you at the bottom; the next player sits on your left, so the ring runs clockwise on screen
    const me = Math.max(
      0,
      list.findIndex((seat) => seat.isYou),
    );
    const n = list.length;
    return list.map((seat, i) => ({ ...seat, angle: 90 + (((i - me + n) % n) * 360) / n }));
  });
  /**
   * the table's radius (cqmin): seats with cards need room for a card on the rim; before a match
   * the seats are slim hands, so the ring widens and leaves the middle for the next-match panel
   */
  const rim = $derived(match ? 35 : 42);
  const angleOf = (id: PlayerId) => seats.find((seat) => seat.id === id)?.angle ?? null;

  /**
   * a point on the table's rim at `angle` (`reach` of the way out), as an offset from the middle
   * in cqmin: every seat sits on the same circle, whatever the shape of the space around it
   */
  const at = (angle: number, reach = 1) => {
    const a = (angle * Math.PI) / 180;
    return { x: Math.cos(a) * rim * reach, y: Math.sin(a) * rim * reach };
  };

  // ---- what the cues add on top: hands on the stop card, and speech bubbles
  interface Bubble {
    readonly key: number;
    readonly text: string;
    readonly phrase: boolean;
  }
  let bubbles: Record<PlayerId, Bubble> = $state({});
  /**
   * A card just revealed pops up from its pile, big enough to read, then settles onto the pile
   * (as in the classic look; with animations off it simply stays up as long)
   */
  let pops: Record<PlayerId, { readonly key: number; readonly card: Card }> = $state({});
  const REVEAL_MS = 950;
  function pop(player: PlayerId, card: Card) {
    const key = ++keys;
    pops = { ...pops, [player]: { key, card } };
    setTimeout(() => {
      if (pops[player]?.key === key)
        pops = Object.fromEntries(Object.entries(pops).filter(([id]) => Number(id) !== player));
    }, REVEAL_MS);
  }
  /** the card on top of a pile, not counting one still popped up over it */
  const topOf = (seat: SeatView) => seat.cards.at(pops[seat.id] ? -2 : -1) ?? null;
  let keys = 0;

  function bubble(player: PlayerId, text: string, phrase: boolean) {
    const key = ++keys;
    bubbles = { ...bubbles, [player]: { key, text, phrase } };
    setTimeout(() => {
      if (bubbles[player]?.key === key) {
        bubbles = Object.fromEntries(Object.entries(bubbles).filter(([id]) => Number(id) !== player));
      }
    }, 2600);
  }

  $effect(() =>
    session.onCue((cue) => {
      switch (cue.kind) {
        case "reveal":
          pop(cue.player, cue.card);
          if (cue.said) bubble(cue.player, formatCount(cue.said), cue.said === "NameOfThisRule");
          break;
        case "say":
          bubble(cue.player, formatCount(cue.said), cue.said === "NameOfThisRule");
          break;
        case "declare-win":
          bubble(cue.player, t.game.iWon, true);
          break;
        case "round-start":
        case "match-start":
        case "match-end":
        case "snapshot":
          bubbles = {};
          pops = {};
          break;
        case "hit":
        case "round-end":
        case "pickup":
        case "to-pool":
        case "report":
        case "rule-added":
        case "player-left":
          break;
      }
    }),
  );

  const faceOf = (card: Card) => (artReady ? scannedFaceUrl(card) : null);
  const tipX = (FLAT_TIP.x / FLAT_HAND_W) * 100;
  const tipY = (FLAT_TIP.y / FLAT_HAND_H) * 100;
</script>

<div class="table" style:--urgency={urgency} style:--rim="{rim}cqmin">
  <div class="cloth" class:tick={pulse % 2 === 1} class:tock={pulse > 0 && pulse % 2 === 0}></div>
  <div class="inner"></div>
  {#if match}
    <img class="stop" src={stop} alt="" draggable="false" />
    {#if match.pool > 0}<span class="pool">{t.min.pool(match.pool)}</span>{/if}
  {/if}

  {#each seats as seat (seat.id)}
    {@const p = at(seat.angle)}
    {@const top = topOf(seat)}
    <div
      class="seat"
      class:you={seat.isYou}
      class:off={seat.offline}
      class:ghost={seat.ghost}
      style:left="calc(50% + {p.x}cqmin)"
      style:top="calc(50% + {p.y}cqmin)"
    >
      <!-- a seat is a place, not a control: you lay with the keys -->
      <div class="slot" class:starts={seat.starts}>
        {#if seat.ghost}
          <span class="empty"></span>
        {:else if !match}
          <span class="lobbyhand"><FlatHand skin={seat.skin} /></span>
        {:else if top}
          {@const face = faceOf(top)}
          {#if face}<img class="card" src={face} alt="{top.clock} {top.time}" draggable="false" />{:else}<span
              class="card blank"
            ></span>{/if}
        {:else}
          <!-- nothing revealed yet: an empty place for the pile -->
          <span class="empty"></span>
        {/if}
        {#if seat.hidden !== null}<span class="count" aria-label="{seat.hidden} hidden">
            {seat.hidden}
          </span>{/if}
        {#if seat.starts}<span class="tag">{t.min.starts}</span>{/if}
      </div>
      <span class="name">
        {#if !seat.ghost}<span class="dot" style:background={seat.skin === "Robot" ? "#9aa9a8" : undefined}
          ></span>{/if}
        {seat.name}
      </span>
    </div>
    {#if bubbles[seat.id]}
      {@const b = bubbles[seat.id]}
      {@const q = at(seat.angle, 0.6)}
      {#key b?.key}
        <span
          class="bubble"
          class:phrase={b?.phrase}
          style:left="calc(50% + {q.x}cqmin)"
          style:top="calc(50% + {q.y}cqmin)"
        >
          {b?.text}
        </span>
      {/key}
    {/if}
  {/each}

  {#each seats as seat (seat.id)}
    {#if pops[seat.id]}
      {@const up = pops[seat.id]}
      {@const from = at(seat.angle)}
      {@const to = at(seat.angle, 0.62)}
      {@const face = up ? faceOf(up.card) : null}
      {#key up?.key}
        <img
          class="pop timed"
          src={face ?? stop}
          alt=""
          draggable="false"
          style:--hold="{REVEAL_MS}ms"
          style:left="calc(50% + {to.x}cqmin)"
          style:top="calc(50% + {to.y}cqmin)"
          style:--dx="{from.x - to.x}cqmin"
          style:--dy="{from.y - to.y}cqmin"
        />
      {/key}
    {/if}
  {/each}

  {#each play.hits as h (h.key)}
    {@const angle = angleOf(h.player)}
    {@const skin = lobby.players.find((p) => p.id === h.player)?.skin}
    {#if angle !== null}
      {#each h.hit === "Double" ? [-1, 1] : [0] as side (side)}
        <div
          class="hand"
          style:transform-origin="{tipX}% {tipY}%"
          style:transform="translate(-{tipX}%, -{tipY}%) rotate({angle - 90}deg) translateX({side * 34}%)"
        >
          <FlatHand {skin} palm={h.hit === "UpsideDown"} mirror={side < 0} />
        </div>
      {/each}
    {/if}
  {/each}
</div>

<style>
  .table {
    position: relative;
    width: 100%;
    height: 100%;
    container-type: size;
    --card: clamp(40px, 13cqmin, 112px);
  }
  .cloth {
    position: absolute;
    left: 50%;
    top: 50%;
    width: calc(var(--rim) * 2);
    height: calc(var(--rim) * 2);
    transform: translate(-50%, -50%);
    border-radius: 50%;
    background: var(--m-table);
    box-shadow:
      inset 0 0 0 1.5px var(--m-table-line),
      0 0 calc(var(--urgency) * 6cqmin) calc(var(--urgency) * 1cqmin)
        color-mix(in srgb, var(--m-danger) calc(var(--urgency) * 70%), transparent);
  }
  /* a second, inner ring, as on the mockup */
  .inner {
    position: absolute;
    left: 50%;
    top: 50%;
    width: calc(var(--rim) * 1.24);
    height: calc(var(--rim) * 1.24);
    transform: translate(-50%, -50%);
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px var(--m-table-line);
  }
  .cloth.tick,
  .cloth.tock {
    animation: tick 500ms ease-out;
  }
  @keyframes tick {
    from {
      transform: translate(-50%, -50%) scale(1.02);
    }
  }
  .stop {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 22cqmin;
    height: 22cqmin;
    transform: translate(-50%, -50%);
    border-radius: 10%;
    box-shadow: 0 4px 14px var(--m-shade);
    user-select: none;
  }
  .pool {
    position: absolute;
    left: 50%;
    top: calc(50% + 13cqmin);
    transform: translateX(-50%);
    padding: 2px 8px;
    border-radius: 10px;
    background: var(--m-raised);
    font: 600 max(10px, 1.6cqmin) var(--m-font);
    color: var(--m-muted);
    white-space: nowrap;
  }
  .seat {
    position: absolute;
    width: calc(var(--card) * 1.7);
    transform: translate(-50%, calc(var(--card) / -2));
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    z-index: 7;
  }
  .seat.off {
    opacity: 0.5;
  }
  .slot {
    position: relative;
    width: var(--card);
    height: var(--card);
    padding: 0;
    border: 0;
    border-radius: 16%;
    background: none;
    color: inherit;
  }
  .slot.starts {
    box-shadow:
      0 0 0 3px var(--m-bg),
      0 0 0 5px var(--m-accent);
  }
  .card {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: 9%;
    box-shadow: 0 2px 6px var(--m-shade);
    user-select: none;
  }
  .card.blank {
    background: var(--m-raised);
  }
  /* a revealed card, up to read: flips up off its pile, holds, settles back (REVEAL_MS) */
  .pop {
    position: absolute;
    z-index: 10;
    width: 26cqmin;
    height: 26cqmin;
    border-radius: 9%;
    box-shadow: 0 10px 30px var(--m-shade);
    transform: translate(-50%, -50%);
    pointer-events: none;
    animation: pop 950ms linear forwards;
  }
  @keyframes pop {
    0% {
      transform: translate(-50%, -50%) translate(var(--dx), var(--dy)) scale(0.5) rotateY(90deg);
      animation-timing-function: cubic-bezier(0.2, 0.8, 0.3, 1);
    }
    27% {
      transform: translate(-50%, -50%);
    }
    74% {
      transform: translate(-50%, -50%);
      animation-timing-function: cubic-bezier(0.5, 0, 0.8, 0.4);
    }
    100% {
      transform: translate(-50%, -50%) translate(var(--dx), var(--dy)) scale(0.5);
    }
  }
  .empty {
    display: block;
    width: 100%;
    height: 100%;
    border: 2px dashed var(--m-line);
    border-radius: 16%;
  }
  .lobbyhand {
    display: block;
    width: 62%;
    height: 100%;
    margin: 0 auto;
  }
  .count {
    position: absolute;
    right: calc(var(--card) * -0.16);
    bottom: calc(var(--card) * -0.13);
    min-width: max(22px, calc(var(--card) * 0.4));
    height: max(22px, calc(var(--card) * 0.4));
    padding: 0 5px;
    display: grid;
    place-items: center;
    border-radius: 999px;
    background: var(--m-text);
    color: var(--m-bg);
    font: 700 max(12px, calc(var(--card) * 0.22)) var(--m-font);
  }
  .name {
    display: flex;
    align-items: center;
    gap: 5px;
    max-width: 100%;
    font: 600 max(12px, calc(var(--card) * 0.22)) var(--m-font);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .ghost .name {
    color: var(--m-muted);
  }
  .you .name {
    color: var(--m-accent);
  }
  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 4px;
    background: var(--m-accent);
  }
  .tag {
    position: absolute;
    left: 50%;
    top: 0;
    transform: translate(-50%, -60%);
    padding: 1px 7px;
    border-radius: 8px;
    background: var(--m-accent);
    color: var(--m-on-accent);
    font: 700 10px var(--m-font);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .bubble {
    position: absolute;
    /* over a card popping up, so what was said stays readable */
    z-index: 11;
    transform: translate(-50%, -50%);
    padding: 6px 12px;
    border-radius: 16px;
    background: var(--m-text);
    color: var(--m-bg);
    font: 800 max(15px, 3.4cqmin) var(--m-font);
    white-space: nowrap;
    box-shadow: 0 4px 12px var(--m-shade);
    animation: say 2600ms ease-out forwards;
    pointer-events: none;
  }
  .bubble.phrase {
    font-size: max(12px, 2.4cqmin);
    background: var(--m-accent);
    color: var(--m-on-accent);
  }
  @keyframes say {
    0% {
      opacity: 0;
      transform: translate(-50%, -30%) scale(0.85);
    }
    8% {
      opacity: 1;
      transform: translate(-50%, -50%) scale(1);
    }
    85% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }
  .hand {
    position: absolute;
    left: 50%;
    top: 50%;
    z-index: 3;
    width: calc(18cqmin * 60 / 110);
    height: 18cqmin;
    pointer-events: none;
    animation: slap 160ms ease-out;
  }
  @keyframes slap {
    from {
      opacity: 0;
      scale: 1.25;
    }
  }
</style>
