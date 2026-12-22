<script lang="ts">
  import { session } from "$app/session.svelte";
  import { mountTable, type TableHandle } from "$app/table.svelte";
  import { isSpectating, mySeat, playerName, type LobbyModel } from "$model/model";
  import { CLOCK_OFF, type ClockEvent } from "$input/clock";
  import { HANDS_CLOSED, handsOnClick, handsOnMove, type HandMenu as HandMenuState } from "$input/hands";
  import type { HitType } from "$protocol/generated/HitType";
  import { t } from "$i18n/en";
  import Clock from "$ui/Clock.svelte";
  import ErrorButton from "$ui/ErrorButton.svelte";
  import HandMenu from "$ui/HandMenu.svelte";
  import RuleReveal from "$ui/RuleReveal.svelte";
  import SpaceBackdrop from "$ui/SpaceBackdrop.svelte";
  import Invite from "$ui/Invite.svelte";
  import Verdict from "$ui/Verdict.svelte";
  import { BANNER_MS, SPLASH_MS, play } from "$ui/play.svelte";

  let { lobby }: { lobby: LobbyModel } = $props();

  let square: HTMLElement | undefined = $state();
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
  const watching = $derived(isSpectating(lobby));
  const round = $derived(match?.round ?? null);
  const seat = $derived(mySeat(lobby));
  const canAct = $derived(play.canAct);
  const name = (id: number) => playerName(lobby, id);
  const splash = $derived(play.splash);

  // ---- table
  $effect(() => {
    const host = stage;
    if (!host) return;
    let disposed = false;
    void mountTable(host, {
      ownPile: () => {
        apply({ type: "pile" });
      },
      targetHover: (over) => {
        if (over && canAct && hands.kind === "closed") {
          viaTarget = true;
          hands = { kind: "open", hit: "Single" };
        } else if (!over && viaTarget) {
          viaTarget = false;
          hands = HANDS_CLOSED;
        }
      },
    }).then((handle) => {
      if (disposed) handle.destroy();
      else {
        table = handle;
        handle.setModel(lobby);
      }
    });
    return () => {
      disposed = true;
      table?.destroy();
      table = null;
    };
  });

  // read `lobby` unconditionally so the effect always tracks it (even before the table exists)
  $effect(() => {
    const current = lobby;
    table?.setModel(current);
  });
  $effect(() => {
    const urgency = play.urgency;
    table?.setUrgency(urgency);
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
      const pad = 8;
      return (
        event.clientX >= b.left - pad &&
        event.clientX <= b.right + pad &&
        event.clientY >= b.top - pad &&
        event.clientY <= b.bottom + pad
      );
    })();
    hands = handsOnMove(
      hands,
      {
        x: (event.clientX - rect.left) / rect.width,
        y: (event.clientY - rect.top) / rect.height,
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
  {#if r.text}<span class="status">{r.text}</span>{/if}
  {#if r.start}
    <button class="pbtn primary small" onclick={() => session.send("StartRound")}>
      {t.game.startRound}
    </button>
  {/if}
  {#if r.pause}
    <button class="pbtn small" onclick={() => session.send({ SetAutoStartPaused: !r.paused })}>
      {r.paused ? t.game.play : t.game.pause}
    </button>
  {/if}
{/snippet}

<div
  class="square"
  class:pulse={play.pulse % 2 === 1}
  class:pulse2={play.pulse > 0 && play.pulse % 2 === 0}
  bind:this={square}
  onpointermove={pointer}
  onpointerleave={() => (hands = viaTarget ? hands : HANDS_CLOSED)}
  onpointerdown={click}
  role="application"
  aria-label={t.game.table}
>
  <SpaceBackdrop vignette={false} />
  <div class="stage" bind:this={stage}></div>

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
    <HandMenu menu={hands} skin={lobby.players.find((p) => p.id === lobby.you)?.skin} />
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
      <div class="round-banner timed" style:--hold="{BANNER_MS}ms" aria-hidden="true">{t.game.newRound}</div>
    {/key}
  {/if}

  {#if splash}
    {#key splash.key}
      <div class="splash timed" style:--hold="{SPLASH_MS}ms">
        <div><b>{t.game.errorSplash}</b><small>{t.game.reportedBy(name(splash.reporter))}</small></div>
      </div>
    {/key}
  {/if}

  {#if play.showVerdict && match?.lastRoundEnd}
    <Verdict end={match.lastRoundEnd} {name}>
      {#if !round}{@render nextRoundControls()}{/if}
    </Verdict>
  {/if}

  {#if !match}
    {@const m = play.matchState(lobby)}
    <div class="overlay">
      <div class="box pix">
        <h2 class:winner={m.won}>{m.title}</h2>
        <p class:count={m.counting}>{m.text}</p>
        <div class="row">
          <button class="pbtn primary" disabled={!m.canStart} onclick={() => session.send("StartMatch")}>
            {t.game.startMatch}
          </button>
          {#if m.pause}
            <button class="pbtn" onclick={() => session.send({ SetAutoStartPaused: !m.paused })}>
              {m.paused ? t.game.play : t.game.pause}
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

{#if play.reveals[0]}
  {#key play.reveals[0].id}
    <RuleReveal rule={play.reveals[0]} done={() => play.revealed()} />
  {/key}
{/if}

<style>
  .invite-here {
    display: grid;
    gap: 6px;
    justify-items: center;
    margin-top: 6px;
    padding-top: 10px;
    border-top: 2px solid #07050c;
  }
  .square {
    position: relative;
    /* the size the game gives it (ui/Game.svelte): its column may be wider, the table centred */
    width: var(--square, 100%);
    aspect-ratio: 1;
    container-type: size;
    overflow: hidden;
    user-select: none;
    background: #0a0714;
    touch-action: none;
  }
  .stage {
    position: absolute;
    inset: 0;
  }
  .stage :global(canvas) {
    display: block;
  }
  .square::after {
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 30;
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
    bottom: 3cqmin;
    transform: translateX(-50%);
    z-index: 8;
    padding: 1cqmin 2cqmin;
    font-size: 2cqmin;
    color: var(--muted);
    white-space: nowrap;
  }
  .round-banner {
    position: absolute;
    left: 50%;
    top: 38%;
    z-index: 20;
    transform: translateX(-50%);
    font: 700 4cqmin var(--font-pix);
    color: var(--star);
    text-shadow:
      0.4cqmin 0.4cqmin 0 var(--star-deep),
      0 0 3cqmin rgb(230 195 92 / 40%);
    white-space: nowrap;
    pointer-events: none;
    animation: banner var(--hold) steps(10) forwards;
  }
  @keyframes banner {
    0% {
      opacity: 0;
      transform: translate(-50%, 2cqmin) scale(0.8);
    }
    20% {
      opacity: 1;
      transform: translate(-50%, 0) scale(1);
    }
    75% {
      opacity: 1;
    }
    100% {
      opacity: 0;
      transform: translate(-50%, -1.5cqmin);
    }
  }
  .splash {
    position: absolute;
    inset: 0;
    z-index: 26;
    display: grid;
    place-items: center;
    pointer-events: none;
    background: rgb(120 10 10 / 28%);
    animation: fadeout var(--hold) steps(8) forwards;
  }
  @keyframes fadeout {
    80% {
      opacity: 1;
    }
    to {
      opacity: 0;
    }
  }
  .splash b {
    display: block;
    font: 700 15cqmin/1 var(--font-pix);
    color: var(--danger);
    text-shadow:
      0.8cqmin 0.8cqmin 0 #3a0505,
      -0.4cqmin -0.4cqmin 0 #ff9a8f;
    animation: slam 450ms steps(6);
  }
  .splash small {
    display: block;
    margin-top: 2cqmin;
    text-align: center;
    font: 2.4cqmin var(--font-pix);
    color: #ffd6d2;
  }
  @keyframes slam {
    0% {
      transform: scale(2.6) rotate(-6deg);
      opacity: 0;
    }
    40% {
      transform: scale(0.9) rotate(2deg);
      opacity: 1;
    }
    60% {
      transform: translateX(-1.5cqmin);
    }
    80% {
      transform: translateX(1.5cqmin);
    }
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
  .winner {
    color: var(--star);
    text-shadow: 0.4cqmin 0.4cqmin 0 var(--star-deep);
  }
  .box p {
    margin: 0;
    text-wrap: balance;
    color: var(--muted);
    font-size: 2.2cqmin;
  }
  .box .count {
    color: var(--fg);
    font: 2.2cqmin var(--font-pix);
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
    font-size: 1.8cqmin;
    color: var(--muted);
  }
  .between {
    position: absolute;
    left: 50%;
    top: 57%;
    transform: translateX(-50%);
    z-index: 21;
    display: flex;
    gap: 1cqmin;
    align-items: center;
  }
  :global(.status) {
    font: 700 2cqmin var(--font-pix);
    color: var(--fg);
    text-shadow: 0.3cqmin 0.3cqmin 0 #000;
    white-space: nowrap;
  }
</style>
