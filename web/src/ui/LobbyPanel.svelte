<script lang="ts">
  import { session } from "$app/session.svelte";
  import { isHost, type LobbyModel } from "$model/model";
  import type { BotDifficulty } from "$protocol/generated/BotDifficulty";
  import { DEFAULT_SKIN, NATURAL_TONES, SKIN_TONES, SLEEVES, handSvg } from "$theme/art/hands";
  import { t } from "$i18n/en";
  import Invite from "$ui/Invite.svelte";
  import DifficultySwitch from "$ui/DifficultySwitch.svelte";
  import { panel, setSkin, skinParts } from "$ui/panel.svelte";

  /**
   * The lobby, as a sidebar tab: who is here (with their hands, and a bot's difficulty on a 1-4
   * slide switch the host can move), the host's keys beside the list (make host, kick: pick a
   * player first) and adding bots, your own name and hand skin, and the invite at the bottom.
   */
  let { lobby }: { lobby: LobbyModel } = $props();

  const host = $derived(isHost(lobby));
  const me = $derived(lobby.players.find((p) => p.id === lobby.you));
  const mySkin = $derived(me?.skin ?? DEFAULT_SKIN);
  const human = $derived(skinParts(mySkin));

  /** the player picked in the list, for the host's keys beside it (shared with the minimal look) */
  const picked = $derived(panel.picked);
  const keys = $derived(panel.hostKeys(lobby));
  let newBot: BotDifficulty = $state("Level2");

  // the list keeps its size and scrolls: whoever comes in is brought into sight
  let list: HTMLElement | undefined = $state();
  let shown = 0;
  $effect(() => {
    const count = lobby.players.length;
    if (list && shown > 0 && count > shown) list.scrollTop = list.scrollHeight;
    shown = count;
  });
</script>

<h3 class="label">{t.sidebar.players} · {lobby.players.length}</h3>
<div class="roster" class:host>
  <!-- select someone, then use the keys beside the list (the host's) -->
  <ul class="players" role="listbox" aria-label={t.sidebar.players} bind:this={list}>
    {#each lobby.players as player (player.id)}
      <li
        role="option"
        aria-selected={picked === player.id}
        tabindex="0"
        class:me={player.id === lobby.you}
        class:picked={picked === player.id}
        class:off={!player.online}
        onclick={() => panel.toggle(player.id)}
        onkeydown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            panel.toggle(player.id);
          }
        }}
      >
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- generated pixel art, no user input -->
        <span class="hand" aria-hidden="true">{@html handSvg("right", player.skin)}</span>
        <span class="who">
          {player.name}
          {#if player.id === lobby.you}<em>{t.lobby.you}</em>{/if}
          <!-- the tags share one line, so a row never grows taller -->
          {#if player.id === lobby.host || player.spectating}
            <span class="tags">
              {#if player.id === lobby.host}<small class="tagline star">{t.lobby.host}</small>{/if}
              {#if player.spectating}<small class="tagline">{t.lobby.watching}</small>{/if}
            </span>
          {/if}
        </span>
        {#if player.bot}
          {@const bot = player.bot}
          <DifficultySwitch
            level={bot}
            label={t.lobby.botLevel(player.name)}
            pick={host ? (l: BotDifficulty) => session.send({ SetBotDifficulty: [player.id, l] }) : undefined}
          />
        {/if}
      </li>
    {/each}
  </ul>
  {#if host}
    <div class="keys" aria-label={t.lobby.hostKeys}>
      <button
        class="key"
        disabled={!keys.canMakeHost}
        title={t.sidebar.makeHost}
        onclick={() => panel.makeHost()}
      >
        {t.lobby.hostKey}
      </button>
      <button class="key danger" disabled={!keys.canKick} title={t.sidebar.kick} onclick={() => panel.kick()}>
        {t.sidebar.kick}
      </button>
    </div>
  {/if}
</div>

{#if host}
  <div class="addbot">
    <span class="engrave">{t.lobby.newBot}</span>
    <DifficultySwitch level={newBot} pick={(l: BotDifficulty) => (newBot = l)} label={t.lobby.newBotLevel} />
    <button class="key" onclick={() => session.addBot(newBot)}>{t.lobby.addBot}</button>
  </div>
{/if}
<p class="note">{t.sidebar.hostNote}</p>

<h3 class="label">{t.sidebar.you}</h3>
<div class="you">
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- generated pixel art, no user input -->
  <span class="preview" aria-hidden="true">{@html handSvg("right", mySkin)}</span>
  <div class="pickers">
    <button class="pbtn small" onclick={() => (panel.renaming = true)}>{t.lobby.changeName}</button>
    <span class="tiny">{t.sidebar.skinTone}</span>
    <div class="swatches">
      {#each SKIN_TONES as tone, i (i)}
        <button
          class="swatch"
          class:fantasy={i === NATURAL_TONES}
          class:on={human.tone === i}
          style:background={tone.base}
          aria-label={t.sidebar.skinToneN(i + 1)}
          onclick={() => setSkin(i, human.sleeve)}
        ></button>
      {/each}
    </div>
    <span class="tiny">{t.sidebar.sleeve}</span>
    <div class="swatches">
      {#each SLEEVES as sleeve, i (i)}
        <button
          class="swatch"
          class:on={human.sleeve === i}
          style:background={sleeve.cuff}
          aria-label={t.sidebar.sleeveN(i + 1)}
          onclick={() => setSkin(human.tone, i)}
        ></button>
      {/each}
    </div>
  </div>
</div>

<h3 class="label">{t.sidebar.invite}</h3>
<Invite code={lobby.code} />

<style>
  h3 {
    margin: 14px 0 8px;
  }
  h3:first-child {
    margin-top: 0;
  }
  /* the roster: a recessed list, and the host's keys beside it. Its height is the screen's doing and
     never the number of players': three and the edge of a fourth, up to five where there is room */
  .roster {
    flex: 1 0 192px;
    min-height: 192px;
    max-height: 302px;
    display: grid;
    grid-template: minmax(0, 1fr) / 1fr;
    gap: 8px;
    margin-bottom: 10px;
  }
  .roster.host {
    grid-template-columns: 1fr auto;
  }
  .players {
    list-style: none;
    margin: 0;
    /* (a scrollbar's room is part of the padding) */
    padding: 4px max(0px, 4px - var(--bar)) 4px 4px;
    overflow: auto;
    scrollbar-width: thin;
    scrollbar-color: #5d5284 transparent;
    scrollbar-gutter: stable;
    display: grid;
    gap: 3px;
    align-content: start;
    background: #0d0a15;
    border: 2px solid #07050c;
    box-shadow:
      inset 2px 2px 0 #000,
      0 2px 0 #3a3150;
  }
  .players li {
    display: grid;
    grid-template-columns: 20px 1fr auto;
    gap: 5px;
    align-items: center;
    padding: 4px 3px 4px 6px;
    border: 2px solid transparent;
    background: rgb(255 255 255 / 3%);
    cursor: pointer;
  }
  .players li:hover {
    background: rgb(255 255 255 / 7%);
  }
  .players li.me {
    border-left-color: var(--accent-strong);
  }
  .players li.picked {
    border-color: var(--star);
    background: rgb(140 232 255 / 8%);
  }
  .players li.off {
    opacity: 0.5;
  }
  .hand :global(svg),
  .preview :global(svg) {
    display: block;
    width: 100%;
  }
  .who {
    display: grid;
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: 13px;
  }
  .who em {
    font-style: normal;
    color: var(--muted);
  }
  .tags {
    display: flex;
    gap: 8px;
    white-space: nowrap;
  }
  .tagline {
    font: 8px var(--font-pix);
    color: var(--muted);
  }
  .tagline.star {
    color: var(--star);
  }
  /* chunky panel keys with engraved labels; greyed when they do not apply to the pick */
  .keys {
    display: grid;
    gap: 6px;
    align-content: start;
  }
  .key {
    min-width: 62px;
    padding: 6px 6px 5px;
    border: 2px solid #07050c;
    background: var(--noise), #8c86a0;
    background-blend-mode: overlay, normal;
    color: #241d30;
    font: 700 8px var(--font-pix);
    letter-spacing: 0.1em;
    text-shadow: 0 1px 0 rgb(255 255 255 / 45%);
    box-shadow:
      inset 0 2px 0 #c9c3d4,
      inset 0 -2px 0 #4a4556,
      0 3px 0 #1a1626;
    cursor: pointer;
  }
  .key:active:not(:disabled) {
    transform: translateY(2px);
    box-shadow:
      inset 0 2px 0 #4a4556,
      0 1px 0 #1a1626;
  }
  .key.danger:not(:disabled) {
    background: var(--noise), #c4473c;
    color: #2a0806;
    text-shadow: 0 1px 0 rgb(255 255 255 / 35%);
    box-shadow:
      inset 0 2px 0 #f08a80,
      inset 0 -2px 0 #6e140d,
      0 3px 0 #2a0806;
  }
  .key:disabled {
    filter: brightness(0.55) saturate(0.6);
    cursor: not-allowed;
  }
  .addbot {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 10px;
    padding: 6px 8px;
    background: #15101f;
    border: 2px solid #07050c;
    box-shadow:
      inset 2px 2px 0 #000,
      0 2px 0 #3a3150;
  }
  .addbot .key {
    margin-left: auto;
  }
  .engrave {
    font: 8px var(--font-pix);
    color: #8d83a8;
    letter-spacing: 0.08em;
  }
  .note {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
    border-left: 3px solid var(--frame);
    padding-left: 8px;
  }
  .you {
    display: grid;
    grid-template-columns: 52px 1fr;
    gap: 12px;
    align-items: start;
  }
  .preview {
    padding: 6px;
    border-radius: 0;
    background: #0b0812;
    border: 3px solid #07050c;
    box-shadow: inset 0 3px 0 #000;
  }
  .pickers {
    display: grid;
    gap: 6px;
    justify-items: start;
  }
  .tiny {
    font: 8px var(--font-pix);
    color: var(--muted);
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .swatch {
    width: 18px;
    height: 18px;
    padding: 0;
    border: 3px solid #07050c;
    box-shadow: inset 3px 3px 0 rgb(255 255 255 / 30%);
    cursor: pointer;
  }
  /* a little gap between the natural tones and the fantasy ones */
  .swatch.fantasy {
    margin-left: 6px;
  }
  .swatch.on {
    outline: 2px solid var(--star);
    outline-offset: 1px;
  }
</style>
