<script lang="ts">
  import { untrack } from "svelte";
  import { session } from "$app/session.svelte";
  import { isHost, mySeat, playerName, type LobbyModel } from "$model/model";
  import { CLOCK_OFF, clockStep, type ClockEvent, type ClockState } from "$input/clock";
  import { commandForKey } from "$input/keymap";
  import type { HitType } from "$protocol/generated/HitType";
  import type { RuleInfo } from "$protocol/generated/RuleInfo";
  import { formatCount } from "$protocol/counts";
  import { tag } from "$protocol/tagged";
  import { t } from "$i18n/en";
  import ErrorTrace from "$ui/ErrorTrace.svelte";
  import { arriving } from "$ui/arrivals.svelte";
  import { verdictView } from "$ui/verdictView";
  import Icon from "$ui/minimal/Icon.svelte";
  import MinControls from "$ui/minimal/MinControls.svelte";
  import MinInvite from "$ui/minimal/MinInvite.svelte";
  import MinPanels from "$ui/minimal/MinPanels.svelte";
  import type { MinTab } from "$ui/minimal/plain";
  import MinRuleReveal from "$ui/minimal/MinRuleReveal.svelte";
  import MinRules from "$ui/minimal/MinRules.svelte";
  import MinTable from "$ui/minimal/MinTable.svelte";

  /**
   * The table in the minimal look (D89), laid out by the screen's shape rather than the device:
   * - tall (phones held upright): the rules bar and a menu button on top, the table, and the
   *   controls under your thumbs; the menu opens as a full sheet;
   * - wide (desktops, phones on their side): rules on the left, the menu's tabs on the right (when
   *   there is room, else behind the menu button), the table in the middle with the error button
   *   under its left and the keypad under its right, where the classic look has them.
   * Input works as in the classic look (same clock state machine, same keys); everything shown is
   * the model or the director's cues. Nothing here decides turns, moves or verdicts.
   */
  let { lobby }: { lobby: LobbyModel } = $props();

  let width = $state(innerWidth);
  let height = $state(innerHeight);
  const wide = $derived(width > height);
  // the menu's tabs get their own column only with room to spare
  const roomy = $derived(wide && width >= 1100);
  // short landscape phones put the keypad beside the table, not under it
  const short = $derived(wide && height < 560);
  const keyScale = $derived(Math.max(0.62, Math.min(1, (height - 140) / 640)));

  let menu = $state(false);
  let tab: MinTab = $state(untrack(() => (lobby.game?.match ? "match" : "lobby")));

  let clock: ClockState = $state(CLOCK_OFF);
  let shake = $state(0);
  let splash: { reporter: number; key: number } | null = $state(null);
  let roundBanner = $state(0);
  let showVerdict = $state(false);
  let reveals: RuleInfo[] = $state([]);
  let now = $state(Date.now());
  let urgency = $state(0);
  let pulse = $state(0);
  let lastCall = $state<{ name: string; said: string } | null>(null);

  const game = $derived(lobby.game);
  const match = $derived(game?.match ?? null);
  const round = $derived(match?.round ?? null);
  const seat = $derived(mySeat(lobby));
  const host = $derived(isHost(lobby));
  const canAct = $derived(round !== null && seat !== null);
  const name = (id: number) => playerName(lobby, id);

  // a lay the server refused for being too fast shakes the display, as a refused input does
  let errorSeen = untrack(() => session.model.lastError?.seq ?? 0);
  $effect(() => {
    const last = session.model.lastError;
    if (!last || last.seq === errorSeen) return;
    errorSeen = last.seq;
    if (tag(last.error).type === "LayingTooFast") shake++;
  });

  // ---- cues that drive the overlays
  $effect(() =>
    session.onCue((cue) => {
      switch (cue.kind) {
        case "report":
          splash = { reporter: cue.player, key: Date.now() };
          showVerdict = false;
          setTimeout(() => (splash = null), 1100);
          break;
        case "round-end": {
          const reported =
            typeof cue.end === "object" && ("ErrorReported" in cue.end || "FaultyErrorReport" in cue.end);
          clock = CLOCK_OFF;
          setTimeout(() => (showVerdict = true), reported ? 1000 : 0);
          break;
        }
        case "round-start":
          showVerdict = false;
          splash = null;
          lastCall = null;
          roundBanner = Date.now();
          session.sfx("chime");
          break;
        case "match-start":
        case "snapshot":
          showVerdict = false;
          splash = null;
          lastCall = null;
          break;
        case "rule-added":
          reveals = [...reveals, cue.rule];
          arriving.add(cue.rule.id);
          break;
        case "reveal":
          if (cue.said) lastCall = { name: name(cue.player), said: formatCount(cue.said) };
          break;
        case "say":
          lastCall = { name: name(cue.player), said: formatCount(cue.said) };
          break;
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

  // the verdict hides itself after a while
  $effect(() => {
    if (!showVerdict) return;
    const timer = setTimeout(() => (showVerdict = false), 8000);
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
      let next = 0;
      if (round && since !== null && timeout > 0) {
        const remaining = timeout - (now - since);
        if (remaining > 0 && remaining <= 4000) {
          next = 1 - remaining / 4000;
          const second = Math.ceil(remaining / 1000);
          if (second !== lastTick) {
            lastTick = second;
            session.sfx(second % 2 === 0 ? "tick" : "tack");
            pulse++;
          }
        } else lastTick = -1;
      }
      if (Math.abs(next - urgency) > 0.01 || (next === 0 && urgency !== 0)) urgency = next;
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
  const verdict = $derived(match?.lastRoundEnd ? verdictView(match.lastRoundEnd, name) : null);

  // ---- input (the same clock state machine as the classic look)
  function apply(event: ClockEvent) {
    if (!canAct && event.type !== "off") return;
    const step = clockStep(clock, event);
    if (step.rejected) {
      shake++;
      session.sfx("deny");
    } else if (event.type === "digit" || event.type === "phrase" || event.type === "backspace") {
      if (step.state !== clock) session.sfx("beep");
    }
    clock = step.state;
    if (step.action) session.act(step.action);
  }
  /** LAY: only the card, whatever is typed (typing is for saying) */
  function layOnly() {
    if (!canAct) return;
    clock = CLOCK_OFF;
    session.act({ Move: "LayCard" });
  }
  function hit(type: HitType) {
    if (!canAct) return;
    if (clock.on) apply({ type: "off" });
    session.act({ Hit: type });
  }
  function report() {
    if (!canAct) return;
    if (clock.on) apply({ type: "off" });
    session.act("ReportError");
  }
  const won = $derived(seat?.hidden === 0 && round ? () => session.act("DeclareWin") : undefined);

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
    let handled = true;
    if (/^[0-9]$/.test(event.key)) apply({ type: "digit", digit: event.key });
    else if (event.key.toLowerCase() === "n") apply({ type: "phrase" });
    else if (event.key === "Enter") apply({ type: "submit", lay: !event.shiftKey });
    else if (clock.on && event.key === "Backspace") apply({ type: "backspace" });
    else if (clock.on && event.key === "Escape") apply({ type: "off" });
    else if (event.key === "Escape" && menu) menu = false;
    else handled = false;
    if (handled) {
      event.preventDefault();
      return;
    }
    const command = commandForKey(event.key);
    if (!command || !canAct) return;
    event.preventDefault();
    switch (command.type) {
      case "hit":
        hit(command.hit);
        break;
      case "report":
        report();
        break;
      case "declare-win":
        won?.();
        break;
    }
  }

  $effect(() => {
    if (!canAct) clock = CLOCK_OFF;
  });

  const status = $derived(
    !seat
      ? match
        ? t.game.spectating
        : t.min.idle
      : lastCall
        ? `${t.min.lastCall(lastCall.name)} ${lastCall.said}`
        : "",
  );
</script>

<svelte:window onkeydown={keydown} bind:innerWidth={width} bind:innerHeight={height} />

{#snippet roundControls()}
  {#if game?.autoStartPaused}
    <span class="state">{t.game.paused}</span>
  {:else if nextRound !== null}
    <span class="state">{t.game.nextRoundIn(nextRound)}</span>
  {:else if !host}
    <span class="state">{t.game.waitingForHost}</span>
  {/if}
  {#if host}
    {#if game?.settings.auto_start_round === null || game?.autoStartPaused || nextRound === null}
      <button class="m-btn primary" onclick={() => session.send("StartRound")}>{t.game.startRound}</button>
    {/if}
    {#if game?.settings.auto_start_round !== null}
      <button
        class="m-btn"
        aria-label={game?.autoStartPaused ? t.game.play : t.game.pause}
        onclick={() => session.send({ SetAutoStartPaused: !game?.autoStartPaused })}
      >
        <Icon name={game?.autoStartPaused ? "play" : "pause"} size={18} />
      </button>
    {/if}
  {/if}
{/snippet}

{#snippet controls(layout: "phone" | "panel")}
  <MinControls
    {layout}
    {clock}
    {shake}
    disabled={!canAct}
    {status}
    digit={(d: string) => apply({ type: "digit", digit: d })}
    backspace={() => apply({ type: "backspace" })}
    phrase={() => apply(clock.on && clock.phrase ? { type: "off" } : { type: "phrase" })}
    say={() => apply({ type: "submit", lay: false })}
    lay={layOnly}
    sayLay={() => apply({ type: "submit", lay: true })}
    {hit}
    {report}
    {won}
    keyHints={!short}
  />
{/snippet}

{#snippet table()}
  <div class="table-area">
    <MinTable {lobby} {urgency} {pulse} ownPile={() => apply({ type: "pile" })} />

    {#if !match}
      <div class="center-box">
        {#if game?.lastMatchEnd && typeof game.lastMatchEnd === "object"}
          <h2 class="winner">{t.verdict.wins(name(game.lastMatchEnd.PlayerWonMatch))}</h2>
        {:else if game?.lastMatchEnd === "MatchCancelled"}
          <h2>{t.verdict.matchCancelled}</h2>
        {:else}
          <span class="m-label">{t.min.nextMatch}</span>
        {/if}
        <span class="sub">
          {#if lobby.players.length < 3}{t.min.needs(lobby.players.length)}{:else if game?.autoStartPaused}{t
              .game.paused}{:else if nextMatch !== null}{t.game.nextMatchIn(nextMatch)}{:else}{t.game
              .waitingText}{/if}
        </span>
        <div class="row">
          <button
            class="m-btn primary grow"
            disabled={!host || lobby.players.length < 3}
            title={host ? undefined : t.game.hostOnly}
            onclick={() => session.send("StartMatch")}
          >
            {t.game.startMatch}
          </button>
          {#if host && game?.settings.auto_start_match !== null}
            <button
              class="m-btn"
              aria-label={game?.autoStartPaused ? t.game.play : t.game.pause}
              onclick={() => session.send({ SetAutoStartPaused: !game?.autoStartPaused })}
            >
              <Icon name={game?.autoStartPaused ? "play" : "pause"} size={18} />
            </button>
          {/if}
        </div>
        <MinInvite code={lobby.code} compact />
      </div>
    {:else if !round && !splash && !showVerdict}
      <div class="between">{@render roundControls()}</div>
    {/if}

    {#if roundBanner}
      {#key roundBanner}
        <div class="banner" aria-hidden="true">{t.game.newRound}</div>
      {/key}
    {/if}
  </div>
{/snippet}

<div class="game" class:wide class:roomy class:short style:--k={keyScale}>
  {#if wide}
    <aside class="rules-col"><MinRules rules={game?.rules ?? []} {host} mode="column" /></aside>
    <main class="stage">
      {#if !roomy}
        <button class="menu-btn floating" aria-label={t.min.menu} onclick={() => (menu = true)}>
          <Icon name="menu" size={22} />
        </button>
      {/if}
      {@render table()}
      <div class="under">
        <button class="error-btn" disabled={!canAct} aria-label={t.game.error} onclick={report}>
          <Icon name="alert" size={34} stroke={2.4} />
          <span>{t.game.error}</span>
          <kbd>E</kbd>
        </button>
        <div class="pad">{@render controls("panel")}</div>
      </div>
    </main>
    {#if roomy}
      <aside class="side"><MinPanels {lobby} bind:tab /></aside>
    {/if}
  {:else}
    <header class="top">
      <MinRules rules={game?.rules ?? []} {host} mode="bar" />
      <button class="menu-btn" aria-label={t.min.menu} onclick={() => (menu = true)}>
        <Icon name="menu" size={22} />
      </button>
    </header>
    {@render table()}
    <footer class="bottom">{@render controls("phone")}</footer>
  {/if}

  {#if splash}
    {#key splash.key}
      <div class="splash" aria-live="assertive">
        <b>{t.game.errorSplash}</b>
        <small>{t.game.reportedBy(name(splash.reporter))}</small>
      </div>
    {/key}
  {/if}

  {#if showVerdict && verdict}
    <button class="scrim" aria-label={t.min.close} onclick={() => (showVerdict = false)}></button>
    <div class="verdict" role="status">
      <h2 class:bad={verdict.errors.length > 0}>{verdict.title}</h2>
      <p>{verdict.text}</p>
      {#each verdict.errors as item, i (i)}
        <div class="trace"><ErrorTrace error={item.error} {name} loser={item.loser} /></div>
      {/each}
      {#if !round && match}<div class="row center">{@render roundControls()}</div>{/if}
      <button class="dismiss" onclick={() => (showVerdict = false)}>
        {t.min.tapToContinue} · {t.min.traceLater}
      </button>
    </div>
  {/if}

  {#if menu}
    <div class="sheet" role="dialog" aria-label={t.min.menu}>
      <header>
        <h2>{t.min.tabTitles[tab]}</h2>
        <button class="menu-btn" aria-label={t.min.close} onclick={() => (menu = false)}>
          <Icon name="close" size={20} />
        </button>
      </header>
      <div class="sheet-body"><MinPanels {lobby} bind:tab /></div>
    </div>
  {/if}
</div>

{#if reveals[0]}
  {#key reveals[0].id}
    <MinRuleReveal rule={reveals[0]} done={() => (reveals = reveals.slice(1))} />
  {/key}
{/if}

<style>
  .game {
    position: relative;
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 12px max(16px, env(safe-area-inset-bottom));
    overflow: hidden;
  }
  .top {
    position: relative;
    z-index: 31;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .menu-btn {
    position: relative;
    z-index: 32;
    flex: none;
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
    border: 0;
    border-radius: 26px;
    background: var(--m-raised);
    color: var(--m-text);
    cursor: pointer;
  }
  .table-area {
    position: relative;
    flex: 1;
    min-height: 0;
  }
  .bottom {
    flex: none;
  }

  /* ---- wide */
  .game.wide {
    display: grid;
    grid-template-columns: clamp(200px, 22vw, 300px) minmax(0, 1fr);
    gap: 16px;
    padding: 16px;
  }
  .game.wide.roomy {
    grid-template-columns: clamp(220px, 20vw, 300px) minmax(0, 1fr) clamp(280px, 22vw, 340px);
  }
  .rules-col,
  .side {
    min-height: 0;
    overflow: auto;
    padding: 18px;
    border-radius: 24px;
    background: var(--m-surface);
  }
  .side {
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .stage {
    position: relative;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .floating {
    position: absolute;
    right: 0;
    top: 0;
    z-index: 5;
  }
  .under {
    flex: none;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
  }
  .pad {
    width: calc(300px * var(--k));
  }
  .error-btn {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    width: calc(140px * var(--k));
    height: calc(140px * var(--k));
    border: 0;
    border-radius: 50%;
    background: var(--m-surface);
    box-shadow: inset 0 0 0 3px var(--m-danger);
    color: var(--m-danger);
    font: 800 calc(13px * var(--k)) var(--m-font);
    letter-spacing: 0.12em;
    cursor: pointer;
  }
  .error-btn:active:not(:disabled) {
    transform: scale(0.96);
  }
  .error-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .error-btn kbd {
    padding: 0;
    border: 0;
    background: none;
    box-shadow: none;
    font: 600 11px var(--m-font);
    color: var(--m-muted);
  }
  /* short landscape phones: table on the left, error and keypad stacked on the right */
  .short .stage {
    flex-direction: row;
  }
  .short .under {
    flex-direction: column;
    align-items: stretch;
    justify-content: flex-end;
    gap: 8px;
  }
  .short .error-btn {
    width: auto;
    height: 44px;
    flex-direction: row;
    border-radius: 22px;
  }
  .short .error-btn kbd {
    display: none;
  }
  .short .floating {
    right: auto;
    left: 0;
  }

  /* ---- things over the table */
  .center-box {
    position: absolute;
    left: 50%;
    top: 50%;
    z-index: 6;
    transform: translate(-50%, -50%);
    width: min(260px, 52%);
    min-width: 196px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 14px 12px;
    border-radius: 24px;
    background: var(--m-surface);
    box-shadow: 0 10px 30px var(--m-shade);
    text-align: center;
  }
  .center-box h2,
  .verdict h2 {
    margin: 0;
    font: 800 20px var(--m-font);
  }
  .winner {
    color: var(--m-gold);
  }
  .sub {
    font-size: 13px;
    color: var(--m-muted);
  }
  .row {
    display: flex;
    gap: 8px;
    align-items: center;
    width: 100%;
  }
  .row.center {
    justify-content: center;
    flex-wrap: wrap;
  }
  .grow {
    flex: 1;
  }
  .between {
    position: absolute;
    left: 50%;
    top: calc(50% + 15cqmin);
    z-index: 6;
    transform: translateX(-50%);
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 6px;
    border-radius: 28px;
    background: var(--m-surface);
    box-shadow: 0 6px 20px var(--m-shade);
    white-space: nowrap;
  }
  .table-area {
    container-type: size;
  }
  .state {
    padding: 0 8px;
    font: 700 13px var(--m-font);
    color: var(--m-muted);
  }
  .banner {
    position: absolute;
    left: 50%;
    top: 50%;
    z-index: 7;
    padding: 10px 22px;
    border-radius: 24px;
    background: var(--m-accent);
    color: var(--m-on-accent);
    font: 800 20px var(--m-font);
    letter-spacing: 0.1em;
    white-space: nowrap;
    pointer-events: none;
    animation: banner 1100ms ease-out forwards;
  }
  @keyframes banner {
    0% {
      opacity: 0;
      transform: translate(-50%, -30%) scale(0.85);
    }
    18% {
      opacity: 1;
      transform: translate(-50%, -50%) scale(1);
    }
    75% {
      opacity: 1;
      transform: translate(-50%, -50%);
    }
    100% {
      opacity: 0;
      transform: translate(-50%, -70%);
    }
  }
  .splash {
    position: absolute;
    inset: 0;
    z-index: 40;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    background: color-mix(in srgb, var(--m-danger) 22%, transparent);
    pointer-events: none;
    animation: fadeout 1100ms forwards;
  }
  .splash b {
    font: 900 clamp(48px, 14vmin, 120px) / 1 var(--m-font);
    color: var(--m-danger);
    animation: slam 380ms cubic-bezier(0.3, 1.4, 0.5, 1);
  }
  .splash small {
    font: 700 14px var(--m-font);
    letter-spacing: 0.08em;
  }
  @keyframes fadeout {
    80% {
      opacity: 1;
    }
    to {
      opacity: 0;
    }
  }
  @keyframes slam {
    from {
      transform: scale(2);
      opacity: 0;
    }
  }
  .scrim {
    position: absolute;
    inset: 0;
    z-index: 41;
    border: 0;
    background: var(--m-scrim);
  }
  .verdict {
    position: absolute;
    left: 50%;
    top: 50%;
    z-index: 42;
    transform: translate(-50%, -50%);
    width: min(420px, calc(100% - 32px));
    max-height: calc(100% - 32px);
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 22px 18px 16px;
    border-radius: 28px;
    background: var(--m-surface);
    box-shadow: 0 20px 50px var(--m-shade);
    text-align: center;
    animation: pop 200ms ease-out;
  }
  @keyframes pop {
    from {
      transform: translate(-50%, -46%) scale(0.96);
      opacity: 0;
    }
  }
  .verdict h2 {
    font-size: 26px;
    color: var(--m-accent);
  }
  .verdict h2.bad {
    color: var(--m-danger);
  }
  .verdict p {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
  }
  .trace :global(pre) {
    font: 12.5px/1.4 var(--m-mono);
    white-space: pre-wrap;
    border-radius: 8px;
    background: var(--m-bg);
    color: var(--m-text);
  }
  .trace :global(.trace) {
    border: 0;
    border-radius: 14px;
    background: var(--m-raised);
    font-family: var(--m-font);
  }
  .dismiss {
    border: 0;
    background: none;
    color: var(--m-muted);
    font: 12px var(--m-font);
    cursor: pointer;
  }
  .sheet {
    position: absolute;
    inset: 0;
    z-index: 50;
    display: flex;
    flex-direction: column;
    background: var(--m-bg);
    animation: up 180ms ease-out;
  }
  @keyframes up {
    from {
      transform: translateY(24px);
      opacity: 0;
    }
  }
  .sheet header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 16px 8px;
  }
  .sheet h2 {
    margin: 0;
    font: 800 22px var(--m-font);
  }
  .sheet-body {
    flex: 1;
    min-height: 0;
    width: min(100%, 560px);
    margin: 0 auto;
    padding: 0 16px 16px;
  }
</style>
