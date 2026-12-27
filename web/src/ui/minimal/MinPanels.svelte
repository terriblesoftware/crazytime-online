<script lang="ts">
  import { session } from "$app/session.svelte";
  import { isHost, isSpectating, playerName, type LobbyModel } from "$model/model";
  import type { BotLevel } from "$protocol/generated/BotLevel";
  import type { BotSkill } from "$protocol/generated/BotSkill";
  import { ACCESSORIES } from "$theme/art/accessories";
  import { SKIN_TONES } from "$theme/art/hands";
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
    spectate,
    BOT_SKILLS,
    botLevel,
    botWords,
    showApart,
  } from "$ui/panel.svelte";
  import AnomalyFlag from "$ui/AnomalyFlag.svelte";
  import { scrollTabs } from "$ui/logScroll.svelte";
  import FlatHand from "$ui/minimal/FlatHand.svelte";
  import HandDisc from "$ui/minimal/HandDisc.svelte";
  import Icon, { type IconName } from "$ui/minimal/Icon.svelte";
  import MinAbout from "$ui/minimal/MinAbout.svelte";
  import MinInvite from "$ui/minimal/MinInvite.svelte";
  import MinClientSettings from "$ui/minimal/MinClientSettings.svelte";
  import MinRename from "$ui/minimal/MinRename.svelte";
  import MinSetup from "$ui/minimal/MinSetup.svelte";

  /**
   * The sidebar's five tabs in the minimal look (D105): a column beside the table on wide screens;
   * on phones a sheet from below with the tabs under your thumb (`tabsBelow`). Which tab, the picked
   * player, the settings draft and what each tab lists (in which order) are the classic sidebar's
   * own (ui/panel.svelte.ts); only the drawing differs.
   */
  let { lobby, tabsBelow = false }: { lobby: LobbyModel; tabsBelow?: boolean } = $props();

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
  const human = $derived(skinParts(me?.skin));
  const seats = $derived(seatRows(lobby));
  const most = $derived(Math.max(1, ...seats.map((seat) => seat.cards)));
  $effect(() => {
    lobbySettings.follow(lobby.settings);
  });

  /** sets how well a bot plays; the next new bot is as good as the last one you set */
  function setBot(player: number, skill: BotSkill) {
    panel.newBot = skill;
    session.send({ SetBotSkill: [player, skill] });
  }
  const watching = $derived(isSpectating(lobby));

  function about(player: LobbyModel["players"][number]): string {
    const parts = [
      player.id === lobby.you
        ? player.id === lobby.host
          ? M.youHost
          : M.you
        : player.id === lobby.host
          ? M.isHost
          : player.bot
            ? botWords(player.bot, M.bot)
            : null,
      player.online ? null : M.offline,
      player.spectating ? M.watching : null,
    ].filter((part) => part !== null);
    return parts.length > 0 ? parts.join(", ") : M.playing;
  }

  let body: HTMLElement | undefined = $state();
  scrollTabs(
    () => body,
    () => tab,
  );
</script>

{#snippet tabs()}
  <div class="tabs" role="tablist">
    {#each TABS as id (id)}
      <button
        class="tab"
        data-tutorial="tab-{id}"
        role="tab"
        aria-selected={tab === id}
        onclick={() => {
          panel.pick(id);
          session.sfx("click");
        }}
      >
        <Icon name={ICONS[id]} size={22} /><span>{M.tabs[id]}</span>
      </button>
    {/each}
  </div>
{/snippet}

{#snippet swatches()}
  <div class="swatches" role="group" aria-label={M.skinTone} style:--n={SKIN_TONES.length}>
    {#each SKIN_TONES as tone, i (i)}
      <button
        class="swatch"
        aria-pressed={human.tone === i}
        style:background={tone.base}
        aria-label={t.sidebar.skinToneN(i + 1)}
        onclick={() => {
          setSkin({ tone: i });
        }}
      ></button>
    {/each}
  </div>
{/snippet}

<!-- your own hand in everything there is to wear -->
{#snippet wardrobe()}
  <div class="wardrobe" role="group" aria-label={M.accessory}>
    {#each ACCESSORIES as accessory (accessory)}
      <button
        aria-pressed={human.accessory === accessory}
        aria-label={t.accessories[accessory ?? "none"]}
        title={t.accessories[accessory ?? "none"]}
        onclick={() => {
          setSkin({ accessory });
        }}
      >
        <span><FlatHand skin={{ Human: { ...human, accessory } }} /></span>
      </button>
    {/each}
  </div>
{/snippet}

{#snippet levels(label: string, now: BotLevel, set: (level: BotLevel) => void)}
  <div class="m-seg" role="radiogroup" aria-label={label}>
    {#each BOT_LEVELS as level (level)}
      <button
        role="radio"
        aria-checked={now === level}
        onclick={() => {
          set(level);
        }}
      >
        {botLevel(level)}
      </button>
    {/each}
  </div>
{/snippet}

<div class="panels" class:below={tabsBelow}>
  {#if !tabsBelow}{@render tabs()}{/if}

  <h2>{tab === "lobby" ? M.playersN(lobby.players.length) : M.titles[tab]}</h2>
  <div class="body" data-tutorial="panel" bind:this={body}>
    {#if tab === "match"}
      {#if seats.length === 0}
        <p class="m-note">{t.game.waitingText}</p>
      {:else}
        <!-- the seat order, joined by a line, since it goes round the table -->
        <ol class="order">
          {#each seats as seat (seat.id)}
            <li class:off={seat.offline}>
              <HandDisc skin={seat.skin} size={38} />
              <span class="who">
                {seat.name}
                {#if seat.you || seat.bot || seat.offline}<small>
                    {[
                      seat.you ? M.you : "",
                      seat.bot ? botWords(seat.bot, M.bot) : "",
                      seat.offline ? M.offline : "",
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </small>{/if}
              </span>
              <span class="bar" aria-hidden="true"><i style:width="{(seat.cards / most) * 100}%"></i></span>
              <b aria-label={t.sidebar.cards(seat.cards)}>{seat.cards}</b>
            </li>
          {/each}
        </ol>
        <p class="m-note">{t.sidebar.seatNote}</p>
      {/if}
    {:else if tab === "log"}
      {#if !lobby.settings.match_log}<p class="m-note">{t.sidebar.logOff}</p>{/if}
      <div class="log">
        {#each lobby.settings.match_log ? session.log : [] as entry (entry.id)}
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
              <span class="at">{entry.at === null ? "" : `${entry.at.toFixed(1)} s`}</span>
              <span>{entry.text}</span>
              {#if entry.round}<AnomalyFlag round={entry.round} />{/if}
            </div>
          {/if}
        {/each}
      </div>
    {:else if tab === "lobby"}
      <!-- tap a player for what you can do: with yourself, and as the host with the others -->
      <ul class="m-box">
        {#each lobby.players as player (player.id)}
          {@const mine = player.id === lobby.you}
          {@const on = panel.picked === player.id}
          <li class="player" class:picked={on} class:off={!player.online}>
            <button
              class="line"
              aria-expanded={mine || host ? on : undefined}
              disabled={!mine && !host}
              onclick={() => panel.toggle(player.id)}
            >
              <HandDisc skin={player.skin} size={42} />
              <span class="who">{player.name}<small>{about(player)}</small></span>
              {#if mine || host}
                <span class="chev" class:up={on}><Icon name="chevron" size={18} stroke={2.2} /></span>
              {/if}
            </button>
            {#if on && mine}
              <div class="more">
                {@render swatches()}
                {@render wardrobe()}
                {#if panel.renaming}<MinRename current={player.name} />{:else}
                  <button class="m-btn" onclick={() => (panel.renaming = true)}>{M.rename}</button>
                {/if}
              </div>
            {:else if on && host}
              <div class="more">
                {#if player.bot}
                  {@const bot = player.bot}
                  {#if showApart(bot)}
                    {#each BOT_SKILLS as side (side)}
                      <span class="side">{M.skills[side]}</span>
                      {@render levels(
                        `${t.lobby.botLevel(player.name)}, ${M.skills[side]}`,
                        bot[side],
                        (level) => {
                          setBot(player.id, { ...bot, [side]: level });
                        },
                      )}
                    {/each}
                  {:else}
                    {@render levels(t.lobby.botLevel(player.name), bot.speed, (level) => {
                      setBot(player.id, { accuracy: level, speed: level });
                    })}
                  {/if}
                  <label class="apart">
                    <span>{M.botsApart}</span>
                    <input
                      type="checkbox"
                      class="m-switch"
                      checked={session.settings.botsApart}
                      onchange={(event) => {
                        panel.setBotsApart(event.currentTarget.checked);
                      }}
                    />
                  </label>
                {:else}
                  <button class="m-btn" onclick={() => panel.makeHost()}>{M.makeHost}</button>
                {/if}
                <button class="m-btn danger" onclick={() => panel.kick()}>{M.kick}</button>
              </div>
            {/if}
          </li>
        {/each}
        {#if host}
          <li class="player">
            <button
              class="line add"
              data-tutorial="add-bot"
              onclick={() => {
                session.addBot(panel.newBot);
              }}
            >
              <span class="plus"><Icon name="plus" size={22} stroke={2.6} /></span>{M.addBot}
            </button>
          </li>
        {/if}
      </ul>
      <div class="m-box invite"><MinInvite code={lobby.code} /></div>
      <p class="m-note">{t.sidebar.hostNote}</p>
      <MinAbout />
    {:else if tab === "settings"}
      <MinSetup {lobby} />
    {:else}
      <MinClientSettings {lobby} />
    {/if}

    <!-- the question takes the place of the two keys, in the same room -->
    <div class="leave">
      {#if panel.leaving}
        <span>{M.leaveAsk}</span>
        <button class="m-btn danger" onclick={(event) => panel.leave(event)}>{M.leaveYes}</button>
        <button class="m-btn" onclick={() => (panel.leaving = false)}>{M.leaveNo}</button>
      {:else}
        <!-- watch instead of playing, or play again from the next match -->
        <button class="m-btn wide" class:primary={watching} onclick={() => spectate.toggle(lobby)}>
          <Icon name={watching ? "play" : "eye"} size={18} />
          {watching ? M.playAgain : M.spectate}
        </button>
        <button class="m-btn danger wide" data-tutorial="leave" onclick={() => (panel.leaving = true)}>
          <Icon name="exit" size={18} />{M.leave}
        </button>
      {/if}
    </div>
  </div>

  {#if tabsBelow}{@render tabs()}{/if}
</div>

<style>
  .panels {
    display: flex;
    flex-direction: column;
    min-height: 0;
    height: 100%;
    font: 500 16px/1.3 var(--m-font);
  }
  .tabs {
    flex: none;
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    padding: 0 10px;
  }
  .tab {
    display: grid;
    justify-items: center;
    gap: 3px;
    padding: 8px 0 7px;
    border: 0;
    border-radius: 12px;
    background: none;
    color: var(--m-muted);
    font: 600 12px var(--m-font);
    cursor: pointer;
  }
  .tab[aria-selected="true"] {
    background: var(--m-raised);
    color: var(--m-text);
  }
  .below .tabs {
    padding: 6px 8px max(10px, env(safe-area-inset-bottom));
    border-top: 1.5px solid var(--m-line);
  }
  .below .tab[aria-selected="true"] {
    background: none;
    color: var(--m-accent);
  }
  .tab:focus-visible,
  .line:focus-visible,
  .swatch:focus-visible {
    outline: 2px solid var(--m-accent);
    outline-offset: -2px;
  }
  .body {
    flex: 1;
    min-height: 0;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 2px max(4px, 16px - var(--bar)) 16px 16px;
    scrollbar-gutter: stable;
    scrollbar-width: thin;
    scrollbar-color: var(--m-line) transparent;
  }
  /* it scrolls: nothing in it is squeezed to fit */
  .body > :global(*) {
    flex-shrink: 0;
  }
  h2 {
    flex: none;
    margin: 0;
    padding: 14px 16px 10px;
    font: 900 26px/1.1 var(--m-font);
    letter-spacing: -0.02em;
  }
  small {
    display: block;
    font: 500 13px/1.3 var(--m-font);
    color: var(--m-muted);
  }
  .below h2 {
    padding: 4px 70px 14px 16px;
  }
  .m-note {
    padding: 0 4px;
  }
  ol,
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .off {
    opacity: 0.6;
  }
  .who {
    flex: 1;
    min-width: 0;
    font-weight: 700;
    text-align: left;
    overflow-wrap: anywhere;
  }
  .order li {
    position: relative;
    display: grid;
    grid-template-columns: 38px minmax(0, 1.1fr) minmax(0, 1fr) 28px;
    align-items: center;
    gap: 12px;
    min-height: 56px;
  }
  .order li:not(:last-child)::before {
    content: "";
    position: absolute;
    left: 17.5px;
    top: calc(50% + 19px);
    height: calc(100% - 38px);
    width: 3px;
    background: var(--m-line);
  }
  .bar {
    height: 12px;
    border-radius: 6px;
    background: var(--m-raised);
    overflow: hidden;
  }
  .bar i {
    display: block;
    height: 100%;
    border-radius: 6px;
    background: var(--m-accent);
    transition: width 240ms;
  }
  .order b {
    text-align: right;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }
  .m-box {
    flex: none;
  }
  .player:not(:last-child) {
    border-bottom: 1.5px solid var(--box-line, var(--m-bg));
  }
  .line {
    display: flex;
    align-items: center;
    gap: 13px;
    width: 100%;
    min-height: 62px;
    padding: 6px 14px;
    border: 0;
    background: none;
    color: inherit;
    font: 700 16px/1.25 var(--m-font);
    text-align: left;
    cursor: pointer;
  }
  .line:disabled {
    cursor: default;
  }
  .chev {
    display: grid;
    color: var(--m-muted);
    transition: rotate 160ms;
  }
  .chev.up {
    rotate: 180deg;
  }
  .more {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    padding: 2px 14px 14px 69px;
  }
  .more .m-seg {
    flex: 1 1 150px;
  }
  /* a bot's accuracy and speed, each on a line of its own */
  .side {
    flex: 0 0 72px;
    font-size: 14px;
    font-weight: 600;
  }
  .side + .m-seg {
    flex-basis: calc(100% - 84px);
  }
  .apart {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex: 1 0 100%;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
  }
  .swatches {
    display: grid;
    grid-template-columns: repeat(var(--n), minmax(0, 32px));
    gap: 7px;
    width: 100%;
  }
  .wardrobe {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 7px;
    width: 100%;
  }
  .wardrobe button {
    display: grid;
    justify-items: center;
    height: 56px;
    padding: 6px 0 0;
    overflow: hidden;
    border: 0;
    border-radius: 10px;
    background: var(--m-raised);
    cursor: pointer;
  }
  .wardrobe button[aria-pressed="true"] {
    box-shadow: 0 0 0 2.5px var(--m-text);
  }
  .wardrobe span {
    width: 30px;
    height: 55px;
  }
  .swatch {
    aspect-ratio: 1;
    padding: 0;
    border: 0;
    border-radius: 50%;
    cursor: pointer;
  }
  .swatch[aria-pressed="true"] {
    box-shadow:
      0 0 0 2.5px var(--box, var(--m-surface)),
      0 0 0 5px var(--m-text);
  }
  .add {
    color: var(--m-accent);
  }
  .plus {
    display: grid;
    place-items: center;
    width: 42px;
    height: 42px;
    border-radius: 50%;
    background: var(--m-raised);
  }
  .invite {
    padding: 12px 14px;
  }
  .log {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .entry {
    display: flex;
    gap: 10px;
    font-size: 15px;
    line-height: 1.4;
  }
  .entry.round {
    margin-top: 10px;
    font-weight: 700;
  }
  .entry .at + span {
    flex: 1;
  }
  /* the flag key's colours */
  .entry {
    --key-face: var(--m-raised);
    --key-lit: color-mix(in srgb, var(--m-raised), #fff 28%);
    --key-shade: color-mix(in srgb, var(--m-raised), #000 45%);
    --key-mark: var(--m-text);
    --key-on: var(--m-danger);
  }
  .entry.error {
    color: var(--m-danger);
  }
  .at {
    flex: none;
    width: 48px;
    font-variant-numeric: tabular-nums;
    color: var(--m-muted);
  }
  /* at the foot of the panel, or after a long list */
  .leave {
    flex: none;
    display: grid;
    grid-template-columns: 1fr 1fr;
    grid-auto-rows: 48px;
    align-items: center;
    gap: 8px;
    margin-top: auto;
    padding-top: 8px;
  }
  .leave span {
    grid-column: 1 / -1;
    font-weight: 700;
    text-align: center;
  }
  .leave .wide {
    grid-column: 1 / -1;
  }
</style>
