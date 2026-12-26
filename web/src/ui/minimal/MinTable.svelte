<script lang="ts">
  import { session } from "$app/session.svelte";
  import { playerName, type LobbyModel } from "$model/model";
  import { tableSeats, type TableSeat } from "$model/seats";
  import type { Card } from "$protocol/generated/Card";
  import type { PlayerId } from "$protocol/generated/PlayerId";
  import { formatCount } from "$protocol/counts";
  import { BUBBLE_MS, REVEAL_MS, bubbleFor, type Bubble } from "$director/presentation";
  import { extraArtUrl, onCardArt, preloadCardArt, scannedFaceUrl } from "$theme/art/scans";
  import { FLAT_HAND_H, FLAT_HAND_W, FLAT_TIP } from "$theme/art/flatHand";
  import { t } from "$i18n/en";
  import FlatHand from "$ui/minimal/FlatHand.svelte";
  import { play } from "$ui/play.svelte";

  /**
   * The minimal look's table (D89): a round table with the stop card in the middle and the seats
   * on its rim, you at the bottom and the next player on your left. Who sits where, what a speech
   * bubble says and how long a revealed card stays up are the classic table's own
   * (model/seats, director/presentation); this only draws them flat:
   * - a seat is its revealed pile (top card, or an empty place) with the hidden count and the name;
   *   between matches the players' hands, empty seats dashed;
   * - a card just revealed flips up off its pile, big enough to read, and settles back;
   * - hits are flat hands reaching in from the hitter's seat, tips on the stop card, latest on top.
   * The table is the same size before and during a match.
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

  /** the table's radius, in cqmin of the space it has (the seats' cards sit on it) */
  const RIM = 35;
  /** the dial's minutes */
  const MARKS = Array.from({ length: 60 }, (_, i) => i);
  /** a speech bubble fades out over this long after BUBBLE_MS */
  const FADE_MS = 380;

  /** how many card pictures have arrived while this table is up: the faces are looked up again */
  let arrived = $state(0);
  $effect(() => onCardArt(() => arrived++));
  void preloadCardArt();
  const back = extraArtUrl("back");
  const stop = extraArtUrl("stop");
  const faceOf = (card: Card) => (arrived >= 0 ? scannedFaceUrl(card) : null);

  const match = $derived(lobby.game.match);
  const seats = $derived(
    tableSeats(lobby).map((seat, i, all) => ({ ...seat, angle: 90 + (i * 360) / all.length })),
  );
  /** the table itself says it (D105): red when an error is reported, violet when somebody has won */
  const moment = $derived.by(() => {
    if (play.splash) {
      const { reporter, key } = play.splash;
      return { kind: "error", player: reporter, key, big: t.min.errorMoment } as const;
    }
    const end = lobby.game.lastMatchEnd;
    if (match || !play.showWinner || end === null || typeof end !== "object") return null;
    const player = end.PlayerWonMatch;
    return { kind: "won", player, key: -1, big: playerName(lobby, player) } as const;
  });
  /** a word as large as fits between the seats (cqmin), by its length */
  const fitting = (word: string) => Math.min(14, Math.max(4.6, 70 / Math.max(1, word.length)));
  const angleOf = (id: PlayerId) => seats.find((seat) => seat.id === id)?.angle ?? null;
  const nameOf = (id: PlayerId) => playerName(lobby, id);
  const skinOf = (id: PlayerId) => lobby.players.find((p) => p.id === id)?.skin;

  /** a point `reach` of the way out to the rim at `angle`: an offset from the middle, in cqmin */
  const at = (angle: number, reach = 1) => {
    const a = (angle * Math.PI) / 180;
    return { x: Math.cos(a) * RIM * reach, y: Math.sin(a) * RIM * reach };
  };

  /**
   * where a seat's speech bubble goes: beside its pile on the owner's left (as the classic table
   * puts it), so it never covers a card
   */
  const beside = (angle: number) => {
    const a = (angle * Math.PI) / 180;
    const seat = at(angle);
    // clear of the seat's card and of its name plate
    const side = 18;
    return { x: seat.x - Math.sin(a) * side, y: seat.y + Math.cos(a) * side };
  };

  // ---- what the cues add: speech bubbles, cards popping up (each for a while, per player)
  let bubbles: Record<PlayerId, Bubble & { key: number }> = $state({});
  let pops: Record<PlayerId, { key: number; card: Card }> = $state({});
  /** the seat whose top card is held up to read (see reading a pile, below) */
  let peek: PlayerId | null = $state(null);
  let keys = 0;
  function without<T>(all: Record<PlayerId, T>, player: PlayerId): Record<PlayerId, T> {
    return Object.fromEntries(Object.entries(all).filter(([id]) => Number(id) !== player));
  }
  $effect(() =>
    session.onCue((cue) => {
      const said = bubbleFor(cue);
      if (said) {
        const key = ++keys;
        bubbles = { ...bubbles, [said.player]: { ...said, key } };
        setTimeout(() => {
          if (bubbles[said.player]?.key === key) bubbles = without(bubbles, said.player);
        }, BUBBLE_MS + FADE_MS);
      }
      if (cue.kind === "reveal") {
        const key = ++keys;
        const player = cue.player;
        pops = { ...pops, [player]: { key, card: cue.card } };
        setTimeout(() => {
          if (pops[player]?.key === key) pops = without(pops, player);
        }, REVEAL_MS);
      }
      if (cue.kind === "snapshot" || cue.kind === "match-start" || cue.kind === "match-end") {
        bubbles = {};
        pops = {};
      }
      // a card being read goes back with its pile at the end of the round (or it would pop up
      // again, unasked, when that player plays next round)
      if (cue.kind === "round-end" || cue.kind === "snapshot" || cue.kind === "match-end") peek = null;
    }),
  );
  /** the top of a pile, not counting a card still up in the air over it */
  const topOf = (seat: TableSeat) => seat.revealed.at(pops[seat.id] ? -2 : -1) ?? null;

  // ---- reading a pile: its top card lifts up to read while hovered (mouse), or after a tap
  // (touch) until tapped again or anywhere else (as the classic table's hover does)
  function hover(event: PointerEvent, player: PlayerId, over: boolean) {
    // (in the tutorial the robot's words may be there, and the pointer happens to be over a pile)
    if (event.pointerType !== "mouse" || session.scripted) return;
    if (over) peek = player;
    else if (peek === player) peek = null;
  }
  function tap(event: MouseEvent, player: PlayerId) {
    event.stopPropagation();
    peek = peek === player ? null : player;
  }
  // a tap anywhere else puts the card back
  $effect(() => {
    if (peek === null) return;
    const away = () => (peek = null);
    addEventListener("click", away);
    return () => {
      removeEventListener("click", away);
    };
  });

  const tipX = (FLAT_TIP.x / FLAT_HAND_W) * 100;
  const tipY = (FLAT_TIP.y / FLAT_HAND_H) * 100;
</script>

<div
  class="table"
  style:--rim="{RIM}cqmin"
  style:--reveal="{REVEAL_MS}ms"
  style:--bubble="{BUBBLE_MS + FADE_MS}ms"
>
  <!-- a clock's dial (D105): in a turn's last seconds its rim runs out in red -->
  <svg
    class="dial"
    class:tick={pulse % 2 === 1}
    class:tock={pulse > 0 && pulse % 2 === 0}
    viewBox="-100 -100 200 200"
    aria-hidden="true"
  >
    <circle r="100" class="edge" />
    <circle r="93" class="felt" />
    {#each MARKS as i (i)}
      {@const hour = i % 5 === 0}
      <line
        class:hour
        y1={hour ? -77 : -84}
        y2="-88"
        stroke-width={hour ? 2.6 : 1.1}
        transform="rotate({i * 6})"
      />
    {/each}
    {#if urgency > 0}
      <circle
        r="96.5"
        class="left"
        pathLength="100"
        stroke-dasharray="{(1 - urgency) * 100} 100"
        transform="rotate(-90)"
      />
    {/if}
    {#if moment}
      {#key moment.key}
        <!-- red spreads from the seat of whoever reported; violet from the middle, after the rim -->
        <clipPath id="min-dial"><circle r="100" /></clipPath>
        <g clip-path="url(#min-dial)">
          {#if moment.kind === "error"}
            {@const from = at(angleOf(moment.player) ?? 90, 100 / RIM)}
            <circle class="spread" r="205" cx={from.x} cy={from.y} />
          {:else}<circle class="spread won" r="101" />{/if}
        </g>
        {#if moment.kind === "won"}
          <circle r="96.5" class="round" pathLength="100" transform="rotate(-90)" />
        {/if}
      {/key}
    {/if}
  </svg>
  {#if moment}
    {#key moment.key}
      <p class="moment {moment.kind}" aria-live="assertive">
        <b style:font-size="{fitting(moment.big)}cqmin">{moment.big}</b>
        {moment.kind === "error" ? t.min.reportedBy(nameOf(moment.player)) : t.min.winsTheMatch}
      </p>
    {/key}
  {:else if match}
    <img class="stop m-card" data-tutorial="stop" src={stop} alt="" draggable="false" />
    {#if match.pool > 0}<span class="pool" title={t.min.pool(match.pool)} aria-label={t.min.pool(match.pool)}>
        {match.pool}
      </span>{/if}
  {/if}

  {#each moment ? [] : play.hits as h (h.key)}
    {@const angle = angleOf(h.player)}
    {#if angle !== null}
      {#each h.hit === "Double" ? [-1, 1] : [0] as side (side)}
        <div
          class="hand"
          style:transform-origin="{tipX}% {tipY}%"
          style:transform="translate(-{tipX}%, -{tipY}%) rotate({angle - 90}deg) translateX({side * 34}%)"
        >
          <FlatHand skin={skinOf(h.player)} palm={h.hit === "UpsideDown"} mirror={side < 0} />
        </div>
      {/each}
    {/if}
  {/each}

  {#each seats as seat (seat.id)}
    {@const p = at(seat.angle)}
    {@const top = topOf(seat)}
    <div
      class="seat"
      data-tutorial={seat.isYou ? "pile" : `card-${String(seat.id)}`}
      class:you={seat.isYou}
      class:off={seat.offline}
      class:ghost={seat.ghost}
      class:above={Math.sin((seat.angle * Math.PI) / 180) < -0.2}
      style:left="calc(50% + {p.x}cqmin)"
      style:top="calc(50% + {p.y}cqmin)"
    >
      <!-- a seat is a place, not a control: you lay with the keys -->
      <div class="slot" class:waiting={seat.waiting}>
        {#if seat.waiting}
          <span class="lobbyhand"><FlatHand skin={seat.skin} /></span>
        {:else if top}
          {@const face = faceOf(top)}
          <button
            class="read"
            data-reads
            aria-label={t.min.readCard(seat.name)}
            aria-pressed={peek === seat.id}
            onpointerenter={(e) => {
              hover(e, seat.id, true);
            }}
            onpointerleave={(e) => {
              hover(e, seat.id, false);
            }}
            onclick={(e) => {
              tap(e, seat.id);
            }}
          >
            {#if face}<img
                class="card m-card"
                src={face}
                alt="{t.clockName(top.clock)} {formatCount(top.time)}"
                draggable="false"
              />{:else}<span class="card blank"></span>{/if}
          </button>
        {:else}
          <!-- nothing revealed (yet), or nobody sitting here; whoever starts the round is told so
               where their first card goes -->
          <span class="empty" class:starts={seat.starts}>{seat.starts ? t.min.starts : ""}</span>
        {/if}
        {#if match}<span class="count" aria-label={t.min.hidden(seat.hidden)}>{seat.hidden}</span>{/if}
      </div>
      <span class="name">
        {#if !seat.ghost}<span class="dot" class:robot={seat.skin === "Robot"}></span>{/if}
        {seat.ghost ? t.game.emptySeat : seat.name}
      </span>
    </div>
  {/each}

  {#each seats as seat (seat.id)}
    {#if pops[seat.id]}
      {@const up = pops[seat.id]}
      {@const from = at(seat.angle)}
      {@const to = at(seat.angle, 0.5)}
      {@const face = up ? faceOf(up.card) : null}
      {#key up?.key}
        <!-- turns face up as it rises off the pile (as the classic table's reveal does) -->
        <div
          class="pop timed"
          style:--hold="{REVEAL_MS}ms"
          style:left="calc(50% + {to.x}cqmin)"
          style:top="calc(50% + {to.y}cqmin)"
          style:--dx="{from.x - to.x}cqmin"
          style:--dy="{from.y - to.y}cqmin"
        >
          <img class="side m-card raised" src={face ?? back} alt="" draggable="false" />
          <img class="side back m-card raised" src={back} alt="" draggable="false" />
        </div>
      {/key}
    {/if}
  {/each}

  {#each seats as seat (seat.id)}
    {@const top = topOf(seat)}
    {#if peek === seat.id && top && !pops[seat.id]}
      {@const from = at(seat.angle)}
      {@const to = at(seat.angle, 0.5)}
      {@const face = faceOf(top)}
      <!-- the pile's top card, up to read where a revealed card is read -->
      <div
        class="held"
        style:left="calc(50% + {to.x}cqmin)"
        style:top="calc(50% + {to.y}cqmin)"
        style:--dx="{from.x - to.x}cqmin"
        style:--dy="{from.y - to.y}cqmin"
      >
        <img class="side m-card raised" src={face ?? back} alt="" draggable="false" />
      </div>
    {/if}
  {/each}

  {#each seats as seat (seat.id)}
    {#if bubbles[seat.id]}
      {@const b = bubbles[seat.id]}
      {@const q = beside(seat.angle)}
      {#key b?.key}
        <span
          class="bubble timed"
          data-tutorial="said-{seat.id}"
          class:phrase={b?.phrase}
          style:--hold="{BUBBLE_MS + FADE_MS}ms"
          style:left="calc(50% + {q.x}cqmin)"
          style:top="calc(50% + {q.y}cqmin)"
        >
          {b?.text}
        </span>
      {/key}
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
    /* a name's plate: its line and padding */
    --name-h: calc(max(12px, var(--card) * 0.22) * 1.2 + 2px);
  }
  .dial {
    position: absolute;
    left: 50%;
    top: 50%;
    width: calc(var(--rim) * 2);
    height: calc(var(--rim) * 2);
    translate: -50% -50%;
  }
  .edge {
    fill: var(--m-table-line);
  }
  .felt {
    fill: var(--m-table);
  }
  .dial line {
    stroke: var(--m-table-line);
    stroke-linecap: round;
  }
  .dial .hour {
    stroke: color-mix(in srgb, var(--m-table-line), var(--m-text) 45%);
  }
  .left {
    fill: none;
    stroke: var(--m-hard);
    stroke-width: 7;
    transition: stroke-dasharray 120ms linear;
  }
  .spread {
    fill: var(--m-hard);
    transform-box: fill-box;
    transform-origin: center;
    animation: spread 420ms cubic-bezier(0.3, 0, 0.3, 1);
  }
  .spread.won {
    fill: var(--m-accent);
    animation: spread 380ms 520ms cubic-bezier(0.2, 0, 0.2, 1) backwards;
  }
  @keyframes spread {
    from {
      scale: 0;
    }
  }
  .round {
    fill: none;
    stroke: var(--m-accent);
    stroke-width: 7;
    stroke-dasharray: 100 100;
    animation: round 620ms cubic-bezier(0.4, 0, 0.4, 1);
  }
  @keyframes round {
    from {
      stroke-dasharray: 0 100;
    }
  }
  /* over a card still up in the air, under the speech */
  .moment {
    position: absolute;
    left: 50%;
    top: 50%;
    z-index: 9;
    translate: -50% -50%;
    width: 46cqmin;
    margin: 0;
    font: 600 max(12px, 3.8cqmin) / 1.3 var(--m-font);
    text-align: center;
    color: #fff;
    pointer-events: none;
    animation: word 260ms 120ms backwards ease-out;
  }
  .moment.won {
    color: var(--m-on-accent);
    animation-delay: 760ms;
  }
  .moment b {
    display: block;
    margin-bottom: 1.4cqmin;
    font-weight: 900;
    line-height: 0.98;
    letter-spacing: -0.02em;
    overflow-wrap: anywhere;
  }
  @keyframes word {
    from {
      opacity: 0;
      scale: 0.86;
    }
  }
  .dial.tick {
    animation: tick 500ms ease-out;
  }
  .dial.tock {
    animation: tock 500ms ease-out;
  }
  /* two of the same, so that every beat starts one anew */
  @keyframes tick {
    from {
      scale: 1.02;
    }
  }
  @keyframes tock {
    from {
      scale: 1.02;
    }
  }
  .stop {
    position: absolute;
    left: 50%;
    top: 50%;
    /* as big as the cards at the seats */
    width: var(--card);
    height: var(--card);
    transform: translate(-50%, -50%);
    user-select: none;
  }
  /* the pool's count: a badge on the stop card's corner, like the seats' counts */
  .pool {
    position: absolute;
    left: calc(50% + var(--card) / 2);
    top: calc(50% - var(--card) / 2);
    z-index: 4;
    transform: translate(-60%, -40%);
    min-width: max(22px, calc(var(--card) * 0.4));
    height: max(22px, calc(var(--card) * 0.4));
    padding: 0 5px;
    display: grid;
    place-items: center;
    border-radius: 999px;
    background: var(--m-raised);
    box-shadow: inset 0 0 0 1.5px var(--m-line);
    color: var(--m-muted);
    font: 700 max(12px, calc(var(--card) * 0.22)) var(--m-font);
  }
  /* layers, bottom to top: table, hands on the stop card, seats, a card up to read, speech */
  .hand {
    position: absolute;
    left: 50%;
    top: 50%;
    z-index: 3;
    /* sized with the cards (the stop card is one) */
    width: calc(var(--card) * 1.2 * 60 / 110);
    height: calc(var(--card) * 1.2);
    pointer-events: none;
    animation: slap 160ms ease-out;
  }
  @keyframes slap {
    from {
      opacity: 0;
      scale: 1.25;
    }
  }
  .seat {
    position: absolute;
    z-index: 5;
    width: calc(var(--card) * 1.8);
    transform: translate(-50%, calc(var(--card) / -2));
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
  }
  /* a name under its pile keeps clear of the count hanging off the pile's corner */
  .seat:not(.above) .name {
    margin-top: calc(var(--card) * 0.08);
  }
  /* seats on the far side of the table: the name outside, above the pile, keeping the middle clear */
  .seat.above {
    flex-direction: column-reverse;
    /* the card's middle stays on the rim: lift it by the name (its plate's height) and the gap */
    transform: translate(-50%, calc(var(--card) / -2 - 4px - var(--name-h)));
  }
  .seat.off {
    opacity: 0.5;
  }
  /* the pile's place: opaque, so the table's rings stop at it */
  .slot {
    position: relative;
    width: var(--card);
    height: var(--card);
    border-radius: 6.7%;
    background: var(--m-bg);
  }
  .slot.waiting {
    background: var(--m-surface);
    border-radius: 50%;
  }
  .card {
    display: block;
    width: 100%;
    height: 100%;
    user-select: none;
  }
  /* a pile's top card: a button that lifts it up to read */
  .read {
    display: block;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    border-radius: 6.7%;
    background: none;
    cursor: zoom-in;
  }
  .read[aria-pressed="true"] {
    cursor: zoom-out;
  }
  .read:focus-visible {
    outline: 2px solid var(--m-accent);
    outline-offset: 3px;
  }
  /* a pile's top card held up to read: rises off the pile, stays while it is read */
  .held {
    position: absolute;
    z-index: 8;
    width: 30cqmin;
    height: 30cqmin;
    transform: translate(-50%, -50%);
    pointer-events: none;
    animation: hold 220ms cubic-bezier(0.2, 0.7, 0.3, 1);
  }
  @keyframes hold {
    from {
      transform: translate(-50%, -50%) translate(var(--dx), var(--dy)) scale(0.43);
    }
  }
  .card.blank {
    border-radius: 6.7%;
    background: var(--m-raised);
  }
  .empty {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    border: 2px dashed var(--m-line);
    border-radius: 6.7%;
  }
  .empty.starts {
    border-color: var(--m-accent);
    color: var(--m-text);
    font: 700 max(11px, calc(var(--card) * 0.21)) / 1 var(--m-font);
  }
  .lobbyhand {
    display: block;
    width: 50%;
    height: 82%;
    margin: 9% auto 0;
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
  /* the name on a small plate of the background, so the rings do not run through it */
  .name {
    display: flex;
    align-items: center;
    gap: 5px;
    max-width: 100%;
    padding: 1px 6px;
    border-radius: 8px;
    background: var(--m-bg);
    height: var(--name-h);
    box-sizing: border-box;
    font: 600 max(12px, calc(var(--card) * 0.22)) / 1.2 var(--m-font);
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
  .dot.robot {
    background: #9aa9a8;
  }
  /* a revealed card, up to read: rises off its pile turning face up, holds, settles back */
  .pop {
    position: absolute;
    z-index: 8;
    width: 30cqmin;
    height: 30cqmin;
    transform: translate(-50%, -50%);
    transform-style: preserve-3d;
    pointer-events: none;
    animation: pop var(--reveal) linear forwards;
  }
  .side {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    backface-visibility: hidden;
    /* (Firefox hides the reverse only of a side that is itself turned, if by nothing) */
    transform: rotateY(0deg);
  }
  .side.back {
    transform: rotateY(180deg);
  }
  @keyframes pop {
    0% {
      transform: translate(-50%, -50%) translate(var(--dx), var(--dy)) scale(0.43) rotateY(180deg);
      animation-timing-function: cubic-bezier(0.2, 0.7, 0.3, 1);
    }
    27% {
      transform: translate(-50%, -50%) rotateY(0deg);
    }
    74% {
      transform: translate(-50%, -50%);
      animation-timing-function: cubic-bezier(0.55, 0, 0.8, 0.35);
    }
    100% {
      transform: translate(-50%, -50%) translate(var(--dx), var(--dy)) scale(0.43);
    }
  }
  .bubble {
    position: absolute;
    z-index: 10;
    transform: translate(-50%, -50%);
    padding: 6px 12px;
    border-radius: 16px;
    background: var(--m-text);
    color: var(--m-bg);
    font: 800 max(15px, 3.4cqmin) var(--m-font);
    white-space: nowrap;
    box-shadow: 0 4px 12px var(--m-shade);
    animation: say var(--bubble) ease-out forwards;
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
    6% {
      opacity: 1;
      transform: translate(-50%, -50%) scale(1);
    }
    87% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }
</style>
