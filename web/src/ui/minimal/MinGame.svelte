<script lang="ts">
  import { session } from "$app/session.svelte";
  import { tableHeight } from "$ui/minimal/tableFit";
  import MinAnomalyDialog from "$ui/minimal/MinAnomalyDialog.svelte";
  import MinAsk from "$ui/minimal/MinAsk.svelte";
  import MinSpectateDialog from "$ui/minimal/MinSpectateDialog.svelte";
  import { anomaly, spectate } from "$ui/panel.svelte";
  import { isHost, isSpectating, type LobbyModel } from "$model/model";
  import type { HitType } from "$protocol/generated/HitType";
  import { t } from "$i18n/en";
  import { BANNER_MS, play } from "$ui/play.svelte";
  import { hatch } from "$ui/hatch/hatch.svelte";
  import { zoom } from "$ui/zoom.svelte";
  import Icon from "$ui/minimal/Icon.svelte";
  import MinControls from "$ui/minimal/MinControls.svelte";
  import MinInvite from "$ui/minimal/MinInvite.svelte";
  import MinPanels from "$ui/minimal/MinPanels.svelte";
  import MinResult from "$ui/minimal/MinResult.svelte";
  import MinRuleReveal from "$ui/minimal/MinRuleReveal.svelte";
  import MinRuleMaker from "$ui/minimal/MinRuleMaker.svelte";
  import MinRules from "$ui/minimal/MinRules.svelte";
  import MinSheet from "$ui/minimal/MinSheet.svelte";
  import MinTable from "$ui/minimal/MinTable.svelte";
  import MinWait from "$ui/minimal/MinWait.svelte";

  /**
   * The table in the minimal look (D89), laid out by the screen's shape rather than the device:
   * - tall (phones held upright): the rules bar and a menu button on top, the table, and the
   *   controls under your thumbs; the menu comes up from below;
   * - wide (desktops, phones on their side): rules on the left, the menu's tabs on the right (when
   *   there is room, else a drawer behind the menu button), the table in the middle with the error button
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
  // shorter screens get a smaller keypad and error button (bigger ones are scaled as a whole);
  // on a phone on its side the keypad has the whole height, less the error button above it
  const keyScale = $derived(Math.max(0.62, Math.min(1, short ? (height - 90) / 375 : (height - 140) / 640)));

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

  /** how far under the table's middle the start key is, whatever it starts */
  const keyY = $derived(Math.min(stageW, tableH ?? 0) * 0.15);
  /** how big it is: smaller on a small table, to stay clear of the seats */
  const keyK = $derived(Math.max(0.7, Math.min(1, Math.min(stageW, tableH ?? 0) / 620)));

  let menu = $state(false);
  /** the invite is open over the table (before a match) */
  let inviting = $state(false);

  $effect(() => play.attach());
  const game = $derived(lobby.game);
  const match = $derived(game.match);
  const host = $derived(isHost(lobby));
  const canAct = $derived(play.canAct);
  $effect(() => {
    // somebody else is the host now
    if (!host) hatch.open = false;
  });
  $effect(() => () => {
    hatch.reset();
  });
  const won = $derived(play.canWin ? () => play.declareWin() : undefined);

  function keydown(event: KeyboardEvent) {
    if (play.key(event) || event.repeat) return;
    if (event.key !== "Escape") return;
    if (menu) menu = false;
    else inviting = false;
  }

  /** you chose to watch: no error button, no keypad, and the table has all the room */
  const watching = $derived(isSpectating(lobby));
  /** how the round or the match ended is up (MinResult) */
  const resultUp = $derived(match ? play.showVerdict && !match.round : play.showWinner);
</script>

<svelte:window onkeydown={keydown} />

<!-- (on desktops what everyone waits for is in the middle of the table, and the display is off) -->
{#snippet waiting()}
  {#if fits && !watching && !match?.round}<span class="blank" aria-hidden="true">00:00</span>
  {:else}<MinWait {lobby} keys={!fits} />{/if}
{/snippet}

{#snippet controls(layout: "phone" | "panel")}
  <MinControls
    {layout}
    clock={play.clock}
    shake={play.shake}
    disabled={!canAct}
    lastCall={play.lastCall}
    {waiting}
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
    style:--key-y="{keyY}px"
    style:--ks={keyK}
  >
    <MinTable {lobby} urgency={play.urgency} pulse={play.pulse} />

    {#if !match && !play.showWinner}
      {@const m = play.matchState(lobby)}
      <!-- the lobby's code in the middle of the table, to read out (the invite opens over it);
           on desktops with what starts the match, else that is in the display (MinWait) -->
      <div class="middle" class:keyed={fits}>
        {#if m.winner !== null || m.cancelled}
          <p class="over" class:won={m.winner !== null}>
            {m.winner !== null ? t.min.wait.wins(m.winner) : t.min.wait.cancelled}
          </p>
        {/if}
        {#if !fits || (m.winner === null && !m.cancelled)}<small>{t.min.code}</small>{/if}
        <b>
          {lobby.code.slice(0, 3)}{#if !fits}<br />{/if}{lobby.code.slice(3)}
        </b>
        <button class="m-btn" aria-expanded={inviting} onclick={() => (inviting = !inviting)}>
          {t.min.invite}
        </button>
        {#if fits}<div class="go"><MinWait {lobby} stacked /></div>{/if}
      </div>
      {#if inviting}
        <div class="invite-pop" role="dialog" aria-label={t.min.invite}>
          <MinInvite code={lobby.code} open />
          <button class="m-btn" onclick={() => (inviting = false)}>{t.min.close}</button>
        </div>
      {/if}
    {/if}

    {#if fits}<MinResult {lobby} over="table" />{/if}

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
  {#if hatch.open && host}<MinRuleMaker rules={game.rules.length} />{/if}
  {#if session.invitedElsewhere}
    <MinAsk
      title={t.moveLobby.title}
      text={t.moveLobby.text(lobby.code, session.invitedElsewhere)}
      no={t.moveLobby.no}
      yes={t.moveLobby.yes}
      cancel={() => session.declineInvite()}
      confirm={() => session.acceptInvite()}
    />
  {:else if spectate.asking}<MinSpectateDialog />{/if}
  {#if anomaly.asking}<MinAnomalyDialog />{/if}

  {#if play.reveals[0] && !play.winnerFirst}
    {#key play.reveals[0].id}
      <MinRuleReveal rule={play.reveals[0]} done={() => play.revealed()} />
    {/key}
  {/if}
{/snippet}

<!-- a key clicked with the mouse gives the focus back: typing the game's own keys would otherwise draw
     a focus ring round it (reached with Tab, it keeps the focus) -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
  class="game"
  class:wide
  class:roomy
  class:short
  style:--k={keyScale}
  onclick={(event) => {
    if (event.detail > 0 && event.target instanceof Element) event.target.closest("button")?.blur();
  }}
>
  {#if wide}
    <aside class="rules-col"><MinRules rules={game.rules} {host} mode="column" /></aside>
    <main class="stage" class:fits bind:clientWidth={stageW} bind:clientHeight={stageH}>
      {#if !roomy}
        <button
          data-tutorial="menu"
          class="menu-btn floating"
          aria-label={t.min.menu}
          onclick={() => (menu = true)}
        >
          <Icon name="menu" size={22} />
        </button>
      {/if}
      {@render table()}
      {#if watching}
        <div class="watching" class:up={!fits && resultUp}>
          {@render waiting()}{#if !fits}<MinResult {lobby} over="keys" />{/if}
        </div>
      {:else}<div class="under">
          <button
            class="error-btn"
            data-tutorial="error"
            disabled={!canAct}
            aria-label={t.game.error}
            onclick={() => play.report()}
            bind:clientWidth={errorW}
            bind:clientHeight={errorH}
          >
            <span class="cap"><b>!</b>{t.min.error}<kbd>E</kbd></span>
          </button>
          <div class="pad" bind:clientWidth={padW} bind:clientHeight={padH}>
            {@render controls("panel")}{#if !fits}<MinResult {lobby} over="keys" />{/if}
          </div>
        </div>{/if}
      {@render overlays()}
    </main>
    {#if roomy}
      <aside class="side"><MinPanels {lobby} /></aside>
    {/if}
  {:else}
    <header class="top">
      <MinRules rules={game.rules} {host} mode="bar" />
      <button data-tutorial="menu" class="menu-btn" aria-label={t.min.menu} onclick={() => (menu = true)}>
        <Icon name="menu" size={22} />
      </button>
    </header>
    {@render table()}
    {#if watching}
      <div class="watching" class:up={resultUp}>{@render waiting()}<MinResult {lobby} over="keys" /></div>
    {:else}
      <footer class="bottom">{@render controls("phone")}<MinResult {lobby} over="keys" /></footer>
    {/if}
  {/if}

  {#if !wide}{@render overlays()}{/if}

  {#if menu}
    <MinSheet drawer={wide} close={() => (menu = false)}><MinPanels {lobby} tabsBelow={!wide} /></MinSheet>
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
    border-radius: 16px;
    background: var(--m-surface);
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
    /* the result over the keys is rounded as they are */
    --result-r: calc(14px * var(--k));
  }

  /* ---- wide */
  .game.wide {
    display: grid;
    grid-template-columns: clamp(220px, 26vw, 300px) minmax(0, 1fr);
    gap: 16px;
    padding: 16px;
  }
  .game.wide.roomy {
    grid-template-columns: clamp(240px, 21vw, 310px) minmax(0, 1fr) clamp(280px, 22vw, 330px);
  }
  .rules-col,
  .side {
    min-height: 0;
    overflow: auto;
    scrollbar-gutter: stable;
    padding: 16px;
    padding-right: max(4px, 16px - var(--bar));
    border-radius: 24px;
    background: var(--m-surface);
    scrollbar-width: thin;
    scrollbar-color: var(--m-line) transparent;
  }
  .side {
    padding: 10px 0 0;
    /* on this plate, a group of rows is a hollow in it (theme/minimal.css) */
    --box: var(--m-bg);
    --box-line: var(--m-surface);
    overflow: hidden;
    scrollbar-gutter: auto;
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
  .pad,
  .bottom {
    position: relative;
  }
  .pad {
    width: calc(332px * var(--k));
  }
  /* the table fitted between the controls (tableFit.ts): its area as tall as it may be, the
     controls laid over the stage's bottom corners */
  .table-area.fitted {
    flex: none;
  }
  /* watching: what everyone waits for, where the controls would be */
  .watching {
    height: 72px;
    padding: 7px 7px 7px 14px;
    border-radius: 14px;
    background: var(--m-surface);
  }
  .watching {
    position: relative;
  }
  /* the result needs more room than that: the table makes it */
  .watching.up {
    height: min(300px, 44dvh);
  }
  .wide .watching {
    position: absolute;
    right: 0;
    bottom: 0;
    width: min(332px, 100%);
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
    --cap: calc(150px * var(--k));
    width: var(--cap);
    height: calc(var(--cap) + 9px * var(--k));
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    cursor: pointer;
  }
  .cap {
    display: grid;
    align-content: center;
    justify-items: center;
    height: var(--cap);
    border-radius: 50%;
    background: var(--m-hard);
    box-shadow: 0 calc(9px * var(--k)) 0 color-mix(in srgb, var(--m-hard), #000 38%);
    color: #fff;
    font: 800 calc(20px * var(--k)) var(--m-font);
    transition:
      translate 70ms,
      box-shadow 70ms;
  }
  .error-btn:active:not(:disabled) .cap {
    translate: 0 calc(7px * var(--k));
    box-shadow: 0 calc(2px * var(--k)) 0 color-mix(in srgb, var(--m-hard), #000 38%);
  }
  .error-btn:focus-visible {
    outline: none;
  }
  .error-btn:focus-visible .cap {
    outline: 3px solid var(--m-text);
    outline-offset: 3px;
  }
  /* before you are dealt in: a flat outline, like the other keys */
  .error-btn:disabled {
    cursor: default;
  }
  .error-btn:is(:disabled, :global(.barred)) .cap {
    background: none;
    box-shadow: inset 0 0 0 1.5px var(--m-line);
    color: var(--m-muted);
  }
  .cap b {
    font: 900 calc(54px * var(--k)) / 0.95 var(--m-font);
  }
  .cap kbd {
    justify-self: center;
    margin-top: calc(6px * var(--k));
    padding: 1px 9px;
    border: 0;
    border-radius: 6px;
    background: rgb(0 0 0 / 22%);
    box-shadow: none;
    color: inherit;
    font: 700 calc(13px * var(--k)) / 1.5 var(--m-font);
  }
  .error-btn:is(:disabled, :global(.barred)) kbd {
    background: var(--m-raised);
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
    height: 46px;
    border-radius: 14px;
  }
  .short .cap {
    grid-auto-flow: column;
    justify-content: center;
    align-items: center;
    gap: 8px;
    height: 44px;
    border-radius: 14px;
    box-shadow: none;
    font-size: 16px;
  }
  .short .cap b {
    font-size: 22px;
  }
  .short .error-btn kbd {
    display: none;
  }
  /* the result covers the error button too, which is as useless then */
  .short .pad {
    --result-r: 14px;
  }
  .short .pad :global(.result) {
    top: -54px;
  }
  .short .watching {
    position: relative;
    flex: none;
    align-self: flex-end;
    width: 290px;
  }
  .short .watching.up {
    height: 100%;
  }
  .short .floating {
    right: auto;
    left: 0;
  }

  /* ---- things over the table */
  .middle {
    position: absolute;
    left: 50%;
    top: 50%;
    z-index: 6;
    translate: -50% -50%;
    display: grid;
    justify-items: center;
    /* between the seats' names on the rim, sized with the table */
    max-width: 46cqmin;
    font: 600 clamp(11px, 3cqmin, 15px) / 1.2 var(--m-font);
    text-align: center;
  }
  .middle small {
    font-size: 1em;
    color: var(--m-muted);
  }
  .middle b {
    margin: 0.2em 0 0.35em;
    font: 900 clamp(24px, 8.6cqmin, 52px) / 0.96 var(--m-font);
    /* the last letter's own spacing would push the code off its centre */
    letter-spacing: 0.06em;
    margin-right: -0.06em;
    user-select: text;
  }
  .middle > .m-btn {
    min-height: clamp(32px, 8.4cqmin, 44px);
    padding: 0 1.2em;
    font-size: 1.05em;
  }
  /* its start key is where every start key is, and the rest above that */
  .middle.keyed {
    top: auto;
    bottom: calc(50% - var(--key-y) - 22px * var(--ks));
    translate: -50% 0;
  }
  .middle.keyed b {
    font-size: 7.4cqmin;
  }
  .blank {
    font: 800 calc(37px * var(--k, 1)) / 1 var(--m-font);
    font-variant-numeric: tabular-nums;
    color: color-mix(in srgb, var(--m-muted) 38%, transparent);
  }
  .go {
    width: 46cqmin;
    margin-top: 3.4cqmin;
  }
  .over {
    margin: 0 0 0.5em;
    font: 800 1.25em/1.15 var(--m-font);
  }
  .won {
    color: var(--m-accent);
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
  .table-area {
    container-type: size;
  }
  .banner {
    position: absolute;
    left: 50%;
    top: 50%;
    z-index: 9;
    transform: translate(-50%, -50%);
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
</style>
