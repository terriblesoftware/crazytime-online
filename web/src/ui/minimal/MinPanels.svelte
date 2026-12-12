<script lang="ts">
  import { session } from "$app/session.svelte";
  import { isHost, isSpectating, playerName, type LobbyModel } from "$model/model";
  import type { BotDifficulty } from "$protocol/generated/BotDifficulty";
  import { DEFAULT_SKIN, SKIN_TONES, SLEEVES } from "$theme/art/hands";
  import { t } from "$i18n/en";
  import ErrorTrace from "$ui/ErrorTrace.svelte";
  import {
    BOT_LEVELS,
    TABS,
    lobbySettings,
    panel,
    seatRows,
    setSkin,
    skinParts,
    type Tab,
    hasAddedRules,
    spectate,
    botLevel,
  } from "$ui/panel.svelte";
  import { SETTINGS_FIELDS } from "$ui/settingsDraft";
  import FlatHand from "$ui/minimal/FlatHand.svelte";
  import Icon, { type IconName } from "$ui/minimal/Icon.svelte";
  import MinInvite from "$ui/minimal/MinInvite.svelte";
  import MinClientSettings from "$ui/minimal/MinClientSettings.svelte";
  import MinRename from "$ui/minimal/MinRename.svelte";

  /**
   * The sidebar's five tabs in the minimal look: a column beside the table on wide screens, a
   * full sheet on phones. Which tab, the picked player, the settings draft and what each tab lists
   * (in which order) are the classic sidebar's own (ui/panel.svelte.ts); only the drawing differs.
   */
  let { lobby }: { lobby: LobbyModel } = $props();

  const ICONS: Readonly<Record<Tab, IconName>> = {
    match: "clock",
    log: "list",
    lobby: "people",
    settings: "sliders",
    client: "phone",
  };
  const M = t.min;

  const tab = $derived(panel.tab(lobby));
  const host = $derived(isHost(lobby));
  const me = $derived(lobby.players.find((p) => p.id === lobby.you));
  const mySkin = $derived(me?.skin ?? DEFAULT_SKIN);
  const human = $derived(skinParts(mySkin));
  const seats = $derived(seatRows(lobby));
  const picked = $derived(lobby.players.find((p) => p.id === panel.picked) ?? null);
  const draft = $derived(lobbySettings.draft);
  $effect(() => {
    lobbySettings.follow(lobby.settings);
  });

  let newBot: BotDifficulty = $state("Level2");
  let confirmLeave = $state(false);
  const watching = $derived(isSpectating(lobby));

  const pick = (id: number) => (panel.picked = panel.picked === id ? null : id);

  let body: HTMLElement | undefined = $state();
  // each tab opens at its top; the log at its newest line (and follows it)
  $effect(() => {
    const el = body;
    if (!el) return;
    if (tab === "log") {
      // reading the length makes a new line scroll it down again
      if (session.log.length > 0) el.scrollTop = el.scrollHeight;
    } else el.scrollTop = 0;
  });
</script>

<div class="panels">
  <div class="tabs" role="tablist">
    {#each TABS as id (id)}
      <button
        class="tab"
        role="tab"
        aria-selected={tab === id}
        onclick={() => {
          panel.pick(id);
          session.sfx("click");
        }}
      >
        <Icon name={ICONS[id]} size={20} /><span>{t.sidebar[id]}</span>
      </button>
    {/each}
  </div>

  <div class="body" bind:this={body}>
    {#if tab === "match"}
      <div class="m-group">
        <span class="m-label">{t.sidebar.seatOrder}</span>
        {#if seats.length === 0}
          <p class="m-note">{t.game.waitingTitle}</p>
        {:else}
          <ol class="list">
            {#each seats as seat (seat.id)}
              <li class:off={seat.offline}>
                <span class="n">{seat.n}</span>
                <span class="who">
                  {seat.name}
                  {#if seat.you}<span class="tag accent">{M.you}</span>{/if}
                  {#if seat.bot}<span class="tag">
                      {t.lobby.botDifficulty(botLevel(seat.bot))}
                    </span>{/if}
                  {#if seat.offline}<span class="tag">{t.lobby.offline}</span>{/if}
                </span>
              </li>
            {/each}
          </ol>
          <p class="m-note">{t.sidebar.seatNote}</p>
        {/if}
      </div>
    {:else if tab === "log"}
      <div class="m-group log">
        <span class="m-label">{t.sidebar.actions}</span>
        {#each session.log as entry (entry.id)}
          {#if entry.trace}
            <div class="trace">
              <ErrorTrace
                error={entry.trace.error}
                name={(id: number) => playerName(lobby, id)}
                loser={entry.trace.loser}
              />
            </div>
          {:else}
            <div class="entry {entry.kind}">
              <span class="at">{entry.at === null ? "" : `${entry.at.toFixed(1)}s`}</span>
              <span>{entry.text}</span>
            </div>
          {/if}
        {/each}
      </div>
    {:else if tab === "lobby"}
      <div class="m-group">
        <span class="m-label">{t.sidebar.players} · {lobby.players.length}</span>
        <!-- pick someone, then use the host's keys under the list (as in the classic look) -->
        <ul class="list" role="listbox" aria-label={t.sidebar.players}>
          {#each lobby.players as player (player.id)}
            {@const level = player.bot ? BOT_LEVELS.indexOf(player.bot) : -1}
            <li
              role="option"
              aria-selected={panel.picked === player.id}
              tabindex="0"
              class:picked={panel.picked === player.id}
              class:off={!player.online}
              onclick={() => pick(player.id)}
              onkeydown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  pick(player.id);
                }
              }}
            >
              <span class="avatar"><FlatHand skin={player.skin} /></span>
              <span class="who">
                {player.name}
                {#if player.id === lobby.you}<span class="tag accent">{M.you}</span>{/if}
                {#if player.id === lobby.host}<span class="tag">{t.lobby.host}</span>{/if}
                {#if !player.online}<span class="tag">{t.lobby.offline}</span>{/if}
                {#if player.spectating}<span class="tag">{t.lobby.watching}</span>{/if}
              </span>
              {#if player.bot}
                <div class="m-seg levels" role="radiogroup" aria-label={t.lobby.botLevel(player.name)}>
                  {#each BOT_LEVELS as l, i (l)}
                    <button
                      role="radio"
                      aria-checked={i === level}
                      disabled={!host}
                      onclick={(e) => {
                        // a level, not a pick of the player
                        e.stopPropagation();
                        session.send({ SetBotDifficulty: [player.id, l] });
                      }}
                    >
                      {botLevel(l)}
                    </button>
                  {/each}
                </div>
              {/if}
            </li>
          {/each}
        </ul>
        {#if host}
          <div class="keys" aria-label={t.lobby.hostKeys}>
            <button
              class="m-btn small"
              disabled={!picked || picked.bot !== null || picked.id === lobby.you}
              onclick={() => {
                if (picked) session.send({ TransferHost: picked.id });
              }}
            >
              {M.makeHost}
            </button>
            <button
              class="m-btn small danger"
              disabled={!picked || picked.id === lobby.you}
              onclick={() => {
                if (picked) session.send({ KickPlayer: picked.id });
                panel.picked = null;
              }}
            >
              {M.kick}
            </button>
            <span class="m-note">{picked ? picked.name : t.lobby.hostKeys}</span>
          </div>
        {/if}
      </div>
      {#if host}
        <div class="m-group">
          <span class="m-label">{t.lobby.newBot}</span>
          <div class="addbot">
            <div class="m-seg" role="radiogroup" aria-label={t.lobby.newBotLevel}>
              {#each BOT_LEVELS as l (l)}
                <button role="radio" aria-checked={newBot === l} onclick={() => (newBot = l)}>
                  {botLevel(l)}
                </button>
              {/each}
            </div>
            <button
              class="m-btn primary"
              onclick={() => {
                session.addBot(newBot);
              }}
            >
              {M.addBot}
            </button>
          </div>
        </div>
      {/if}
      <p class="m-note pad">{t.sidebar.hostNote}</p>
      <div class="m-group">
        <span class="m-label">{t.sidebar.you}</span>
        <div class="me">
          <span class="avatar big"><FlatHand skin={mySkin} /></span>
          {#if panel.renaming && me}
            <MinRename current={me.name} />
          {:else}
            <span class="myname">{me?.name ?? ""}</span>
            <button class="m-btn small" onclick={() => (panel.renaming = true)}>{M.rename}</button>
          {/if}
        </div>
        <span class="m-label small">{t.sidebar.skinTone}</span>
        <div class="swatches">
          {#each SKIN_TONES as tone, i (i)}
            <button
              class="swatch"
              aria-pressed={human.tone === i}
              style:background={tone.base}
              aria-label={t.sidebar.skinToneN(i + 1)}
              onclick={() => setSkin(i, human.sleeve)}
            ></button>
          {/each}
        </div>
        <span class="m-label small">{t.sidebar.sleeve}</span>
        <div class="swatches">
          {#each SLEEVES as sleeve, i (i)}
            <button
              class="swatch"
              aria-pressed={human.sleeve === i}
              style:background={sleeve.light}
              aria-label={t.sidebar.sleeveN(i + 1)}
              onclick={() => setSkin(human.tone, i)}
            ></button>
          {/each}
        </div>
      </div>
      <div class="m-group">
        <span class="m-label">{t.sidebar.invite}</span>
        <MinInvite code={lobby.code} />
      </div>
    {:else if tab === "settings"}
      <form
        class="m-group settings"
        onsubmit={(event) => {
          event.preventDefault();
          lobbySettings.apply();
        }}
      >
        <span class="m-label">{t.sidebar.lobbySettings}</span>
        {#if host && hasAddedRules(lobby)}
          <button class="m-btn small danger" type="button" onclick={() => session.send("ResetRules")}>
            {t.sidebar.resetRules}
          </button>
        {/if}
        {#if !host}<p class="m-note">{t.sidebar.hostOnlySettings}</p>{/if}
        <fieldset disabled={!host}>
          {#each SETTINGS_FIELDS as field (field.key)}
            <label>
              <span>
                {field.label}{#if field.kind !== "pickup" && field.unit}<small>({field.unit})</small>{/if}
              </span>
              {#if field.kind === "pickup"}
                <span class="pair">
                  <input
                    class="m-field"
                    type="number"
                    min="0"
                    bind:value={draft.pickup}
                    disabled={draft.pickupUnlimited}
                  />
                  <select class="m-field" bind:value={draft.pickupUnlimited}>
                    <option value={false}>{t.settings.cards}</option>
                    <option value={true}>{t.settings.unlimited}</option>
                  </select>
                </span>
              {:else if field.kind === "number"}
                <input
                  class="m-field"
                  type="number"
                  min={field.min}
                  max={field.max}
                  step={field.step}
                  bind:value={draft[field.key]}
                />
              {:else}
                <input
                  class="m-field"
                  inputmode={field.inputmode}
                  placeholder={field.placeholder}
                  title={field.title}
                  bind:value={draft[field.key]}
                />
              {/if}
            </label>
          {/each}
          {#if host}<button class="m-btn primary" type="submit">{M.apply}</button>{/if}
        </fieldset>
      </form>
    {:else}
      <MinClientSettings {lobby} />
    {/if}

    <div class="leave">
      {#if !confirmLeave}
        <!-- watch instead of playing, or play again from the next match -->
        <button class="m-btn wide watch" class:primary={watching} onclick={() => spectate.toggle(lobby)}>
          <Icon name={watching ? "play" : "eye"} size={18} />{watching ? t.sidebar.play : t.sidebar.spectate}
        </button>
      {/if}
      {#if confirmLeave}
        <span>{t.sidebar.leaveAsk}</span>
        <button class="m-btn danger" onclick={() => session.send("LeaveLobby")}>{t.sidebar.leaveYes}</button>
        <button class="m-btn" onclick={() => (confirmLeave = false)}>{t.sidebar.leaveNo}</button>
      {:else}
        <button class="m-btn danger wide" onclick={() => (confirmLeave = true)}>
          <Icon name="exit" size={18} />{t.sidebar.leave}
        </button>
      {/if}
    </div>
  </div>
</div>

<style>
  .panels {
    display: flex;
    flex-direction: column;
    min-height: 0;
    height: 100%;
  }
  .tabs {
    display: flex;
    gap: 4px;
    padding-bottom: 12px;
  }
  .tab {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 8px 0;
    border: 0;
    border-radius: 14px;
    background: none;
    color: var(--m-muted);
    font: 700 10px var(--m-font);
    letter-spacing: 0.06em;
    cursor: pointer;
  }
  .tab[aria-selected="true"] {
    background: var(--m-raised);
    color: var(--m-text);
  }
  .body {
    flex: 1;
    min-height: 0;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding-bottom: 8px;
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .list li {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 48px;
    padding: 0 8px;
    border-radius: 14px;
  }
  .list li[role="option"] {
    cursor: pointer;
  }
  .list li.picked {
    background: var(--m-raised);
    box-shadow: inset 0 0 0 2px var(--m-accent);
  }
  .list li.off {
    opacity: 0.55;
  }
  .n {
    width: 16px;
    font-weight: 700;
    color: var(--m-muted);
  }
  .avatar {
    flex: none;
    display: block;
    width: 22px;
    height: 40px;
  }
  .avatar.big {
    width: 28px;
    height: 50px;
  }
  .who {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-weight: 600;
  }
  .tag {
    padding: 2px 7px;
    border-radius: 10px;
    background: var(--m-raised);
    color: var(--m-muted);
    font: 700 10px var(--m-font);
    letter-spacing: 0.06em;
  }
  .tag.accent {
    background: var(--m-accent);
    color: var(--m-on-accent);
  }
  .levels > button {
    flex: none;
    width: 24px;
    min-height: 26px;
    font-size: 12px;
  }
  .keys {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .addbot {
    display: flex;
    gap: 8px;
  }
  .addbot .m-seg {
    flex: 1;
  }
  .pad {
    padding: 0 6px;
  }
  .me {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }
  .myname {
    flex: 1;
    font-size: 16px;
    font-weight: 600;
  }
  .small {
    font-size: 11px;
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .swatch {
    width: 32px;
    height: 32px;
    border: 0;
    border-radius: 16px;
    cursor: pointer;
  }
  .swatch[aria-pressed="true"] {
    box-shadow:
      0 0 0 3px var(--m-surface),
      0 0 0 5px var(--m-text);
  }
  .log {
    gap: 4px;
  }
  .entry {
    display: flex;
    gap: 10px;
    font-size: 14px;
    line-height: 1.4;
  }
  .entry.round {
    margin-top: 6px;
    font-weight: 700;
  }
  .entry.error {
    color: var(--m-danger);
  }
  .at {
    flex: none;
    width: 42px;
    font: 12px var(--m-mono);
    color: var(--m-muted);
  }
  .settings fieldset {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 0;
    padding: 0;
    border: 0;
  }
  .settings label {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 10px;
    font-size: 14px;
  }
  .settings label > span:first-child {
    flex: 1 1 130px;
  }
  .settings label small {
    margin-left: 4px;
    color: var(--m-muted);
  }
  .settings label > input {
    width: 120px;
    flex: none;
  }
  .pair {
    display: flex;
    gap: 6px;
    width: 170px;
    flex: none;
  }
  .pair input {
    width: 60px;
  }
  .pair select {
    flex: 1;
    min-width: 0;
  }
  .leave {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    margin-top: auto;
    padding-top: 6px;
  }
  /* SPECTATE / JOIN NEXT MATCH, a row of its own above LEAVE LOBBY */
  .leave .watch {
    flex-basis: 100%;
  }
  .leave span {
    flex: 1;
    font-weight: 600;
  }
  .wide {
    flex: 1;
  }
</style>
