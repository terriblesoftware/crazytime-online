<script lang="ts">
  import { untrack } from "svelte";
  import { session } from "$app/session.svelte";
  import { isHost, type LobbyModel } from "$model/model";
  import type { LobbySettings } from "$protocol/generated/LobbySettings";
  import { t } from "$i18n/en";
  import NameDialog from "$ui/NameDialog.svelte";

  type Tab = "match" | "log" | "lobby" | "settings" | "client";
  let { lobby, inGame }: { lobby: LobbyModel; inGame: boolean } = $props();

  let collapsed = $state(false);
  let chosen: Tab | null = $state(null);
  let menuFor: number | null = $state(null);
  let renaming = $state(false);
  let confirmLeave = $state(false);

  const tabs = $derived<Tab[]>(
    inGame ? ["match", "log", "lobby", "settings", "client"] : ["lobby", "settings", "client"],
  );
  const tab = $derived<Tab>(chosen !== null && tabs.includes(chosen) ? chosen : (tabs[0] ?? "lobby"));
  const host = $derived(isHost(lobby));
  const me = $derived(lobby.players.find((p) => p.id === lobby.you));
  const seats = $derived(lobby.game?.match?.seats ?? []);

  // ---- settings draft (seconds in the form, milliseconds on the wire)
  interface Draft {
    maxPlayers: number;
    /** empty = split the whole deck evenly */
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
  // plain (non-reactive) on purpose: it only remembers which settings object the draft came from
  let draftFrom = untrack(() => lobby.settings);
  $effect(() => {
    if (lobby.settings !== draftFrom) {
      draftFrom = lobby.settings;
      draft = toDraft(lobby.settings);
    }
  });
  const ms = (seconds: number) => Math.round(seconds * 1000);
  const optionalMs = (text: string) => (text.trim() === "" ? null : ms(Number(text)));
  function applySettings() {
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

  let logBody: HTMLElement | undefined = $state();
  $effect(() => {
    if (session.log.length > 0 && tab === "log" && logBody) logBody.scrollTop = logBody.scrollHeight;
  });

  const name = (id: number) => lobby.players.find((p) => p.id === id)?.name ?? `Player #${id + 1}`;
</script>

<aside class="side pix" class:collapsed>
  <div class="tabs" role="tablist">
    <button
      class="tab collapse"
      title={collapsed ? t.sidebar.expand : t.sidebar.collapse}
      onclick={() => (collapsed = !collapsed)}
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
    {#each tabs as id (id)}
      <button
        class="tab"
        role="tab"
        aria-selected={tab === id}
        title={t.sidebar[id]}
        onclick={() => {
          chosen = id;
          collapsed = false;
        }}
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
          {#each seats as seat, i (seat.id)}
            {@const player = lobby.players.find((p) => p.id === seat.id)}
            <li class:me={seat.id === lobby.you} class:off={player?.online === false}>
              <span class="n">{i + 1}</span>
              <span class="who">
                {name(seat.id)}
                {#if seat.id === lobby.you}<em>{t.lobby.you}</em>{/if}
                {#if player?.bot}<small class="tagline">
                    {t.lobby.bot} · {player.bot.toUpperCase()}
                  </small>{/if}
                {#if player?.online === false}<small class="tagline">{t.lobby.offline}</small>{/if}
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
          <li class={entry.kind}>
            <span class="at">{entry.at === null ? "" : `${entry.at.toFixed(1)}s`}</span>
            <span>{entry.text}</span>
          </li>
        {/each}
      </ol>
    {:else if tab === "lobby"}
      <h3 class="label">{t.sidebar.lobby} · {lobby.code}</h3>
      <p class="note">{t.sidebar.hostNote}</p>
      <ul class="players">
        {#each lobby.players as player, i (player.id)}
          <li class:me={player.id === lobby.you} class:off={!player.online}>
            <span class="n">{i + 1}</span>
            <span class="who">
              {player.name}
              {#if player.id === lobby.you}<em>{t.lobby.you}</em>{/if}
              {#if player.id === lobby.host}<small class="tagline gold">{t.lobby.host}</small>{/if}
              {#if player.bot}<small class="tagline">{t.lobby.bot} · {player.bot.toUpperCase()}</small>{/if}
            </span>
            <button
              class="kebab"
              disabled={!host || player.id === lobby.you}
              title={host ? `${t.sidebar.kick} / ${t.sidebar.makeHost}` : t.lobby.hostOnly}
              aria-expanded={menuFor === player.id}
              onclick={() => (menuFor = menuFor === player.id ? null : player.id)}
            >
              ⋯
            </button>
            {#if menuFor === player.id && host}
              <div class="menu">
                {#if !player.bot}
                  <button
                    class="pbtn small"
                    onclick={() => {
                      session.send({ TransferHost: player.id });
                      menuFor = null;
                    }}
                  >
                    {t.sidebar.makeHost}
                  </button>
                {/if}
                <button
                  class="pbtn small danger"
                  onclick={() => {
                    session.send({ KickPlayer: player.id });
                    menuFor = null;
                  }}
                >
                  {t.sidebar.kick}
                </button>
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {:else if tab === "settings"}
      <h3 class="label">{t.sidebar.lobbySettings}</h3>
      {#if !host}<p class="note">{t.sidebar.hostOnlySettings}</p>{/if}
      <form
        class="settings"
        onsubmit={(event) => {
          event.preventDefault();
          applySettings();
        }}
      >
        <fieldset disabled={!host}>
          <label>
            {t.settings.maxPlayers}<input type="number" min="3" max="12" bind:value={draft.maxPlayers} />
          </label>
          <label>
            {t.settings.cardsPerPlayer}<input
              inputmode="numeric"
              placeholder={t.settings.wholeDeck}
              title={t.settings.wholeDeckHint}
              bind:value={draft.cards}
            />
          </label>
          <label>
            {t.settings.maxPickup}
            <span class="unit">
              <input type="number" min="0" bind:value={draft.pickup} disabled={draft.pickupUnlimited} />
              <select bind:value={draft.pickupUnlimited}>
                <option value={false}>{t.settings.cards}</option>
                <option value={true}>{t.settings.unlimited}</option>
              </select>
            </span>
          </label>
          <label>{t.settings.reward}<input type="number" min="0" bind:value={draft.reward} /></label>
          <label>
            {t.settings.reaction}<span class="unit">
              <input type="number" min="0" max="10" step="0.1" bind:value={draft.reaction} /><span>
                {t.settings.seconds}
              </span>
            </span>
          </label>
          <label>
            {t.settings.timeout}<span class="unit">
              <input type="number" min="1" max="600" step="0.5" bind:value={draft.timeout} /><span>
                {t.settings.seconds}
              </span>
            </span>
          </label>
          <label>
            {t.settings.autoRound}<span class="unit">
              <input inputmode="decimal" bind:value={draft.autoRound} /><span>
                {t.settings.seconds}, {t.settings.off}
              </span>
            </span>
          </label>
          <label>
            {t.settings.autoMatch}<span class="unit">
              <input inputmode="decimal" bind:value={draft.autoMatch} /><span>
                {t.settings.seconds}, {t.settings.off}
              </span>
            </span>
          </label>
          {#if host}<button class="pbtn primary small apply" type="submit">{t.settings.apply}</button>{/if}
        </fieldset>
      </form>
    {:else}
      <h3 class="label">{t.sidebar.clientSettings}</h3>
      <div class="settings">
        <label>
          {t.settings.name}<span class="unit">
            <input value={me?.name ?? ""} disabled /><button
              class="pbtn small"
              onclick={() => (renaming = true)}
            >
              {t.settings.edit}
            </button>
          </span>
        </label>
        <label>
          {t.settings.music}<input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={session.settings.musicVolume}
            oninput={(e) => {
              session.saveSettings({ musicVolume: Number(e.currentTarget.value) });
            }}
          />
        </label>
        <label>
          {t.settings.sfx}<input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={session.settings.sfxVolume}
            onchange={() => {
              session.sfx("click");
            }}
            oninput={(e) => {
              session.saveSettings({ sfxVolume: Number(e.currentTarget.value) });
            }}
          />
        </label>
        <label>
          {t.settings.server}<input
            value={session.settings.endpoint}
            disabled
            title={t.settings.serverLocked}
          />
        </label>
      </div>
      <h3 class="label controls-title">{t.sidebar.controls}</h3>
      <div class="keys">
        {#each t.controls as [key, what] (key)}<kbd>{key}</kbd><span>{what}</span>{/each}
      </div>
    {/if}
  </div>
  {#if inGame}
    <footer class="leave">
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
  {/if}
</aside>

{#if renaming && me}
  <NameDialog current={me.name} close={() => (renaming = false)} />
{/if}

<style>
  .side {
    width: 300px;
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
    border: 2px solid #0a0710;
    border-radius: 7px;
    background: linear-gradient(#2e2642, #221b33);
    padding: 6px 2px;
    color: var(--muted);
    font: 9px var(--font-pix);
    display: grid;
    justify-items: center;
    gap: 3px;
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 12%),
      0 3px 0 #110c1b;
    transition:
      transform 60ms,
      box-shadow 60ms;
  }
  .tab.collapse {
    flex: 0 0 auto;
    padding: 6px 4px;
  }
  .tab[aria-selected="true"] {
    transform: translateY(3px);
    background: linear-gradient(#1a1427, #221b33);
    color: var(--accent);
    box-shadow: inset 0 2px 5px rgb(0 0 0 / 60%);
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
  .leave {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    padding: 8px;
    border-top: 2px solid var(--frame-lo);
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
  .tagline.gold {
    color: var(--gold);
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
    color: var(--gold);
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
  .settings input[type="range"] {
    padding: 0;
    accent-color: var(--accent);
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
  .keys {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 5px 10px;
    font-size: 13px;
  }
</style>
