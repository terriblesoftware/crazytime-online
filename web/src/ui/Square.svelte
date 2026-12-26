<script lang="ts">
  import { session } from "$app/session.svelte";
  import { mountTable, type TableHandle } from "$app/table.svelte";
  import { isSpectating, mySeat, playerName, type LobbyModel } from "$model/model";
  import { tableRoom } from "$lib/tableRoom";
  import { CLOCK_OFF, type ClockEvent } from "$input/clock";
  import { HANDS_CLOSED, handsOnClick, handsOnMove, type HandMenu as HandMenuState } from "$input/hands";
  import type { HitType } from "$protocol/generated/HitType";
  import { t } from "$i18n/en";
  import Clock from "$ui/Clock.svelte";
  import ErrorStamp from "$ui/ErrorStamp.svelte";
  import OneOf from "$ui/OneOf.svelte";
  import ErrorButton from "$ui/ErrorButton.svelte";
  import HandMenu from "$ui/HandMenu.svelte";
  import { tutorial } from "$ui/tutorial/tutorial.svelte";
  import { DEFAULT_SKIN } from "$theme/art/hands";
  import { turnFrames } from "$theme/art/handTurnFrames";
  import RuleReveal from "$ui/RuleReveal.svelte";
  import SpaceBackdrop from "$ui/SpaceBackdrop.svelte";
  import Invite from "$ui/Invite.svelte";
  import RoundSign from "$ui/RoundSign.svelte";
  import WinCup from "$ui/WinCup.svelte";
  import WinShower from "$ui/WinShower.svelte";
  import Verdict from "$ui/Verdict.svelte";
  import { BANNER_MS, SPLASH_MS, play } from "$ui/play.svelte";

  let { lobby }: { lobby: LobbyModel } = $props();

  let square: HTMLElement | undefined = $state();
  /** all there is between the panels: space fills it, the square lies in the middle of it (D125) */
  let width = $state(0);
  let height = $state(0);
  const room = $derived(tableRoom(width, height));
  let stage: HTMLElement | undefined = $state();
  let errorButton: HTMLElement | undefined = $state();
  let slams = $state(0);
  let table: TableHandle | null = $state.raw(null);
  let hands: HandMenuState = $state(HANDS_CLOSED);
  let viaTarget = $state(false);

  // what the table shows and how input works is shared with the minimal look (ui/play.svelte.ts)
  $effect(() => play.attach());
  const game = $derived(lobby.game);
  const match = $derived(game.match);
  const mySkin = $derived(lobby.players.find((p) => p.id === lobby.you)?.skin);
  // (in the lobby already, so the match does not start with it; but not while you are on your way in)
  $effect(() => (tutorial.covered ? undefined : turnFrames(mySkin ?? DEFAULT_SKIN).prepare()));
  const watching = $derived(isSpectating(lobby));
  const round = $derived(match?.round ?? null);
  const seat = $derived(mySeat(lobby));
  const canAct = $derived(play.canAct);
  const name = (id: number) => playerName(lobby, id);
  const splash = $derived(play.splash);
  const winnerSays = $derived(play.winnerSays);

  // ---- table
  $effect(() => {
    const host = stage;
    if (!host) return;
    let disposed = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const hooks = {
      ownPile: () => {
        apply({ type: "pile" });
      },
      targetHover: (over: boolean) => {
        if (over && canAct && hands.kind === "closed") {
          viaTarget = true;
          hands = { kind: "open", hit: "Single" };
        } else if (!over && viaTarget) {
          viaTarget = false;
          hands = HANDS_CLOSED;
        }
      },
    };
    // the table must not stay away because something went wrong once (a graphics context that could
    // not be had, say): tried again, a little later each time
    const mount = (wait: number) => {
      mountTable(host, hooks).then(
        (handle) => {
          if (disposed) handle.destroy();
          else {
            table = handle;
            handle.setModel(lobby);
          }
        },
        (error: unknown) => {
          console.warn("the table could not be set up, trying again:", error);
          if (!disposed) retry = setTimeout(() => mount(Math.min(wait * 2, 15000)), wait);
        },
      );
    };
    mount(500);
    return () => {
      disposed = true;
      clearTimeout(retry);
      table?.destroy();
      table = null;
    };
  });

  // read `lobby` unconditionally so the effect always tracks it (even before the table exists)
  $effect(() => {
    const current = lobby;
    // (when a match is won, the cards lie there until the winner has said so)
    if (!winnerSays) table?.setModel(current);
  });
  $effect(() => {
    const urgency = play.urgency;
    table?.setUrgency(urgency);
  });

  /** where the things on the table are, for the tutorial (the table itself is a canvas) */
  let spots: ReturnType<TableHandle["spots"]> = $state.raw([]);
  $effect(() => {
    if (!session.scripted) return;
    let frame = requestAnimationFrame(function look() {
      frame = requestAnimationFrame(look);
      const now = table?.spots() ?? [];
      if (JSON.stringify(now) !== JSON.stringify(spots)) spots = now;
    });
    return () => {
      cancelAnimationFrame(frame);
      spots = [];
    };
  });

  // the hand menu closes when a round ends
  $effect(() =>
    session.onCue((cue) => {
      if (cue.kind === "round-end") hands = HANDS_CLOSED;
    }),
  );

  // ---- input
  const apply = (event: ClockEvent) => {
    play.apply(event);
  };

  function hit(type: HitType) {
    play.hit(type);
  }

  function report() {
    if (!canAct) return;
    slams++;
    play.report();
  }

  function pointer(event: PointerEvent) {
    if (!square || viaTarget) return;
    const rect = square.getBoundingClientRect();
    const overError = (() => {
      const b = errorButton?.getBoundingClientRect();
      if (!b) return false;
      // the whole corner is the button's, also under and beside it: reaching for one never raises the other
      const pad = 12;
      return event.clientX <= b.right + pad && event.clientY >= b.top - pad;
    })();
    hands = handsOnMove(
      hands,
      {
        x: (event.clientX - rect.left) / rect.width,
        y: (event.clientY - rect.top) / rect.height,
        bottom: room.size > 0 ? 1 + room.top / room.size : 1,
        overErrorButton: overError,
        closeAt: table?.ownPileTop() ?? undefined,
      },
      canAct,
    );
  }

  function click(event: PointerEvent) {
    // the stop card is a target even without the raised hand (just hit, or the round just began)
    if (hands.kind === "closed") {
      if (table?.isOverTarget(event.clientX, event.clientY)) hit("Single");
      return;
    }
    if ((event.target as HTMLElement | null)?.closest("button") && hands.kind !== "open") return;
    const { menu, hit: type } = handsOnClick(
      hands,
      table?.isOverOwnPile(event.clientX, event.clientY) ?? false,
    );
    hands = menu;
    viaTarget = false;
    if (type) {
      event.preventDefault();
      hit(type);
    }
  }

  function keydown(event: KeyboardEvent) {
    const did = play.key(event);
    if (did === "report") slams++;
  }

  $effect(() => {
    if (!canAct) hands = HANDS_CLOSED;
  });
</script>

<svelte:window onkeydown={keydown} />

{#snippet nextRoundControls()}
  {@const r = play.roundState(lobby)}
  <!-- (its line is always there, so the keys stay put) -->
  <span class="status">{r.text ?? ""}</span>
  {#if r.host}
    <button class="pbtn primary small" disabled={!r.start} onclick={() => session.send("StartRound")}>
      {t.game.startRound}
    </button>
  {/if}
  {#if r.pause}
    <button class="pbtn small" onclick={() => session.send({ SetAutoStartPaused: !r.paused })}>
      <OneOf text={r.paused ? t.game.play : t.game.pause} room={[t.game.play, t.game.pause]} />
    </button>
  {/if}
{/snippet}

<div
  class="room"
  bind:clientWidth={width}
  bind:clientHeight={height}
  style:--room-x="{room.left}px"
  style:--room-y="{room.top}px"
  style:--out-x="{room.out.x}px"
  style:--out-y="{room.out.y}px"
>
  <SpaceBackdrop vignette={false} />
  <div
    class="square"
    style:left="{room.left}px"
    style:top="{room.top}px"
    style:width="{room.size}px"
    style:height="{room.size}px"
    data-tutorial="table"
    class:late={play.urgency > 0}
    class:pulse={play.pulse % 2 === 1}
    class:pulse2={play.pulse > 0 && play.pulse % 2 === 0}
    bind:this={square}
    onpointermove={pointer}
    onpointerleave={() => (hands = viaTarget ? hands : HANDS_CLOSED)}
    onpointerdown={click}
    role="application"
    aria-label={t.game.table}
  >
    <div class="stage" bind:this={stage}></div>
    {#each spots as { name, x, y, w, h, turn, round } (name)}
      <span
        class="spot"
        data-tutorial={name}
        data-turn={turn}
        data-round={round}
        style:left="{x - w / 2}px"
        style:top="{y - h / 2}px"
        style:width="{w}px"
        style:height="{h}px"
        style:rotate="{turn}rad"
        aria-hidden="true"
      ></span>
    {/each}

    {#if seat}
      <ErrorButton bind:root={errorButton} disabled={!canAct} press={report} {slams} />
      <Clock
        clock={play.clock}
        shake={play.shake}
        turnOn={() => apply({ type: "toggle-on" })}
        submit={(lay: boolean) => apply({ type: "submit", lay })}
        behind={hands.kind === "open"}
        won={play.canWin ? () => play.declareWin() : undefined}
      />
      <HandMenu menu={hands} skin={mySkin} />
    {:else if match || watching}
      <!-- watching (by choice, or dealt in from the next match): no error button, no clock -->
      <div class="banner pix">{watching ? t.game.watching : t.game.spectating}</div>
    {:else}
      <!-- in the lobby the same controls are already there, just inert, so nothing pops up later -->
      <ErrorButton bind:root={errorButton} disabled={true} press={report} {slams} />
      <Clock clock={CLOCK_OFF} shake={0} disabled turnOn={() => {}} submit={() => {}} />
    {/if}

    {#if play.bannerUp}
      {#key play.roundBanner}
        <RoundSign ms={BANNER_MS} />
      {/key}
    {/if}

    {#if splash}
      {#key splash.key}
        <ErrorStamp by={name(splash.reporter)} ms={SPLASH_MS} />
      {/key}
    {/if}

    {#if play.showVerdict && match?.lastRoundEnd}
      <Verdict end={match.lastRoundEnd} {name}>
        {#if !round}{@render nextRoundControls()}{/if}
      </Verdict>
    {/if}

    {#if winnerSays}
      <!-- nothing yet: "I won!" over the cards as they lie -->
    {:else if !match}
      {@const m = play.matchState(lobby)}
      {#if m.won}<WinShower />{/if}
      <div class="overlay">
        <div class="box pix" class:won={m.won} class:fresh={play.winnerFirst}>
          {#if m.won}<WinCup />{/if}
          <h2 class:winner={m.won}>{m.title}</h2>
          <p class:count={m.counting}>{m.text}</p>
          <div class="row">
            <button
              class="pbtn primary"
              data-tutorial="start"
              disabled={!m.canStart}
              onclick={() => session.send("StartMatch")}
            >
              {t.game.startMatch}
            </button>
            {#if m.pause}
              <button class="pbtn" onclick={() => session.send({ SetAutoStartPaused: !m.paused })}>
                <OneOf text={m.paused ? t.game.play : t.game.pause} room={[t.game.play, t.game.pause]} />
              </button>
            {/if}
          </div>
          {#if !m.host}<span class="hint">{t.game.hostOnly}</span>{/if}
          <!-- invite people while waiting for the match -->
          <div class="invite-here">
            <span class="label">{t.sidebar.invite}</span>
            <Invite code={lobby.code} centred />
          </div>
        </div>
      </div>
    {:else if !round && !splash && !(play.showVerdict && match.lastRoundEnd)}
      <div class="between">{@render nextRoundControls()}</div>
    {/if}
  </div>
</div>

{#if play.reveals[0] && !play.winnerFirst}
  {#key play.reveals[0].id}
    <RuleReveal rule={play.reveals[0]} done={() => play.revealed()} />
  {/key}
{/if}

<style>
  .spot {
    position: absolute;
    pointer-events: none;
  }
  .invite-here {
    display: grid;
    gap: 6px;
    justify-items: center;
    margin-top: 6px;
    padding-top: 10px;
    border-top: 2px solid #07050c;
  }
  .room {
    position: absolute;
    inset: 0;
    overflow: hidden;
    background: #0a0714;
  }
  /* everything is measured by the square; what belongs to the room's edges reaches out of it */
  .square {
    position: absolute;
    container-type: size;
    user-select: none;
    touch-action: none;
  }
  /* the table's canvas: the whole room */
  .stage {
    position: absolute;
    inset: calc(-1 * var(--room-y)) calc(-1 * var(--room-x));
  }
  .stage :global(canvas) {
    display: block;
  }
  /* (round the whole room) */
  .square::after {
    content: "";
    position: absolute;
    inset: calc(-1 * var(--room-y)) calc(-1 * var(--room-x));
    pointer-events: none;
    z-index: 30;
  }
  /* animations off: a red frame for as long as the time is running out, instead of beats */
  :global(:root.still) .square.late::after {
    box-shadow: inset 0 0 0 2.5cqmin rgb(226 70 59 / 35%);
  }
  .square.pulse::after {
    animation: pulse 550ms ease-out;
  }
  .square.pulse2::after {
    animation: pulse2 550ms ease-out;
  }
  @keyframes pulse {
    from {
      box-shadow: inset 0 0 0 5cqmin rgb(226 70 59 / 45%);
    }
  }
  @keyframes pulse2 {
    from {
      box-shadow: inset 0 0 0 5cqmin rgb(226 70 59 / 45%);
    }
  }
  .banner {
    position: absolute;
    left: 50%;
    bottom: calc(3cqmin - var(--out-y));
    transform: translateX(-50%);
    z-index: 8;
    padding: 1cqmin 2cqmin;
    font-size: 2cqmin;
    color: var(--muted);
    white-space: nowrap;
  }
  /* between matches: a compact plate in the middle of the table, which stays fully visible */
  .overlay {
    position: absolute;
    left: 50%;
    top: 50%;
    z-index: 22;
    transform: translate(-50%, -50%);
    text-align: center;
    pointer-events: none;
  }
  .box {
    /* one size, whatever it says: two lines of text are always kept free */
    box-sizing: border-box;
    width: 54cqmin;
    display: grid;
    gap: 1.2cqmin;
    justify-items: center;
    padding: 2.4cqmin 3.4cqmin;
    pointer-events: auto;
  }
  h2 {
    margin: 0;
    font: 700 3.4cqmin var(--font-pix);
  }
  /* the winner's plate: gold-edged, with the cup standing on it */
  .won {
    clip-path: none;
    margin-top: 6cqmin;
    padding-top: 6cqmin;
    box-shadow:
      inset 3px 3px 0 #e6c56e,
      inset -3px -3px 0 #7a5a24,
      inset 6px 6px 0 #2a2240,
      0 0 5cqmin rgb(230 197 110 / 32%),
      0 1cqmin 0 #07050c;
  }
  /* put down on the table */
  .fresh {
    animation: put 220ms steps(5);
  }
  @keyframes put {
    from {
      opacity: 0;
      transform: translateY(-7cqmin);
    }
  }
  .winner {
    padding-bottom: 0.7cqmin;
    font-size: 3.8cqmin;
    color: #ffe9a3;
    text-shadow:
      0 0.35cqmin 0 #c08a2e,
      0 0.7cqmin 0 #573a12;
  }
  .box p {
    display: grid;
    place-content: center;
    width: 100%;
    /* two lines, whichever font they are in */
    min-height: 7cqmin;
    margin: 0;
    text-wrap: balance;
    color: #ddd4f0;
    font-size: 2.6cqmin;
  }
  .box .count {
    color: var(--fg);
    font: 2.4cqmin var(--font-pix);
  }
  .row,
  .between {
    white-space: nowrap;
  }
  .row {
    display: flex;
    gap: 1cqmin;
  }
  .box .pbtn,
  .between .pbtn {
    font-size: max(11px, 1.8cqmin);
  }
  .hint {
    font-size: 2.2cqmin;
    color: #cfc6e4;
  }
  .between {
    position: absolute;
    left: 50%;
    top: 57%;
    transform: translateX(-50%);
    z-index: 21;
    width: 80cqmin;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 1cqmin;
    align-items: center;
  }
  .between .status {
    flex: 0 0 100%;
    min-height: 1.5em;
    text-align: center;
  }
  /* in the verdict: after the keys */
  :global(.footer) .status {
    order: 1;
  }
  .status {
    font: 700 2cqmin var(--font-pix);
    color: var(--fg);
    text-shadow: 0.3cqmin 0.3cqmin 0 #000;
    white-space: nowrap;
  }
</style>
