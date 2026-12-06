<script lang="ts">
  import { untrack } from "svelte";
  import { session } from "$app/session.svelte";
  import { mountTable, type TableHandle } from "$app/table.svelte";
  import { isHost, mySeat, playerName, type LobbyModel } from "$model/model";
  import { CLOCK_OFF, clockStep, type ClockEvent, type ClockState } from "$input/clock";
  import { HANDS_CLOSED, handsOnClick, handsOnMove, type HandMenu as HandMenuState } from "$input/hands";
  import { commandForKey } from "$input/keymap";
  import type { HitType } from "$protocol/generated/HitType";
  import type { RuleInfo } from "$protocol/generated/RuleInfo";
  import { tag } from "$protocol/tagged";
  import { t } from "$i18n/en";
  import Clock from "$ui/Clock.svelte";
  import ErrorButton from "$ui/ErrorButton.svelte";
  import HandMenu from "$ui/HandMenu.svelte";
  import { arriving } from "$ui/arrivals.svelte";
  import RuleReveal from "$ui/RuleReveal.svelte";
  import SpaceBackdrop from "$ui/SpaceBackdrop.svelte";
  import Invite from "$ui/Invite.svelte";
  import Verdict from "$ui/Verdict.svelte";

  let { lobby }: { lobby: LobbyModel } = $props();

  let square: HTMLElement | undefined = $state();
  let stage: HTMLElement | undefined = $state();
  let errorButton: HTMLElement | undefined = $state();
  let slams = $state(0);
  // plain on purpose: only remembers which server error was already handled
  let errorSeen = untrack(() => session.model.lastError?.seq ?? 0);
  // a lay the server refused for being too fast shakes the clock like a refused input
  $effect(() => {
    const last = session.model.lastError;
    if (!last || last.seq === errorSeen) return;
    errorSeen = last.seq;
    if (tag(last.error).type === "LayingTooFast") shake++;
  });
  let table: TableHandle | null = $state.raw(null);

  let clock: ClockState = $state(CLOCK_OFF);
  let shake = $state(0);
  let hands: HandMenuState = $state(HANDS_CLOSED);
  let viaTarget = $state(false);
  let splash: { reporter: number; key: number } | null = $state(null);
  let roundBanner = $state(0);
  let showVerdict = $state(false);
  let reveals: RuleInfo[] = $state([]);
  let now = $state(Date.now());
  let pulse = $state(0);

  const game = $derived(lobby.game);
  const match = $derived(game?.match ?? null);
  const round = $derived(match?.round ?? null);
  const seat = $derived(mySeat(lobby));
  const host = $derived(isHost(lobby));
  const canAct = $derived(round !== null && seat !== null);
  const name = (id: number) => playerName(lobby, id);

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

  // ---- cues that drive the overlays
  $effect(() =>
    session.onCue((cue) => {
      switch (cue.kind) {
        case "report":
          splash = { reporter: cue.player, key: Date.now() };
          showVerdict = false;
          setTimeout(() => {
            splash = null;
          }, 1100);
          break;
        case "round-end": {
          const reported =
            typeof cue.end === "object" && ("ErrorReported" in cue.end || "FaultyErrorReport" in cue.end);
          clock = CLOCK_OFF;
          hands = HANDS_CLOSED;
          setTimeout(
            () => {
              showVerdict = true;
            },
            reported ? 1000 : 0,
          );
          break;
        }
        case "round-start":
          showVerdict = false;
          splash = null;
          roundBanner = Date.now();
          session.sfx("chime");
          break;
        case "match-start":
        case "snapshot":
          showVerdict = false;
          splash = null;
          break;
        case "rule-added":
          reveals = [...reveals, cue.rule];
          arriving.add(cue.rule.id);
          break;
        case "reveal":
        case "say":
        case "hit":
        case "declare-win":
        case "pickup":
        case "to-pool":
        case "match-end":
        case "player-left":
          break;
      }
    }),
  );

  // the verdict hides itself after a while (unless the next round is held)
  $effect(() => {
    if (!showVerdict) return;
    const timer = setTimeout(() => (showVerdict = false), 6000);
    return () => {
      clearTimeout(timer);
    };
  });

  // ---- frame loop: countdowns and the tick-tack (presentation only, never decides anything)
  let lastTick = -1;
  $effect(() => {
    let frame = 0;
    const loop = () => {
      now = session.serverNow();
      const timeout = game?.settings.action_timeout_rate ?? 0;
      const since = session.activityAt;
      let urgency = 0;
      if (round && since !== null && timeout > 0) {
        const remaining = timeout - (now - since);
        if (remaining > 0 && remaining <= 4000) {
          urgency = 1 - remaining / 4000;
          const second = Math.ceil(remaining / 1000);
          if (second !== lastTick) {
            lastTick = second;
            session.sfx(second % 2 === 0 ? "tick" : "tack");
            pulse++;
          }
        } else {
          lastTick = -1;
        }
      }
      table?.setUrgency(urgency);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
    };
  });

  const secondsUntil = (iso: string | null) =>
    iso === null ? null : Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000));
  const nextRound = $derived(secondsUntil(match?.nextRoundAt ?? null));
  const nextMatch = $derived(secondsUntil(game?.nextMatchAt ?? null));

  // ---- input
  function apply(event: ClockEvent) {
    if (!canAct && event.type !== "off") return;
    const step = clockStep(clock, event);
    if (step.rejected) {
      shake++;
      session.sfx("deny");
    } else if (
      event.type === "digit" ||
      event.type === "phrase" ||
      event.type === "toggle-on" ||
      event.type === "backspace"
    ) {
      if (step.state !== clock) session.sfx("beep");
    }
    clock = step.state;
    if (step.action) session.act(step.action);
  }

  function hit(type: HitType) {
    if (!canAct) return;
    session.act({ Hit: type });
  }

  function report() {
    if (!canAct) return;
    slams++;
    session.act("ReportError");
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
    if (hands.kind === "closed") return;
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
    const target = event.target as HTMLElement | null;
    if (
      target?.closest("input, select, textarea") ||
      reveals.length > 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return;
    // the clock takes digits, N and its editing keys at any time; it switches on by itself
    let handled = true;
    if (/^[0-9]$/.test(event.key)) apply({ type: "digit", digit: event.key });
    else if (event.key.toLowerCase() === "n") apply({ type: "phrase" });
    else if (event.key === "Enter") apply({ type: "submit", lay: !event.shiftKey });
    else if (clock.on && event.key === "Backspace") apply({ type: "backspace" });
    else if (clock.on && event.key === "Escape") apply({ type: "off" });
    else handled = false;
    if (handled) {
      event.preventDefault();
      return;
    }
    // other keys are game keys (hit, report, win), also mid-typing
    const command = commandForKey(event.key);
    if (!command || !canAct) return;
    event.preventDefault();
    // acting instead of saying abandons the half-typed time
    if (clock.on) apply({ type: "off" });
    switch (command.type) {
      case "hit":
        hit(command.hit);
        break;
      case "report":
        report();
        break;
      case "declare-win":
        if (seat?.hidden === 0) session.act("DeclareWin");
        break;
    }
  }

  $effect(() => {
    if (!canAct) {
      clock = CLOCK_OFF;
      hands = HANDS_CLOSED;
    }
  });
</script>

<svelte:window onkeydown={keydown} />

{#snippet nextRoundControls()}
  {#if game?.autoStartPaused}
    <span class="status">{t.game.paused}</span>
  {:else if nextRound !== null}
    <span class="status">{t.game.nextRoundIn(nextRound)}</span>
  {:else if !host}
    <span class="status">{t.game.waitingForHost}</span>
  {/if}
  {#if host}
    {#if game?.settings.auto_start_round === null || game?.autoStartPaused || nextRound === null}
      <button class="pbtn primary small" onclick={() => session.send("StartRound")}>
        {t.game.startRound}
      </button>
    {/if}
    {#if game?.settings.auto_start_round !== null}
      <button class="pbtn small" onclick={() => session.send({ SetAutoStartPaused: !game?.autoStartPaused })}>
        {game?.autoStartPaused ? t.game.play : t.game.pause}
      </button>
    {/if}
  {/if}
{/snippet}

<div
  class="square"
  class:pulse={pulse % 2 === 1}
  class:pulse2={pulse > 0 && pulse % 2 === 0}
  bind:this={square}
  onpointermove={pointer}
  onpointerleave={() => (hands = viaTarget ? hands : HANDS_CLOSED)}
  onpointerdown={click}
  role="application"
  aria-label="Game table"
>
  <SpaceBackdrop vignette={false} />
  <div class="stage" bind:this={stage}></div>

  {#if seat}
    <ErrorButton bind:root={errorButton} disabled={!canAct} press={report} {slams} />
    {#if seat.hidden === 0 && round}
      <button class="won" onclick={() => session.act("DeclareWin")}>{t.game.iWon}</button>
    {/if}
    <Clock
      {clock}
      {shake}
      turnOn={() => apply({ type: "toggle-on" })}
      submit={(lay: boolean) => apply({ type: "submit", lay })}
    />
    <HandMenu menu={hands} skin={lobby.players.find((p) => p.id === lobby.you)?.skin} />
  {:else if match}
    <div class="banner pix">{t.game.spectating}</div>
  {:else}
    <!-- in the lobby the same controls are already there, just inert, so nothing pops up later -->
    <ErrorButton bind:root={errorButton} disabled={true} press={report} {slams} />
    <Clock clock={CLOCK_OFF} shake={0} disabled turnOn={() => {}} submit={() => {}} />
  {/if}

  {#if roundBanner}
    {#key roundBanner}
      <div class="round-banner timed" style:--hold="1100ms" aria-hidden="true">{t.game.newRound}</div>
    {/key}
  {/if}

  {#if splash}
    {#key splash.key}
      <div class="splash timed" style:--hold="1100ms">
        <div><b>{t.game.errorSplash}</b><small>{t.game.reportedBy(name(splash.reporter))}</small></div>
      </div>
    {/key}
  {/if}

  {#if showVerdict && match?.lastRoundEnd}
    <Verdict end={match.lastRoundEnd} {name}>
      {#if !round}{@render nextRoundControls()}{/if}
    </Verdict>
  {/if}

  {#if !match}
    <div class="overlay">
      <div class="box pix">
        {#if game?.lastMatchEnd && typeof game.lastMatchEnd === "object"}
          <h2 class="winner">{t.verdict.wins(name(game.lastMatchEnd.PlayerWonMatch))}</h2>
        {:else if game?.lastMatchEnd === "MatchCancelled"}
          <h2>{t.verdict.matchCancelled}</h2>
        {:else}
          <h2>{t.game.waitingTitle}</h2>
        {/if}
        {#if lobby.players.length < 3}
          <p>{t.game.tooFew(lobby.players.length)}</p>
        {:else if game?.autoStartPaused}
          <p>{t.game.paused}</p>
        {:else if nextMatch !== null}
          <p class="count">{t.game.nextMatchIn(nextMatch)}</p>
        {:else}
          <p>{t.game.waitingText}</p>
        {/if}
        <div class="row">
          <button
            class="pbtn primary"
            disabled={!host || lobby.players.length < 3}
            onclick={() => session.send("StartMatch")}
          >
            {t.game.startMatch}
          </button>
          {#if host && game?.settings.auto_start_match !== null}
            <button class="pbtn" onclick={() => session.send({ SetAutoStartPaused: !game?.autoStartPaused })}>
              {game?.autoStartPaused ? t.game.play : t.game.pause}
            </button>
          {/if}
        </div>
        {#if !host}<span class="hint">{t.game.hostOnly}</span>{/if}
        <!-- invite people while waiting for the match -->
        <div class="invite-here">
          <span class="label">{t.sidebar.invite}</span>
          <Invite code={lobby.code} centred />
        </div>
      </div>
    </div>
  {:else if !round && !splash && !(showVerdict && match.lastRoundEnd)}
    <div class="between">{@render nextRoundControls()}</div>
  {/if}
</div>

{#if reveals[0]}
  {#key reveals[0].id}
    <RuleReveal rule={reveals[0]} done={() => (reveals = reveals.slice(1))} />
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
    width: 100%;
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
  .won {
    position: absolute;
    right: 3cqmin;
    bottom: 16cqmin;
    z-index: 8;
    padding: 1.2cqmin 2.6cqmin;
    border: 0.5cqmin solid #6e5414;
    background: var(--star);
    color: #2a1d05;
    font: 700 2.4cqmin var(--font-pix);
    box-shadow: inset 0 -0.6cqmin 0 #b48b2a;
    animation: shine 1.4s steps(4) infinite;
  }
  @keyframes shine {
    50% {
      filter: brightness(1.25);
      box-shadow:
        inset 0 -0.6cqmin 0 #b48b2a,
        0 0 3cqmin rgb(230 195 92 / 70%);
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
    animation: banner 1100ms steps(10) forwards;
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
    animation: fadeout 1100ms steps(8) forwards;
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
