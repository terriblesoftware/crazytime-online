<script lang="ts">
  import { session } from "$app/session.svelte";
  import { isHost, type LobbyModel } from "$model/model";
  import type { BotDifficulty } from "$protocol/generated/BotDifficulty";
  import type { HandSkin } from "$protocol/generated/HandSkin";
  import { DEFAULT_SKIN, NATURAL_TONES, SKIN_TONES, SLEEVES, handSvg } from "$theme/art/hands";
  import { t } from "$i18n/en";
  import Invite from "$ui/Invite.svelte";
  import DifficultyLeds from "$ui/DifficultyLeds.svelte";

  /**
   * The lobby, as a sidebar tab: who is here (with their hands, and a bot's difficulty on four
   * LEDs), the host's keys beside the list (bot level, make host, kick: pick a player first) and
   * adding bots, your own name and hand skin, and the invite at the bottom.
   */
  let { lobby, rename }: { lobby: LobbyModel; rename: () => void } = $props();

  const LEVELS: readonly BotDifficulty[] = ["Rookie", "Casual", "Sharp", "Ace"];
  const host = $derived(isHost(lobby));
  const me = $derived(lobby.players.find((p) => p.id === lobby.you));
  const mySkin = $derived(me?.skin ?? DEFAULT_SKIN);
  const human = $derived(mySkin === "Robot" ? { tone: 1, sleeve: 0 } : mySkin.Human);

  /** the player picked in the list, for the host's keys beside it */
  let picked: number | null = $state(null);
  const pickedPlayer = $derived(lobby.players.find((p) => p.id === picked) ?? null);
  let newBot: BotDifficulty = $state("Casual");

  function skinTo(tone: number, sleeve: number) {
    const skin: HandSkin = { Human: { tone, sleeve } };
    session.send({ SetSkin: skin });
  }
</script>

<h3 class="label">{t.sidebar.players} · {lobby.players.length}</h3>
<div class="roster" class:host>
  <!-- select someone, then use the keys beside the list (the host's) -->
  <ul class="players" role="listbox" aria-label={t.sidebar.players}>
    {#each lobby.players as player (player.id)}
      <li
        role="option"
        aria-selected={picked === player.id}
        tabindex="0"
        class:me={player.id === lobby.you}
        class:picked={picked === player.id}
        class:off={!player.online}
        onclick={() => (picked = picked === player.id ? null : player.id)}
        onkeydown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            picked = picked === player.id ? null : player.id;
          }
        }}
      >
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- generated pixel art, no user input -->
        <span class="hand" aria-hidden="true">{@html handSvg("right", player.skin)}</span>
        <span class="who">
          {player.name}
          {#if player.id === lobby.you}<em>{t.lobby.you}</em>{/if}
          {#if player.id === lobby.host}<small class="tagline star">{t.lobby.host}</small>{/if}
        </span>
        {#if player.bot}<DifficultyLeds level={player.bot} label={t.lobby.botLevel(player.name)} />{/if}
      </li>
    {/each}
  </ul>
  {#if host}
    <div class="keys" aria-label={t.lobby.hostKeys}>
      <button
        class="key"
        disabled={!pickedPlayer?.bot}
        title={t.lobby.levelHint}
        onclick={() => {
          const bot = pickedPlayer;
          if (!bot?.bot) return;
          const next = LEVELS[(LEVELS.indexOf(bot.bot) + 1) % LEVELS.length] ?? "Casual";
          session.send({ SetBotDifficulty: [bot.id, next] });
        }}
      >
        {t.lobby.level}
      </button>
      <button
        class="key"
        disabled={!pickedPlayer || pickedPlayer.bot !== null || pickedPlayer.id === lobby.you}
        title={t.sidebar.makeHost}
        onclick={() => {
          if (pickedPlayer) session.send({ TransferHost: pickedPlayer.id });
        }}
      >
        {t.lobby.hostKey}
      </button>
      <button
        class="key danger"
        disabled={!pickedPlayer || pickedPlayer.id === lobby.you}
        title={t.sidebar.kick}
        onclick={() => {
          if (pickedPlayer) session.send({ KickPlayer: pickedPlayer.id });
          picked = null;
        }}
      >
        {t.sidebar.kick}
      </button>
    </div>
  {/if}
</div>

{#if host}
  <div class="addbot">
    <span class="engrave">{t.lobby.newBot}</span>
    <DifficultyLeds level={newBot} pick={(l: BotDifficulty) => (newBot = l)} label={t.lobby.newBotLevel} />
    <button class="key" onclick={() => session.addBot(newBot)}>{t.lobby.addBot}</button>
  </div>
{/if}
<p class="note">{t.sidebar.hostNote}</p>

<h3 class="label">{t.sidebar.you}</h3>
<div class="you">
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- generated pixel art, no user input -->
  <span class="preview" aria-hidden="true">{@html handSvg("right", mySkin)}</span>
  <div class="pickers">
    <button class="pbtn small" onclick={rename}>{t.lobby.changeName}</button>
    <span class="tiny">{t.sidebar.skinTone}</span>
    <div class="swatches">
      {#each SKIN_TONES as tone, i (i)}
        <button
          class="swatch"
          class:fantasy={i === NATURAL_TONES}
          class:on={human.tone === i}
          style:background={tone.base}
          aria-label={t.sidebar.skinToneN(i + 1)}
          onclick={() => skinTo(i, human.sleeve)}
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
          onclick={() => skinTo(human.tone, i)}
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
  /* the roster: a recessed list, and the host's keys beside it */
  .roster {
    display: grid;
    grid-template-columns: 1fr;
    gap: 8px;
    margin-bottom: 10px;
  }
  .roster.host {
    grid-template-columns: 1fr auto;
  }
  .players {
    list-style: none;
    margin: 0;
    padding: 4px;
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
    gap: 7px;
    align-items: center;
    padding: 4px 6px;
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
