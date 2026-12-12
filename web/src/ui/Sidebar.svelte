<script lang="ts">
  import PerfToggles from "$ui/PerfToggles.svelte";
  import Knob from "$ui/Knob.svelte";
  import { session } from "$app/session.svelte";
  import { isHost, isSpectating, playerName, type LobbyModel } from "$model/model";
  import { t } from "$i18n/en";
  import ErrorTrace from "$ui/ErrorTrace.svelte";
  import LobbyPanel from "$ui/LobbyPanel.svelte";
  import NameDialog from "$ui/NameDialog.svelte";
  import { TABS, lobbySettings, panel, seatRows, hasAddedRules, spectate, botLevel } from "$ui/panel.svelte";
  import { SETTINGS_FIELDS } from "$ui/settingsDraft";

  // which tab, what each tab lists and the settings form are shared with the minimal look (ui/panel.svelte.ts)
  let { lobby }: { lobby: LobbyModel } = $props();

  let confirmLeave = $state(false);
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

  let logBody: HTMLElement | undefined = $state();
  // each tab opens at its top; the log at its newest line (and follows it)
  $effect(() => {
    const el = logBody;
    if (!el) return;
    if (tab === "log") {
      // reading the length makes a new line scroll it down again
      if (session.log.length > 0) el.scrollTop = el.scrollHeight;
    } else el.scrollTop = 0;
  });
</script>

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

  <div class="body" bind:this={logBody}>
    {#if tab === "match"}
      <h3 class="label">{t.sidebar.seatOrder}</h3>
      {#if seats.length === 0}
        <p class="note">{t.game.waitingTitle}</p>
      {:else}
        <ol class="players">
          {#each seats as seat (seat.id)}
            <li class:me={seat.you} class:off={seat.offline}>
              <span class="n">{seat.n}</span>
              <span class="who">
                {seat.name}
                {#if seat.you}<em>{t.lobby.you}</em>{/if}
                {#if seat.bot}<small class="tagline">
                    {t.lobby.botDifficulty(botLevel(seat.bot))}
                  </small>{/if}
                {#if seat.offline}<small class="tagline">{t.lobby.offline}</small>{/if}
              </span>
            </li>
          {/each}
        </ol>
        <p class="note">{t.sidebar.seatNote}</p>
      {/if}
    {:else if tab === "log"}
      <h3 class="label">{t.sidebar.actions}</h3>
      <ol class="log">
        {#each session.log as entry (entry.id)}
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
            </li>
          {/if}
        {/each}
      </ol>
    {:else if tab === "lobby"}
      <LobbyPanel {lobby} rename={() => (panel.renaming = true)} />
    {:else if tab === "settings"}
      <h3 class="label">{t.sidebar.lobbySettings}</h3>
      {#if host && hasAddedRules(lobby)}
        <button class="pbtn small danger reset" onclick={() => session.send("ResetRules")}>
          {t.sidebar.resetRules}
        </button>
      {/if}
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
      <h3 class="label controls-title">{t.sidebar.controls}</h3>
      <div class="keys">
        {#each t.controls as [key, what] (key)}<kbd>{key}</kbd><span>{what}</span>{/each}
      </div>
    {/if}
  </div>
  <footer class="leave">
    {#if !confirmLeave}
      <!-- watch instead of playing, or play again from the next match -->
      <button class="pbtn small watch" class:on={watching} onclick={() => spectate.toggle(lobby)}>
        <span>{watching ? t.sidebar.play : t.sidebar.spectate}</span>
      </button>
    {/if}
    {#if confirmLeave}
      <span class="ask">{t.sidebar.leaveAsk}</span>
      <button class="pbtn small danger" onclick={() => session.send("LeaveLobby")}>
        {t.sidebar.leaveYes}
      </button>
      <button class="pbtn small" onclick={() => (confirmLeave = false)}>{t.sidebar.leaveNo}</button>
    {:else}
      <button class="pbtn small exit" title={t.sidebar.leave} onclick={() => (confirmLeave = true)}>
        <svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
          <path fill="currentColor" d="M2 2h7v2H4v8h5v2H2zM10 5h2v2h3v2h-3v2h-2v-2H7V7h3z" />
        </svg>
        <span>{t.sidebar.leave}</span>
      </button>
    {/if}
  </footer>
</aside>

{#if panel.renaming && me}
  <NameDialog current={me.name} close={() => (panel.renaming = false)} />
{/if}

<style>
  .side {
    /* narrower on squarer screens, so the rules column stays readable (ui/Game.svelte) */
    width: var(--side-width, 300px);
    margin: 8px;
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
  /* the fold key is only an arrow: it leaves the room to the named tabs */
  .tab.collapse {
    flex: 0 0 26px;
  }
  .tab.collapse {
    flex: 0 0 auto;
    padding: 6px 4px;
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
  /* folded away: only the way out stays */
  .collapsed .leave .watch {
    display: none;
  }
  .leave {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    padding: 8px;
    border-top: 2px solid var(--frame-lo);
  }
  /* SPECTATE / JOIN NEXT MATCH, a row of its own above LEAVE LOBBY */
  .leave .watch {
    width: 100%;
  }
  .leave .watch.on {
    color: var(--accent);
  }
  .leave .exit {
    display: flex;
    gap: 6px;
    align-items: center;
    width: 100%;
    justify-content: center;
  }
  .leave svg {
    width: 14px;
    height: 14px;
  }
  .ask {
    flex: 1 0 100%;
    font: 9px var(--font-pix);
    color: var(--muted);
  }
  .body {
    overflow: auto;
    padding: 14px;
    min-height: 0;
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
  .players {
    list-style: none;
    margin: 0 0 12px;
    padding: 0;
    display: grid;
    gap: 4px;
  }
  .players li {
    position: relative;
    display: grid;
    grid-template-columns: 22px 1fr auto;
    align-items: center;
    gap: 8px;
    padding: 5px 8px;
    border: 2px solid transparent;
  }
  .players li.me {
    background: var(--panel-2);
    border-color: var(--accent);
  }
  .players li.off {
    opacity: 0.45;
  }
  .n {
    font: 20px var(--font-term);
    color: var(--muted);
  }
  .who {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .who em {
    font-style: normal;
    color: var(--muted);
    margin-left: 4px;
  }
  .tagline {
    display: block;
    font: 9px var(--font-pix);
    color: var(--muted);
  }
  .tagline.star {
    color: var(--star);
  }
  .kebab {
    border: 0;
    background: none;
    color: var(--muted);
    padding: 0 4px;
    font-size: 18px;
  }
  .kebab:disabled {
    opacity: 0.25;
    cursor: not-allowed;
  }
  .menu {
    grid-column: 1 / -1;
    display: flex;
    gap: 6px;
    justify-content: flex-end;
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
  .log li {
    display: grid;
    grid-template-columns: 4.4ch 1fr;
    gap: 8px;
    padding: 2px 4px;
  }
  .at {
    color: var(--muted);
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .log li.hit span:last-child {
    color: #f3c99a;
  }
  .log li.error span:last-child {
    color: #ff8a80;
  }
  .log li.round {
    margin-top: 6px;
    border-top: 2px solid var(--frame);
    padding-top: 6px;
    font: 10px var(--font-pix);
    color: var(--star);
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
    color: #8d83a8;
    letter-spacing: 0.08em;
    text-shadow: 0 1px 0 rgb(0 0 0 / 70%);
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
    height: 70px;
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
    gap: 5px 10px;
    font-size: 13px;
  }
</style>
