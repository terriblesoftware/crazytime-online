<script lang="ts">
  import type { MinTab } from "$ui/minimal/plain";
  import { untrack } from "svelte";
  import { session } from "$app/session.svelte";
  import { isHost, playerName, type LobbyModel } from "$model/model";
  import type { BotDifficulty } from "$protocol/generated/BotDifficulty";
  import type { HandSkin } from "$protocol/generated/HandSkin";
  import type { LobbySettings } from "$protocol/generated/LobbySettings";
  import { DEFAULT_SKIN, SKIN_TONES, SLEEVES } from "$theme/art/hands";
  import { t } from "$i18n/en";
  import ErrorTrace from "$ui/ErrorTrace.svelte";
  import FlatHand from "$ui/minimal/FlatHand.svelte";
  import Icon, { type IconName } from "$ui/minimal/Icon.svelte";
  import MinInvite from "$ui/minimal/MinInvite.svelte";
  import MinClientSettings from "$ui/minimal/MinClientSettings.svelte";

  /**
   * The menu's tabs in the minimal look, the same five as the classic sidebar: the match's seat
   * order, the log (with every mistake's traceback), the lobby (players, bots, invite, your name
   * and hands), the lobby's settings (host) and this device's settings. A column beside the table
   * on wide screens, a full sheet on phones.
   */
  let { lobby, tab = $bindable() }: { lobby: LobbyModel; tab: MinTab } = $props();

  const TABS: readonly { id: MinTab; icon: IconName }[] = [
    { id: "match", icon: "clock" },
    { id: "log", icon: "list" },
    { id: "lobby", icon: "people" },
    { id: "settings", icon: "sliders" },
    { id: "client", icon: "phone" },
  ];
  const LEVELS: readonly BotDifficulty[] = ["Rookie", "Casual", "Sharp", "Ace"];
  const M = t.min;

  const host = $derived(isHost(lobby));
  const me = $derived(lobby.players.find((p) => p.id === lobby.you));
  const mySkin = $derived(me?.skin ?? DEFAULT_SKIN);
  const human = $derived(mySkin === "Robot" ? { tone: 1, sleeve: 0 } : mySkin.Human);
  const seats = $derived(lobby.game?.match?.seats ?? []);
  const name = (id: number) => playerName(lobby, id);

  let newBot: BotDifficulty = $state("Casual");
  let renaming = $state(false);
  let newName = $state("");
  let confirmLeave = $state(false);

  function skinTo(tone: number, sleeve: number) {
    const skin: HandSkin = { Human: { tone, sleeve } };
    session.send({ SetSkin: skin });
  }
  function rename(event: SubmitEvent) {
    event.preventDefault();
    const trimmed = newName.trim();
    if (trimmed.length === 0 || trimmed.length > 20) return;
    session.rename(trimmed);
    renaming = false;
  }

  // ---- the lobby's settings, as a draft (seconds in the form, milliseconds on the wire)
  interface Draft {
    maxPlayers: number;
    cards: string;
    pickupUnlimited: boolean;
    pickup: number;
    reward: number;
    reaction: number;
    timeout: number;
    autoRound: string;
    autoMatch: string;
  }
  function toDraft(s: LobbySettings): Draft {
    const pickup = s.max_cards_picked_up_when_losing;
    return {
      maxPlayers: s.max_players,
      cards: s.n_cards_per_player === null ? "" : String(s.n_cards_per_player),
      pickupUnlimited: pickup === "Unlimited",
      pickup: pickup === "Unlimited" ? 5 : pickup.Finite,
      reward: s.cards_removed_at_correct_error_report,
      reaction: s.expected_error_reaction_time / 1000,
      timeout: s.action_timeout_rate / 1000,
      autoRound: s.auto_start_round === null ? "" : String(s.auto_start_round / 1000),
      autoMatch: s.auto_start_match === null ? "" : String(s.auto_start_match / 1000),
    };
  }
  let draft: Draft = $state(toDraft(untrack(() => lobby.settings)));
  // plain on purpose: only remembers which settings the draft came from
  let draftFrom = untrack(() => lobby.settings);
  $effect(() => {
    if (lobby.settings !== draftFrom) {
      draftFrom = lobby.settings;
      draft = toDraft(lobby.settings);
    }
  });
  const ms = (seconds: number) => Math.round(seconds * 1000);
  const optionalMs = (text: string) => (text.trim() === "" ? null : ms(Number(text)));
  function applySettings(event: SubmitEvent) {
    event.preventDefault();
    session.send({
      SetSettings: {
        max_players: draft.maxPlayers,
        n_cards_per_player: draft.cards.trim() === "" ? null : Math.max(1, Math.round(Number(draft.cards))),
        max_cards_picked_up_when_losing: draft.pickupUnlimited ? "Unlimited" : { Finite: draft.pickup },
        cards_removed_at_correct_error_report: draft.reward,
        expected_error_reaction_time: ms(draft.reaction),
        action_timeout_rate: ms(draft.timeout),
        auto_start_round: optionalMs(draft.autoRound),
        auto_start_match: optionalMs(draft.autoMatch),
      },
    });
  }

  let body: HTMLElement | undefined = $state();
  $effect(() => {
    if (session.log.length > 0 && tab === "log" && body) body.scrollTop = body.scrollHeight;
  });
</script>

<div class="panels">
  <div class="tabs" role="tablist">
    {#each TABS as { id, icon } (id)}
      <button
        class="tab"
        role="tab"
        aria-selected={tab === id}
        onclick={() => {
          tab = id;
          session.sfx("click");
        }}
      >
        <Icon name={icon} size={20} /><span>{t.sidebar[id]}</span>
      </button>
    {/each}
  </div>

  <div class="body" bind:this={body}>
    {#if tab === "match"}
      <div class="m-group list">
        <span class="m-label">{M.seatOrder}</span>
        {#if seats.length === 0}
          <p class="m-note">{t.game.waitingTitle}</p>
        {:else}
          <ol>
            {#each seats as seat, i (seat.id)}
              {@const player = lobby.players.find((p) => p.id === seat.id)}
              <li class:off={player?.online === false}>
                <span class="n">{i + 1}</span>
                <span class="avatar"><FlatHand skin={player?.skin} /></span>
                <span class="who">
                  {name(seat.id)}
                  {#if seat.id === lobby.you}<span class="tag accent">{M.you}</span>{/if}
                  {#if player?.online === false}<span class="tag">{t.lobby.offline}</span>{/if}
                </span>
                <span class="cards">{M.cards(seat.hidden)}</span>
              </li>
            {/each}
          </ol>
          <p class="m-note">{t.sidebar.seatNote}</p>
        {/if}
      </div>
    {:else if tab === "log"}
      <div class="m-group log">
        {#if session.log.length === 0}<p class="m-note">{t.game.waitingTitle}</p>{/if}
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
      <div class="m-group list">
        <span class="m-label">{M.players(lobby.players.length)}</span>
        <ul>
          {#each lobby.players as player (player.id)}
            {@const level = player.bot ? LEVELS.indexOf(player.bot) : -1}
            <li class:off={!player.online}>
              <span class="avatar"><FlatHand skin={player.skin} /></span>
              <span class="who">
                {player.name}
                {#if player.id === lobby.you}<span class="tag accent">{M.you}</span>{/if}
                {#if player.id === lobby.host}<span class="tag">{t.lobby.host}</span>{/if}
                {#if player.bot}<span class="tag">{t.lobby.bot}</span>{/if}
              </span>
              {#if player.bot}
                <div class="m-seg levels" role="radiogroup" aria-label={M.difficulty(player.name)}>
                  {#each LEVELS as l, i (l)}
                    <button
                      role="radio"
                      aria-checked={i === level}
                      disabled={!host}
                      onclick={() => session.send({ SetBotDifficulty: [player.id, l] })}
                    >
                      {i + 1}
                    </button>
                  {/each}
                </div>
              {/if}
              {#if host && player.id !== lobby.you}
                {#if !player.bot}
                  <button class="m-btn small" onclick={() => session.send({ TransferHost: player.id })}>
                    {M.makeHost}
                  </button>
                {/if}
                <button class="m-btn small danger" onclick={() => session.send({ KickPlayer: player.id })}>
                  {M.kick}
                </button>
              {/if}
            </li>
          {/each}
        </ul>
        <p class="m-note">{t.sidebar.hostNote}</p>
      </div>
      {#if host}
        <div class="m-group">
          <span class="m-label">{M.newBot}</span>
          <div class="addbot">
            <div class="m-seg" role="radiogroup" aria-label={t.lobby.newBotLevel}>
              {#each LEVELS as l, i (l)}
                <button role="radio" aria-checked={newBot === l} onclick={() => (newBot = l)}>{i + 1}</button>
              {/each}
            </div>
            <button class="m-btn primary" onclick={() => session.addBot(newBot)}>{M.addBot}</button>
          </div>
        </div>
      {/if}
      <div class="m-group">
        <span class="m-label">{t.sidebar.invite}</span>
        <MinInvite code={lobby.code} />
      </div>
      <div class="m-group">
        <span class="m-label">{M.you}</span>
        {#if renaming}
          <form class="rename" onsubmit={rename}>
            <!-- svelte-ignore a11y_autofocus -->
            <input class="m-field" bind:value={newName} maxlength="20" aria-label={t.name.title} autofocus />
            <button class="m-btn primary" type="submit" disabled={newName.trim().length === 0}>
              {M.save}
            </button>
            <button class="m-btn" type="button" onclick={() => (renaming = false)}>{M.cancel}</button>
          </form>
        {:else}
          <div class="me">
            <span class="avatar big"><FlatHand skin={mySkin} /></span>
            <span class="myname">{me?.name ?? ""}</span>
            <button
              class="m-btn small"
              onclick={() => {
                newName = me?.name ?? "";
                renaming = true;
              }}
            >
              {M.rename}
            </button>
          </div>
        {/if}
        <span class="m-label small">{t.sidebar.skinTone}</span>
        <div class="swatches">
          {#each SKIN_TONES as tone, i (i)}
            <button
              class="swatch"
              aria-pressed={human.tone === i}
              style:background={tone.base}
              aria-label={t.sidebar.skinToneN(i + 1)}
              onclick={() => skinTo(i, human.sleeve)}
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
              onclick={() => skinTo(human.tone, i)}
            ></button>
          {/each}
        </div>
      </div>
    {:else if tab === "settings"}
      <form class="m-group settings" onsubmit={applySettings}>
        <span class="m-label">{t.sidebar.lobbySettings}</span>
        {#if !host}<p class="m-note">{t.sidebar.hostOnlySettings}</p>{/if}
        {#if host && (lobby.game?.rules.length ?? 0) > 2}
          <button class="m-btn small danger" type="button" onclick={() => session.send("ResetRules")}>
            {t.sidebar.resetRules}
          </button>
        {/if}
        <fieldset disabled={!host}>
          <label>
            <span>{t.settings.maxPlayers}</span><input
              class="m-field"
              type="number"
              min="3"
              max="12"
              bind:value={draft.maxPlayers}
            />
          </label>
          <label>
            <span>{t.settings.cardsPerPlayer}</span><input
              class="m-field"
              inputmode="numeric"
              placeholder={t.settings.wholeDeck}
              bind:value={draft.cards}
            />
          </label>
          <label>
            <span>{t.settings.maxPickup}</span>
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
          </label>
          <label>
            <span>{t.settings.reward}</span><input
              class="m-field"
              type="number"
              min="0"
              bind:value={draft.reward}
            />
          </label>
          <label>
            <span>{t.settings.reaction} ({t.settings.seconds})</span><input
              class="m-field"
              type="number"
              min="0"
              max="10"
              step="0.1"
              bind:value={draft.reaction}
            />
          </label>
          <label>
            <span>{t.settings.timeout} ({t.settings.seconds})</span><input
              class="m-field"
              type="number"
              min="1"
              max="600"
              step="0.5"
              bind:value={draft.timeout}
            />
          </label>
          <label>
            <span>{t.settings.autoRound} ({t.settings.seconds}, {t.settings.off})</span><input
              class="m-field"
              inputmode="decimal"
              bind:value={draft.autoRound}
            />
          </label>
          <label>
            <span>{t.settings.autoMatch} ({t.settings.seconds}, {t.settings.off})</span><input
              class="m-field"
              inputmode="decimal"
              bind:value={draft.autoMatch}
            />
          </label>
          {#if host}<button class="m-btn primary" type="submit">{M.apply}</button>{/if}
        </fieldset>
      </form>
    {:else}
      <MinClientSettings inLobby={true} />
    {/if}

    <div class="leave">
      {#if confirmLeave}
        <span>{M.leaveAsk}</span>
        <button class="m-btn danger" onclick={() => session.send("LeaveLobby")}>{t.sidebar.leaveYes}</button>
        <button class="m-btn" onclick={() => (confirmLeave = false)}>{t.sidebar.leaveNo}</button>
      {:else}
        <button class="m-btn danger wide" onclick={() => (confirmLeave = true)}>
          <Icon name="exit" size={18} />{M.leave}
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
  .list ol,
  .list ul {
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
    flex-wrap: wrap;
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
    min-width: 90px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-weight: 600;
  }
  .cards {
    font-size: 13px;
    color: var(--m-muted);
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
    width: 28px;
    min-height: 26px;
    font-size: 12px;
  }
  .addbot {
    display: flex;
    gap: 8px;
  }
  .addbot .m-seg {
    flex: 1;
  }
  .me {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .myname {
    flex: 1;
    font-size: 16px;
    font-weight: 600;
  }
  .rename {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .rename input {
    flex: 1;
    min-width: 140px;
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
  .trace :global(pre) {
    font: 12.5px/1.4 var(--m-mono);
    white-space: pre-wrap;
    border-radius: 8px;
    background: var(--m-bg);
    color: var(--m-text);
  }
  .trace :global(.trace) {
    margin: 4px 0;
    border: 0;
    border-radius: 14px;
    background: var(--m-raised);
    font-family: var(--m-font);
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
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    font-size: 14px;
  }
  .settings label > input,
  .pair {
    width: 120px;
    flex: none;
  }
  .pair {
    display: flex;
    gap: 6px;
    width: 170px;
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
  .leave span {
    flex: 1;
    font-weight: 600;
  }
  .wide {
    flex: 1;
  }
</style>
