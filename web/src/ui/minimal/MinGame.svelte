<script lang="ts">
  import { tableHeight } from "$ui/minimal/tableFit";
  import MinSpectateDialog from "$ui/minimal/MinSpectateDialog.svelte";
  import { spectate } from "$ui/panel.svelte";
  import { session } from "$app/session.svelte";
  import { isHost, isSpectating, mySeat, playerName, type LobbyModel } from "$model/model";
  import type { HitType } from "$protocol/generated/HitType";
  import { t } from "$i18n/en";
  import ErrorTrace from "$ui/ErrorTrace.svelte";
  import { panel } from "$ui/panel.svelte";
  import { BANNER_MS, SPLASH_MS, play } from "$ui/play.svelte";
  import { zoom } from "$ui/zoom.svelte";
  import { verdictView } from "$ui/verdictView";
  import Icon from "$ui/minimal/Icon.svelte";
  import MinControls from "$ui/minimal/MinControls.svelte";
  import MinInvite from "$ui/minimal/MinInvite.svelte";
  import MinPanels from "$ui/minimal/MinPanels.svelte";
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
   * What it shows and how input works is the classic look's own (ui/play.svelte.ts, the sidebar's
   * ui/panel.svelte.ts), so switching looks keeps everything; only the drawing differs.
   */
  let { lobby }: { lobby: LobbyModel } = $props();

  // the screen in the UI's own pixels (the page may be scaled to fit, see ui/zoom)
  const width = $derived(zoom.width);
  const height = $derived(zoom.height);
  const wide = $derived(width > height);
  // the menu's tabs get their own column only with room to spare
  const roomy = $derived(wide && width >= 1100);
  // short landscape phones put the keypad beside the table, not under it
  const short = $derived(wide && height < 560);
  // shorter screens get a smaller keypad and error button (bigger ones are scaled as a whole)
  const keyScale = $derived(Math.max(0.62, Math.min(1, (height - 140) / 640)));

  // ---- wide screens: the table as near the middle as the controls in the corners allow (D91)
  const fits = $derived(wide && !short);
  let stageW = $state(0);
  let stageH = $state(0);
  let errorW = $state(0);
  let errorH = $state(0);
  let padW = $state(0);
  let padH = $state(0);
  /** the gap between the table and the controls, when they are stacked */
  const GAP = 12;
  const tableH = $derived.by(() => {
    if (!fits || stageW === 0) return null;
    if (watching) return stageH;
    const least = stageH - Math.max(errorH, padH) - GAP;
    return tableHeight(stageW, stageH, least, [
      { x: 0, y: stageH - errorH, w: errorW, h: errorH },
      { x: stageW - padW, y: stageH - padH, w: padW, h: padH },
    ]);
  });

  let menu = $state(false);
  /** the invite is open over the table (before a match) */
  let inviting = $state(false);

  $effect(() => play.attach());
  const game = $derived(lobby.game);
  const match = $derived(game.match);
  const round = $derived(match?.round ?? null);
  const seat = $derived(mySeat(lobby));
  const host = $derived(isHost(lobby));
  const canAct = $derived(play.canAct);
  const name = (id: number) => playerName(lobby, id);
  const verdict = $derived(match?.lastRoundEnd ? verdictView(match.lastRoundEnd, name) : null);
  const won = $derived(play.canWin ? () => play.declareWin() : undefined);

  function keydown(event: KeyboardEvent) {
    if (play.key(event) || event.repeat) return;
    if (event.key === "Escape" && menu) menu = false;
  }

  /** you chose to watch: no error button, no keypad, and the table has all the room */
  const watching = $derived(isSpectating(lobby));
  const status = $derived(
    !seat
      ? match
        ? t.game.spectating
        : t.min.idle
      : play.lastCall
        ? `${t.min.lastCall(play.lastCall.name)} ${play.lastCall.said}`
        : "",
  );
</script>

<svelte:window onkeydown={keydown} />

{#snippet roundControls()}
  {@const r = play.roundState(lobby)}
  {#if r.text}<span class="state">{r.text}</span>{/if}
  {#if r.start}
    <button class="m-btn primary" onclick={() => session.send("StartRound")}>{t.game.startRound}</button>
  {/if}
  {#if r.pause}
    <button
      class="m-btn"
      aria-label={r.paused ? t.game.play : t.game.pause}
      onclick={() => session.send({ SetAutoStartPaused: !r.paused })}
    >
      <Icon name={r.paused ? "play" : "pause"} size={18} />
    </button>
  {/if}
{/snippet}

{#snippet controls(layout: "phone" | "panel")}
  <MinControls
    {layout}
    clock={play.clock}
    shake={play.shake}
    disabled={!canAct}
    {status}
    digit={(d: string) => play.apply({ type: "digit", digit: d })}
    backspace={() => play.apply({ type: "backspace" })}
    phrase={() => play.apply(play.clock.on && play.clock.phrase ? { type: "off" } : { type: "phrase" })}
    say={() => play.apply({ type: "submit", lay: false })}
    lay={() => play.layOnly()}
    sayLay={() => play.apply({ type: "submit", lay: true })}
    hit={(type: HitType) => play.hit(type)}
    report={() => play.report()}
    {won}
    keyHints={!short}
  />
{/snippet}

{#snippet table()}
  <div
    class="table-area"
    class:fitted={tableH !== null}
    style:height={tableH === null ? null : `${tableH}px`}
  >
    <MinTable {lobby} urgency={play.urgency} pulse={play.pulse} />

    {#if !match}
      {@const m = play.matchState(lobby)}
      <!-- the next match, in the table's inner ring (the invite opens over the table) -->
      <div class="center-box">
        {#if m.title === t.game.waitingTitle}<span class="m-label">{m.title}</span>{:else}<h2
            class:winner={m.won}
          >
            {m.title}
          </h2>{/if}
        <span class="sub">{m.text}</span>
        <div class="row">
          <button
            class="m-btn primary grow"
            disabled={!m.canStart}
            title={m.host ? undefined : t.game.hostOnly}
            onclick={() => session.send("StartMatch")}
          >
            {t.game.startMatch}
          </button>
          {#if m.pause}
            <button
              class="m-btn"
              aria-label={m.paused ? t.game.play : t.game.pause}
              onclick={() => session.send({ SetAutoStartPaused: !m.paused })}
            >
              <Icon name={m.paused ? "play" : "pause"} size={18} />
            </button>
          {/if}
        </div>
        <button class="m-btn invite-btn" aria-expanded={inviting} onclick={() => (inviting = !inviting)}>
          <Icon name="people" size={16} />{t.sidebar.invite}
        </button>
      </div>
      {#if inviting}
        <div class="invite-pop" role="dialog" aria-label={t.sidebar.invite}>
          <div class="invite-head">
            <span class="m-label">{t.sidebar.invite}</span>
            <button class="m-btn small" aria-label={t.min.close} onclick={() => (inviting = false)}>
              <Icon name="close" size={16} />
            </button>
          </div>
          <MinInvite code={lobby.code} />
        </div>
      {/if}
    {:else if !round && !play.splash && !play.showVerdict}
      <div class="between">{@render roundControls()}</div>
    {/if}

    {#if play.bannerUp}
      {#key play.roundBanner}
        <div class="banner timed" style:--hold="{BANNER_MS}ms" aria-hidden="true">{t.game.newRound}</div>
      {/key}
    {/if}
  </div>
{/snippet}

{#snippet overlays()}
  <!-- the popups: over the game view only (on wide screens the stage; the rules column and the
       menu beside it stay visible and usable), over everything on a phone -->
  {#if spectate.asking}<MinSpectateDialog />{/if}

  {#if play.splash}
    {@const splash = play.splash}
    {#key splash.key}
      <div class="splash timed" style:--hold="{SPLASH_MS}ms" aria-live="assertive">
        <b>{t.game.errorSplash}</b>
        <small>{t.game.reportedBy(name(splash.reporter))}</small>
      </div>
    {/key}
  {/if}

  {#if play.showVerdict && verdict}
    <button class="scrim" aria-label={t.min.close} onclick={() => (play.showVerdict = false)}></button>
    <div class="verdict" role="status">
      <h2 class:bad={verdict.errors.length > 0}>{verdict.title}</h2>
      <p>{verdict.text}</p>
      {#each verdict.errors as item, i (i)}
        <div class="trace"><ErrorTrace error={item.error} {name} loser={item.loser} /></div>
      {/each}
      {#if !round && match}<div class="row center">{@render roundControls()}</div>{/if}
      <button class="dismiss" onclick={() => (play.showVerdict = false)}>
        {t.min.tapToContinue} · {t.min.traceLater}
      </button>
    </div>
  {/if}

  {#if play.reveals[0]}
    {#key play.reveals[0].id}
      <MinRuleReveal rule={play.reveals[0]} done={() => play.revealed()} />
    {/key}
  {/if}
{/snippet}

<div class="game" class:wide class:roomy class:short style:--k={keyScale}>
  {#if wide}
    <aside class="rules-col"><MinRules rules={game.rules} {host} mode="column" /></aside>
    <main class="stage" class:fits bind:clientWidth={stageW} bind:clientHeight={stageH}>
      {#if !roomy}
        <button class="menu-btn floating" aria-label={t.min.menu} onclick={() => (menu = true)}>
          <Icon name="menu" size={22} />
        </button>
      {/if}
      {@render table()}
      {#if watching}
        <p class="watching">{t.game.watching}</p>
      {:else}<div class="under">
          <button
            class="error-btn"
            disabled={!canAct}
            aria-label={t.game.error}
            onclick={() => play.report()}
            bind:clientWidth={errorW}
            bind:clientHeight={errorH}
          >
            <Icon name="alert" size={34} stroke={2.4} />
            <span>{t.game.error}</span>
            <kbd>E</kbd>
          </button>
          <div class="pad" bind:clientWidth={padW} bind:clientHeight={padH}>{@render controls("panel")}</div>
        </div>{/if}
      {@render overlays()}
    </main>
    {#if roomy}
      <aside class="side"><MinPanels {lobby} /></aside>
    {/if}
  {:else}
    <header class="top">
      <MinRules rules={game.rules} {host} mode="bar" />
      <button class="menu-btn" aria-label={t.min.menu} onclick={() => (menu = true)}>
        <Icon name="menu" size={22} />
      </button>
    </header>
    {@render table()}
    {#if watching}
      <p class="watching">{t.game.watching}</p>
    {:else}
      <footer class="bottom">{@render controls("phone")}</footer>
    {/if}
  {/if}

  {#if !wide}{@render overlays()}{/if}

  {#if menu}
    <div class="sheet" role="dialog" aria-label={t.min.menu}>
      <header>
        <h2>{t.sidebar[panel.tab(lobby)]}</h2>
        <button class="menu-btn" aria-label={t.min.close} onclick={() => (menu = false)}>
          <Icon name="close" size={20} />
        </button>
      </header>
      <div class="sheet-body"><MinPanels {lobby} /></div>
    </div>
  {/if}
</div>

<style>
  .game {
    position: relative;
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 12px max(16px, env(safe-area-inset-bottom));
    /* clip, not hidden: focusing a control must never scroll the whole screen */
    overflow: clip;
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
  /* the table fitted between the controls (tableFit.ts): its area as tall as it may be, the
     controls laid over the stage's bottom corners */
  .table-area.fitted {
    flex: none;
  }
  /* watching: a quiet line where the controls would be */
  .watching {
    position: absolute;
    left: 50%;
    bottom: 8px;
    transform: translateX(-50%);
    margin: 0;
    padding: 8px 16px;
    border-radius: 18px;
    background: var(--m-surface);
    color: var(--m-muted);
    font: 600 14px var(--m-font);
    white-space: nowrap;
  }
  .game:not(.wide) .watching {
    position: static;
    transform: none;
    align-self: center;
    margin: 8px auto 16px;
  }
  .fits .under {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    pointer-events: none;
  }
  .fits .under > * {
    pointer-events: auto;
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
    /* inside the table's inner ring, clear of the seats on the rim (sized with the table) */
    transform: translate(-50%, -50%);
    /* fits inside the seats' names on the rim (about ±23cqmin round the middle) */
    width: clamp(140px, 44cqmin, 240px);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: clamp(4px, 1.4cqmin, 10px);
    padding: clamp(8px, 2.2cqmin, 14px) clamp(8px, 2cqmin, 12px);
    border-radius: 24px;
    background: var(--m-surface);
    box-shadow:
      inset 0 0 0 1.5px var(--m-line),
      0 10px 30px var(--m-shade);
    text-align: center;
  }
  .center-box :global(.m-btn) {
    min-height: clamp(30px, 8.4cqmin, 44px);
    font-size: clamp(11px, 3.2cqmin, 14px);
  }
  .center-box :global(.m-label) {
    font-size: clamp(10px, 2.8cqmin, 12px);
  }
  .center-box .sub {
    font-size: clamp(10px, 2.8cqmin, 13px);
    line-height: 1.25;
  }
  .invite-btn {
    min-height: clamp(28px, 7cqmin, 36px) !important;
    padding: 0 12px;
    font-size: clamp(11px, 2.8cqmin, 13px) !important;
  }
  .invite-pop {
    position: absolute;
    left: 50%;
    top: 50%;
    z-index: 12;
    transform: translate(-50%, -50%);
    width: min(320px, calc(100% - 24px));
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    border-radius: 24px;
    background: var(--m-surface);
    box-shadow:
      inset 0 0 0 1.5px var(--m-line),
      0 16px 40px var(--m-shade);
  }
  .invite-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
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
    z-index: 9;
    padding: 10px 22px;
    border-radius: 24px;
    background: var(--m-accent);
    color: var(--m-on-accent);
    font: 800 20px var(--m-font);
    letter-spacing: 0.1em;
    white-space: nowrap;
    pointer-events: none;
    animation: banner var(--hold) ease-out forwards;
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
    animation: fadeout var(--hold) forwards;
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
  /* short screens: no title (the tabs say where you are), the close button beside the tabs */
  @media (max-height: 520px) {
    .sheet header {
      position: absolute;
      right: 12px;
      top: 8px;
      z-index: 1;
      padding: 0;
    }
    .sheet h2 {
      display: none;
    }
    .sheet-body {
      padding-top: 8px;
      padding-right: 72px;
    }
  }
  /* after the shared heading rule: the winner's line, sized with the table */
  .center-box h2 {
    font-size: clamp(12px, 3.6cqmin, 18px);
    line-height: 1.15;
  }
</style>
