<script lang="ts">
  import PerfToggles from "$ui/PerfToggles.svelte";
  import PlayerPlate from "$ui/PlayerPlate.svelte";
  import Knob from "$ui/Knob.svelte";
  import ServicePanel from "$ui/ServicePanel.svelte";
  import WallPrint from "$ui/WallPrint.svelte";
  import ReadingSwitches from "$ui/ReadingSwitches.svelte";
  import { reading } from "$ui/reading.svelte";
  import WorksWindow from "$ui/WorksWindow.svelte";
  import { session } from "$app/session.svelte";
  import { isHost, isSpectating, playerName, type LobbyModel } from "$model/model";
  import { t } from "$i18n/en";
  import ErrorTrace from "$ui/ErrorTrace.svelte";
  import LobbyPanel from "$ui/LobbyPanel.svelte";
  import AnomalyFlag from "$ui/AnomalyFlag.svelte";
  import NameDialog from "$ui/NameDialog.svelte";
  import { TABS, lobbySettings, panel, seatRows, hasAddedRules, spectate } from "$ui/panel.svelte";
  import { scrollTabs } from "$ui/logScroll.svelte";
  import { exportRules, importRules } from "$ui/ruleFiles";
  import { SETTINGS_FIELDS } from "$ui/settingsDraft";

  // which tab, what each tab lists and the settings form are shared with the minimal look (ui/panel.svelte.ts)
  let { lobby }: { lobby: LobbyModel } = $props();

  const watching = $derived(isSpectating(lobby));

  const tab = $derived(panel.tab(lobby));
  const collapsed = $derived(panel.collapsed);
  const host = $derived(isHost(lobby));
  const me = $derived(lobby.players.find((p) => p.id === lobby.you));
  const seats = $derived(seatRows(lobby));
  const draft = $derived(lobbySettings.draft);
  $effect(() => {
    lobbySettings.follow(lobby.settings);
  });

  let body: HTMLElement | undefined = $state();
  scrollTabs(
    () => body,
    () => tab,
  );
</script>

{#snippet exit()}
  <svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
    <path fill="currentColor" d="M2 2h7v2H4v8h5v2H2zM10 5h2v2h3v2h-3v2h-2v-2H7V7h3z" />
  </svg>
{/snippet}

<aside class="side pix" class:collapsed>
  <div class="tabs" role="tablist">
    <button
      class="tab collapse"
      title={collapsed ? t.sidebar.expand : t.sidebar.collapse}
      onclick={() => (panel.collapsed = !panel.collapsed)}
    >
      <svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
        <path
          fill="currentColor"
          d={collapsed
            ? "M9 3h2v2H9v2H7v2h2v2h2v2H9v-2H7V9H5V7h2V5h2z"
            : "M5 3h2v2h2v2h2v2H9v2H7v2H5v-2h2V9h2V7H7V5H5z"}
        />
      </svg>
    </button>
    {#each TABS as id (id)}
      <button
        class="tab"
        data-tutorial="tab-{id}"
        role="tab"
        aria-selected={tab === id}
        title={t.sidebar[id]}
        onclick={() => panel.pick(id)}
      >
        <svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
          {#if id === "match"}<path
              fill="currentColor"
              fill-rule="evenodd"
              d="M5 1h6v1h2v2h1v2h1v4h-1v2h-1v2h-2v1H5v-1H3v-2H2v-2H1V6h1V4h1V2h2zM5 3v1H4v2H3v4h1v2h1v1h6v-1h1v-2h1V6h-1V4h-1V3z"
            />
          {:else if id === "log"}<path
              fill="currentColor"
              d="M2 2h2v2H2zM6 2h8v2H6zM2 7h2v2H2zM6 7h8v2H6zM2 12h2v2H2zM6 12h6v2H6z"
            />
          {:else if id === "lobby"}<path
              fill="currentColor"
              d="M4 2h4v4H4zM2 8h8v5H2zM11 4h3v3h-3zM11 9h4v4h-4z"
            />
          {:else if id === "settings"}<path
              fill="currentColor"
              d="M1 3h14v1H1zM1 8h14v1H1zM1 12h14v1H1zM4 2h3v3H4zM9 7h3v3H9zM3 11h3v3H3z"
            />
          {:else}<path
              fill="currentColor"
              d="M2 6h3v4H2zM5 5h2v6H5zM7 3h2v10H7zM11 5h1v6h-1zM13 3h1v10h-1z"
            />{/if}
        </svg>
        <span>{t.sidebar[id]}</span>
      </button>
    {/each}
  </div>

  <div
    class="body"
    data-tutorial="panel"
    class:walled={tab === "match" || tab === "lobby"}
    class:match={tab === "match"}
    class:client={tab === "client"}
    bind:this={body}
  >
    {#if tab === "match"}
      <h3 class="label">{t.sidebar.seatOrder}</h3>
      {#if seats.length === 0}
        <p class="note">{t.game.waitingTitle}</p>
      {:else}
        <ol class="players">
          {#each seats as seat (seat.id)}
            <PlayerPlate {seat} most={Math.max(1, ...seats.map((s) => s.cards))} />
          {/each}
        </ol>
        <p class="note">{t.sidebar.seatNote}</p>
      {/if}
      <div class="rest works"><WorksWindow /></div>
    {:else if tab === "log"}
      <h3 class="label">{t.sidebar.actions}</h3>
      {#if !lobby.settings.match_log}<p class="note">{t.sidebar.logOff}</p>{/if}
      <ol class="log">
        {#each lobby.settings.match_log ? session.log : [] as entry (entry.id)}
          {#if entry.trace}
            <li class="trace">
              <ErrorTrace
                error={entry.trace.error}
                name={(id: number) => playerName(lobby, id)}
                loser={entry.trace.loser}
              />
            </li>
          {:else}
            <li class={entry.kind}>
              <span class="at">{entry.at === null ? "" : `${entry.at.toFixed(1)}s`}</span>
              <span>{entry.text}</span>
              {#if entry.round}<AnomalyFlag round={entry.round} />{/if}
            </li>
          {/if}
        {/each}
      </ol>
    {:else if tab === "lobby"}
      <LobbyPanel {lobby} />
      <!-- (no room for a panel to open when all else is larger: what is behind it is on the wall then) -->
      {#if reading.bigText || reading.largePanels}<WallPrint />
      {:else}<div class="rest panel"><ServicePanel /></div>{/if}
    {:else if tab === "settings"}
      <h3 class="label">{t.rules.title}</h3>
      <div class="ruleset">
        <button
          class="pbtn small"
          title={t.sidebar.exportHint}
          disabled={!hasAddedRules(lobby)}
          onclick={() => exportRules(lobby)}
        >
          {t.sidebar.exportRules}
        </button>
        {#if host}
          <button class="pbtn small" title={t.sidebar.importHint} onclick={importRules}>
            {t.sidebar.importRules}
          </button>
          <div class="reset">
            {#if panel.resetting}
              <span class="ask">{t.sidebar.resetAsk}</span>
              <button class="pbtn small danger" onclick={() => panel.resetRules()}>
                {t.sidebar.resetYes}
              </button>
              <button class="pbtn small" onclick={() => (panel.resetting = false)}>
                {t.sidebar.resetNo}
              </button>
            {:else}
              <button
                class="pbtn small danger"
                disabled={!hasAddedRules(lobby)}
                onclick={() => (panel.resetting = true)}
              >
                {t.sidebar.resetRules}
              </button>
            {/if}
          </div>
        {/if}
      </div>
      <h3 class="label">{t.sidebar.lobbySettings}</h3>
      {#if !host}<p class="note">{t.sidebar.hostOnlySettings}</p>{/if}
      <form
        class="settings"
        onsubmit={(event) => {
          event.preventDefault();
          lobbySettings.apply();
        }}
      >
        <fieldset disabled={!host}>
          {#each SETTINGS_FIELDS as field (field.key)}
            <label>
              {field.label}
              {#if field.kind === "pickup"}
                <span class="unit">
                  <input type="number" min="0" bind:value={draft.pickup} disabled={draft.pickupUnlimited} />
                  <select bind:value={draft.pickupUnlimited}>
                    <option value={false}>{t.settings.cards}</option>
                    <option value={true}>{t.settings.unlimited}</option>
                  </select>
                </span>
              {:else if field.kind === "switch"}
                <select bind:value={draft[field.key]} title={field.title}>
                  <option value={true}>{t.settings.logOn}</option>
                  <option value={false}>{t.settings.logOff}</option>
                </select>
              {:else if field.kind === "number"}
                <span class="unit">
                  <input
                    type="number"
                    min={field.min}
                    max={field.max}
                    step={field.step}
                    bind:value={draft[field.key]}
                  />{#if field.unit}<span>{field.unit}</span>{/if}
                </span>
              {:else}
                <span class="unit">
                  <input
                    inputmode={field.inputmode}
                    placeholder={field.placeholder}
                    title={field.title}
                    bind:value={draft[field.key]}
                  />{#if field.unit}<span>{field.unit}</span>{/if}
                </span>
              {/if}
            </label>
          {/each}
          {#if host}<button class="pbtn primary small apply" type="submit">{t.settings.apply}</button>{/if}
        </fieldset>
      </form>
    {:else}
      <h3 class="label">{t.sidebar.clientSettings}</h3>
      <div class="console">
        <!-- your name on a little readout, with a key to change it -->
        <span class="engrave">{t.settings.name}</span>
        <div class="row">
          <span class="lcd">{me?.name ?? ""}</span>
          <button class="pbtn small" onclick={() => (panel.renaming = true)}>{t.settings.edit}</button>
        </div>
        <!-- volumes: three knobs over a built-in speaker -->
        <div class="speakerbox">
          <div class="knobs">
            <Knob
              size={58}
              label={t.settings.masterShort}
              value={session.settings.masterVolume}
              oninput={(v: number) => {
                session.saveSettings({ masterVolume: v });
              }}
              onchange={() => {
                session.sfx("click");
              }}
            />
            <Knob
              size={58}
              label={t.settings.musicShort}
              value={session.settings.musicVolume}
              oninput={(v: number) => {
                session.saveSettings({ musicVolume: v });
              }}
            />
            <Knob
              size={58}
              label={t.settings.sfxShort}
              value={session.settings.sfxVolume}
              oninput={(v: number) => {
                session.saveSettings({ sfxVolume: v });
              }}
              onchange={() => {
                session.sfx("click");
              }}
            />
          </div>
          <div class="speaker" aria-hidden="true"></div>
        </div>
        <span class="engrave">{t.settings.server}</span>
        <span class="lcd small" title={t.settings.serverLocked}>{session.settings.endpoint}</span>
      </div>
      <h3 class="label controls-title">{t.sidebar.performance}</h3>
      <PerfToggles />
      <h3 class="label controls-title">{t.sidebar.reading}</h3>
      <ReadingSwitches />
      <h3 class="label controls-title">{t.sidebar.controls}</h3>
      <div class="keys">
        {#each t.controls as [key, what] (key)}<kbd>{key}</kbd><span>{what}</span>{/each}
      </div>
    {/if}
  </div>
  <!-- two rows, always: the question takes the place of the two keys, in the same room -->
  <footer class="leave">
    {#if panel.leaving}
      <span class="ask">{t.sidebar.leaveAsk}</span>
      <button
        class="pbtn small danger half"
        title={t.sidebar.leaveYes}
        onclick={(event) => panel.leave(event)}
      >
        {@render exit()}<span>{t.sidebar.leaveYes}</span>
      </button>
      <button class="pbtn small half" title={t.sidebar.leaveNo} onclick={() => (panel.leaving = false)}>
        <svg class="folded" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
          <path
            fill="currentColor"
            d="M3 3h3v2h1v1h2V5h1V3h3v3h-2v1h-1v2h1v1h2v3h-3v-2H9v-1H7v1H6v2H3v-3h2V9h1V7H5V6H3z"
          />
        </svg>
        <span>{t.sidebar.leaveNo}</span>
      </button>
    {:else}
      <!-- watch instead of playing, or play again from the next match -->
      <button
        class="pbtn small watch"
        class:on={watching}
        title={watching ? t.sidebar.play : t.sidebar.spectate}
        onclick={() => spectate.toggle(lobby)}
      >
        <svg class="folded" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
          {#if watching}<path fill="currentColor" d="M4 2h2v1h2v1h2v1h2v2h1v2h-1v2h-2v1H8v1H6v1H4z" />
          {:else}<path
              fill="currentColor"
              fill-rule="evenodd"
              d="M5 3h6v1h2v1h1v1h1v1h1v2h-1v1h-1v1h-1v1h-2v1H5v-1H3v-1H2v-1H1V9H0V7h1V6h1V5h1V4h2zM6 5v1H5v4h1v1h4v-1h1V6h-1V5zM7 7h2v2H7z"
            />{/if}
        </svg>
        <span>{watching ? t.sidebar.play : t.sidebar.spectate}</span>
      </button>
      <button
        class="pbtn small exit"
        data-tutorial="leave"
        title={t.sidebar.leave}
        onclick={() => (panel.leaving = true)}
      >
        {@render exit()}<span>{t.sidebar.leave}</span>
      </button>
    {/if}
  </footer>
</aside>

{#if panel.renaming && me}
  <NameDialog current={me.name} />
{/if}

<style>
  .side {
    /* narrower on squarer screens, so the rules column stays readable (ui/Game.svelte) */
    width: var(--side-width, 300px);
    /* larger where there is room beside the table, or when asked for (ui/Game.svelte) */
    zoom: var(--side-zoom, 1);
    margin: calc(8px / var(--side-zoom, 1));
    display: grid;
    grid-template-rows: auto 1fr auto;
    min-height: 0;
    overflow: hidden;
    transition: width 200ms ease;
  }
  .side.collapsed {
    width: 62px;
  }
  .tabs {
    display: flex;
    gap: 3px;
    padding: 8px;
    border-bottom: 2px solid var(--frame-lo);
  }
  .collapsed .tabs {
    flex-direction: column;
  }
  /* tabs are keys on the panel; the chosen one stays pressed in */
  .tab {
    flex: 1;
    min-width: 0;
    border: 3px solid #07050c;
    background: #2e2642;
    padding: 6px 2px;
    color: var(--muted);
    font: 9px var(--font-pix);
    display: grid;
    justify-items: center;
    gap: 3px;
    box-shadow:
      inset 0 3px 0 #463b64,
      0 3px 0 #07050c;
    transition:
      transform 60ms,
      box-shadow 60ms;
  }
  :global(:root.big-text) .tabs {
    gap: 2px;
    padding-inline: 6px;
  }
  :global(:root.big-text) .tab {
    color: #cfc6e4;
    font-size: 10px;
    letter-spacing: -0.02em;
  }
  /* the fold key is only an arrow: it leaves the room to the named tabs */
  .tab.collapse {
    flex: 0 0 auto;
    padding: 6px 4px;
  }
  :global(:root.big-text) .tab.collapse {
    padding-inline: 1px;
  }
  :global(:root.strong-contrast) .tab {
    color: #fff;
  }
  .tab[aria-selected="true"] {
    transform: translateY(3px);
    background: #17112a;
    color: var(--accent);
    box-shadow: inset 0 3px 0 #07050c;
  }
  .tab[aria-selected="true"] svg {
    filter: drop-shadow(0 0 4px rgb(169 139 232 / 70%));
  }
  :global(:root.strong-contrast) .tab[aria-selected="true"] {
    background: var(--accent);
    color: #150a2e;
  }
  .tab:hover {
    color: var(--fg);
  }
  .tab svg {
    width: 18px;
    height: 18px;
  }
  .collapsed .tab span,
  .collapsed .body,
  .collapsed .leave span {
    display: none;
  }
  .leave {
    /* at the foot, also when the panel over it is folded away */
    grid-row: 3;
    display: grid;
    grid-template-columns: 1fr 1fr;
    grid-auto-rows: 1fr;
    gap: 6px;
    align-items: center;
    padding: 8px;
    border-top: 2px solid var(--frame-lo);
  }
  .leave .pbtn {
    display: flex;
    gap: 6px;
    align-items: center;
    justify-content: center;
    grid-column: 1 / -1;
    /* as tall with only words in it as with a picture */
    min-height: 36px;
  }
  .leave .pbtn.half {
    grid-column: auto;
  }
  .leave .ask {
    grid-column: 1 / -1;
    text-align: center;
  }
  .leave .watch.on {
    color: var(--accent);
  }
  /* folded away: the same keys, as pictures one above the other */
  .leave .folded {
    display: none;
  }
  .collapsed .leave .folded {
    display: block;
  }
  .collapsed .leave .pbtn {
    grid-column: 1 / -1;
    padding-inline: 0;
  }
  .leave svg {
    width: 14px;
    height: 14px;
  }
  .ruleset {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
    margin-bottom: 14px;
  }
  /* asking or not, one row */
  .reset {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    gap: 6px;
    height: 36px;
  }
  .reset .ask {
    flex: 1;
    line-height: 1.5;
  }
  .ask {
    font: 9px var(--font-pix);
    color: var(--muted);
  }
  :global(:root.big-text) .ask {
    font-size: 11px;
  }
  .body {
    overflow: auto;
    /* room for a scrollbar, whether there is one or not (theme/scrollbars.ts) */
    scrollbar-width: thin;
    scrollbar-color: #5d5284 transparent;
    scrollbar-gutter: stable;
    padding: 14px max(4px, 14px - var(--bar)) 14px 14px;
    min-height: 0;
  }
  /* the wall that is left under a tab's own things, down to the footer and out to the edges */
  .walled {
    display: flex;
    flex-direction: column;
  }
  .client {
    container-type: size;
    padding-bottom: 4px;
  }
  .walled > :global(*) {
    flex-shrink: 0;
  }
  .walled > .rest {
    flex: 1 1 0;
    min-height: 0;
    position: relative;
    /* out to the edges, over the scrollbar's room */
    margin: 0 calc(-1 * max(4px, 14px - var(--bar))) -14px -14px;
    overflow: hidden;
    container-type: size;
  }
  /* the match tab does not scroll, its list of players does: the panel under it keeps its room */
  .match {
    overflow: hidden;
    scrollbar-gutter: auto;
    padding-right: calc(max(4px, 14px - var(--bar)) + var(--bar));
  }
  .match > .players {
    /* three players at the least (a match has no fewer) */
    flex: 0 1 auto;
    min-height: 155px;
    margin-bottom: 8px;
    /* its scrollbar goes where the other tabs have theirs */
    margin-right: calc(-1 * (max(4px, 14px - var(--bar)) + var(--bar)));
    padding-right: max(4px, 14px - var(--bar));
    overflow: auto;
    scrollbar-width: thin;
    scrollbar-color: #5d5284 transparent;
    scrollbar-gutter: stable;
    align-content: start;
  }
  /* the window's size is the screen's doing, never the number of players' */
  .walled > .works {
    flex: 0 0 clamp(224px, var(--app-h) * 0.25, 306px);
    margin-top: auto;
  }
  /* the panel and a little wall over it: its room is always there */
  .walled > .panel {
    flex: 1 0 198px;
    min-height: 198px;
  }
  h3 {
    margin: 0 0 10px;
  }
  .note {
    margin: 0 0 10px;
    font-size: 13px;
    color: var(--muted);
    border-left: 3px solid var(--frame);
    padding-left: 8px;
  }
  :global(:root.big-text) .note {
    font-size: 15px;
  }
  .players {
    list-style: none;
    margin: 0 0 12px;
    padding: 0;
    display: grid;
    gap: 7px;
  }
  .log {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 2px;
    font: 19px/1.1 var(--font-term);
  }
  .log li.trace {
    display: block;
    padding: 4px 0;
  }
  /* (a tag over its line, not beside it: the words get the whole width) */
  :global(:root.big-text) .log {
    --trace: 15.5px;
    --trace-columns: 1fr;
    --trace-gap: 3px;
    --trace-tags: left;
  }
  .log li {
    display: grid;
    grid-template-columns: 5ch 1fr auto;
    gap: 8px;
    padding: 2px 4px;
  }
  .at {
    color: var(--muted);
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .log li.hit .at + span {
    color: #f3c99a;
  }
  .log li.error .at + span {
    color: #ff8a80;
  }
  .log li.round {
    margin-top: 6px;
    border-top: 2px solid var(--frame);
    padding-top: 6px;
    font: 10px var(--font-pix);
    color: var(--star);
  }
  :global(:root.big-text) .log {
    font-size: 21px;
  }
  :global(:root.big-text) .log li.round {
    font-size: 12px;
  }
  .settings,
  fieldset {
    display: grid;
    gap: 10px;
    border: 0;
    margin: 0;
    padding: 0;
    min-width: 0;
  }
  .settings label {
    display: grid;
    gap: 3px;
    font-size: 13px;
    color: var(--muted);
  }
  .settings input,
  .settings select {
    background: #0f0b18;
    border: 2px solid var(--frame);
    padding: 4px 8px;
    color: var(--fg);
    font: 20px var(--font-term);
    min-width: 0;
    width: 100%;
  }
  :global(:root.big-text) .settings label {
    font-size: 15px;
  }
  :global(:root.big-text) .settings :is(input, select) {
    padding-block: 2px;
    font-size: 23px;
  }
  .settings :disabled {
    opacity: 0.55;
  }
  .unit {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 6px;
  }
  .apply {
    justify-self: end;
  }
  .controls-title {
    margin-top: 18px;
  }
  /* the client tab as a little console: readouts, knobs, levers */
  .console {
    display: grid;
    gap: 6px;
  }
  .engrave {
    font: 8px var(--font-pix);
    color: var(--print);
    letter-spacing: 0.08em;
    text-shadow: 0 1px 0 rgb(0 0 0 / 70%);
  }
  :global(:root.big-text) .engrave {
    font-size: 11px;
    letter-spacing: 0;
  }
  .console .row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 6px;
    align-items: center;
  }
  /* a recessed green-on-black readout */
  .lcd {
    display: block;
    padding: 3px 8px;
    background: repeating-linear-gradient(transparent 0 2px, rgb(0 0 0 / 25%) 2px 3px), var(--lcd);
    color: var(--seg);
    font: 22px/1.1 var(--font-term);
    border: 2px solid #07050c;
    box-shadow:
      inset 0 3px 0 #000,
      0 2px 0 #3a3150;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .lcd.small {
    font-size: 17px;
    color: #3d9c58;
  }
  :global(:root.big-text) .lcd.small {
    color: var(--seg);
    font-size: 20px;
  }
  /* the volume knobs and a built-in speaker, on one screwed-on plate */
  .speakerbox {
    display: grid;
    gap: 8px;
    margin: 8px 0 4px;
    padding: 12px 12px 12px;
    background:
      var(--screw-a) 4px 4px / 8px 8px no-repeat,
      var(--screw-b) calc(100% - 4px) 4px / 8px 8px no-repeat,
      var(--screw-c) 4px calc(100% - 4px) / 8px 8px no-repeat,
      var(--screw-d) calc(100% - 4px) calc(100% - 4px) / 8px 8px no-repeat,
      var(--noise),
      #262038;
    background-blend-mode: normal, normal, normal, normal, overlay, normal;
    border: 2px solid #07050c;
    box-shadow:
      inset 2px 2px 0 #3d3454,
      inset -2px -2px 0 #120e1b,
      0 2px 0 #07050c;
  }
  .knobs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    justify-items: center;
  }
  /* a perforated steel grille in a recessed frame, the cone's shadow faintly behind it */
  .speaker {
    /* gives way when it is tight, so the client tab fits without scrolling */
    height: clamp(44px, 100cqh - 730px, 70px);
    border: 3px solid #07050c;
    background:
      radial-gradient(closest-side, rgb(0 0 0 / 35%), transparent),
      url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='6' height='6' shape-rendering='crispEdges'><rect width='6' height='6' fill='%23453d5c'/><rect x='1' y='1' width='3' height='3' fill='%2305040a'/><rect x='1' y='4' width='3' height='1' fill='%236a6286'/><rect x='4' y='1' width='1' height='3' fill='%23574f70'/></svg>")
        0 0 / 6px 6px repeat,
      #453d5c;
    box-shadow:
      inset 0 3px 0 rgb(0 0 0 / 55%),
      inset 3px 0 0 rgb(0 0 0 / 35%),
      0 2px 0 #3a3150;
    image-rendering: pixelated;
  }
  .keys {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 4px 10px;
    font-size: 13px;
  }
  :global(:root.big-text) .keys {
    font-size: 15px;
  }
</style>
