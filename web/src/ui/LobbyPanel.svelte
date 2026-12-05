<script lang="ts">
  import { session } from "$app/session.svelte";
  import { isHost, type LobbyModel } from "$model/model";
  import type { BotDifficulty } from "$protocol/generated/BotDifficulty";
  import type { HandSkin } from "$protocol/generated/HandSkin";
  import { DEFAULT_SKIN, NATURAL_TONES, SKIN_TONES, SLEEVES, handSvg } from "$theme/art/hands";
  import { t } from "$i18n/en";
  import Invite from "$ui/Invite.svelte";

  /**
   * The lobby, as a sidebar tab: who is here (with their hands), the host's tools (bots and their
   * difficulty, kick, make host), your own name and hand skin, and the invite at the bottom.
   */
  let { lobby, rename }: { lobby: LobbyModel; rename: () => void } = $props();

  const LEVELS: readonly BotDifficulty[] = ["Rookie", "Casual", "Sharp", "Ace"];
  const host = $derived(isHost(lobby));
  const me = $derived(lobby.players.find((p) => p.id === lobby.you));
  const mySkin = $derived(me?.skin ?? DEFAULT_SKIN);
  const human = $derived(mySkin === "Robot" ? { tone: 1, sleeve: 0 } : mySkin.Human);

  let menuFor: number | null = $state(null);
  let newBot: BotDifficulty = $state("Casual");

  function skinTo(tone: number, sleeve: number) {
    const skin: HandSkin = { Human: { tone, sleeve } };
    session.send({ SetSkin: skin });
  }
</script>

<h3 class="label">{t.sidebar.players} · {lobby.players.length}</h3>
<ul class="players">
  {#each lobby.players as player (player.id)}
    <li class:me={player.id === lobby.you} class:off={!player.online}>
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- generated pixel art, no user input -->
      <span class="hand" aria-hidden="true">{@html handSvg("right", player.skin)}</span>
      <span class="who">
        {player.name}
        {#if player.id === lobby.you}<em>{t.lobby.you}</em>{/if}
        {#if player.id === lobby.host}<small class="tagline star">{t.lobby.host}</small>{/if}
        {#if player.bot && !host}<small class="tagline">
            {t.lobby.bot} · {player.bot.toUpperCase()}
          </small>{/if}
      </span>
      {#if player.bot && host}
        <select
          class="level"
          value={player.bot}
          aria-label={t.lobby.botLevel(player.name)}
          onchange={(e) =>
            session.send({ SetBotDifficulty: [player.id, e.currentTarget.value as BotDifficulty] })}
        >
          {#each LEVELS as level (level)}<option value={level}>{level.toUpperCase()}</option>{/each}
        </select>
      {/if}
      {#if host && player.id !== lobby.you}
        <button
          class="kebab"
          title={`${t.sidebar.kick} / ${t.sidebar.makeHost}`}
          aria-expanded={menuFor === player.id}
          onclick={() => (menuFor = menuFor === player.id ? null : player.id)}
        >
          ⋯
        </button>
      {/if}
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

{#if host}
  <div class="addbot">
    <select class="pbtn small" bind:value={newBot} aria-label={t.lobby.newBotLevel}>
      {#each LEVELS as level (level)}<option value={level}>{level.toUpperCase()}</option>{/each}
    </select>
    <button class="pbtn small" onclick={() => session.addBot(newBot)}>{t.lobby.addBot}</button>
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
  .players {
    list-style: none;
    margin: 0 0 10px;
    padding: 0;
    display: grid;
    gap: 4px;
  }
  .players li {
    position: relative;
    display: grid;
    grid-template-columns: 22px 1fr auto auto;
    gap: 8px;
    align-items: center;
    padding: 5px 8px;
    border: 2px solid transparent;
    border-radius: 0;
    background: rgb(0 0 0 / 18%);
  }
  .players li.me {
    border-color: var(--accent-strong);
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
  .level {
    font: 9px var(--font-pix);
    padding: 3px 4px;
    color: var(--fg);
    background: #0f0b18;
    border: 2px solid var(--frame);
    border-radius: 0;
  }
  .kebab {
    border: 0;
    background: none;
    color: var(--muted);
    font-size: 16px;
    padding: 0 4px;
  }
  .menu {
    position: absolute;
    right: 6px;
    top: calc(100% - 2px);
    z-index: 5;
    display: grid;
    gap: 4px;
    padding: 6px;
    border: 2px solid var(--frame);
    border-radius: 0;
    background: var(--panel-2);
  }
  .addbot {
    display: flex;
    gap: 6px;
    margin-bottom: 8px;
  }
  .addbot select {
    appearance: none;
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
