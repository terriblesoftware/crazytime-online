<script lang="ts">
  import { session } from "$app/session.svelte";
  import { isHost, type LobbyModel } from "$model/model";
  import type { BotSkill } from "$protocol/generated/BotSkill";
  import { DEFAULT_SKIN, NATURAL_TONES, SKIN_TONES, handSvg } from "$theme/art/hands";
  import { ACCESSORIES } from "$theme/art/accessories";
  import { t } from "$i18n/en";
  import Invite from "$ui/Invite.svelte";
  import BotSkillMark from "$ui/BotSkillMark.svelte";
  import BotSwitch from "$ui/BotSwitch.svelte";
  import { BOT_SKILLS, panel, setSkin, showApart, skinParts } from "$ui/panel.svelte";

  /**
   * The lobby, as a sidebar tab: who is here (with their hands, and a bot's level on a
   * slide switch the host can move, or its accuracy and speed on two: advanced), the host's keys beside the list (make host, kick: pick a
   * player first) and adding bots, your own name and hand skin, and the invite at the bottom.
   */
  let { lobby }: { lobby: LobbyModel } = $props();

  const host = $derived(isHost(lobby));
  const me = $derived(lobby.players.find((p) => p.id === lobby.you));
  const mySkin = $derived(me?.skin ?? DEFAULT_SKIN);
  const human = $derived(skinParts(mySkin));

  /** the next accessory, or the one before; round and round */
  function wear(step: 1 | -1): void {
    const now = ACCESSORIES.indexOf(human.accessory);
    setSkin({ accessory: ACCESSORIES.at((now + step) % ACCESSORIES.length) ?? null });
    session.sfx("click");
  }

  /** the player picked in the list, for the host's keys beside it (shared with the minimal look) */
  const picked = $derived(panel.picked);
  const keys = $derived(panel.hostKeys(lobby));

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
        class:bot={player.bot}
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
          {@const bot = session.botSkill(player.id, player.bot)}
          <span class="level">
            <BotSwitch
              skill={bot}
              name={player.name}
              pick={host ? (skill: BotSkill) => session.setBotSkill(player.id, skill) : undefined}
            />
          </span>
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
    <span class="level">
      <BotSwitch
        skill={panel.newBot}
        pick={(skill: BotSkill) => (panel.newBot = skill)}
        name={t.lobby.newBotName}
      />
    </span>
    <button class="key" data-tutorial="add-bot" onclick={() => session.addBot(panel.newBot)}>
      {t.lobby.addBot}
    </button>
    <button
      class="apart"
      role="switch"
      aria-checked={session.settings.botsApart}
      title={t.lobby.botsApartHint}
      onclick={() => {
        session.sfx("click");
        panel.setBotsApart(!session.settings.botsApart);
      }}
    >
      <i aria-hidden="true"></i>{t.lobby.botsApart}
    </button>
    <!-- what the two signs beside the switches mean, while there are two -->
    <span
      class="legend"
      class:on={lobby.players.some((p) => p.bot && showApart(p.bot)) || session.settings.botsApart}
    >
      {#each BOT_SKILLS as side (side)}<span><BotSkillMark {side} />{t.lobby.skills[side]}</span>{/each}
    </span>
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
          onclick={() => setSkin({ tone: i })}
        ></button>
      {/each}
    </div>
    <span class="tiny">{t.sidebar.accessory}</span>
    <div class="stepper" role="group" aria-label={t.sidebar.accessory}>
      <button class="back" aria-label={t.sidebar.accessoryBack} onclick={() => wear(-1)}></button>
      <output>{t.accessories[human.accessory ?? "none"]}</output>
      <button aria-label={t.sidebar.accessoryNext} onclick={() => wear(1)}></button>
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
  :global(:root.big-text) .roster {
    flex-basis: 236px;
    min-height: 236px;
    max-height: 340px;
  }
  /* the host's keys go under the list: beside it, larger names would not fit on a line */
  :global(:root.big-text) .roster.host {
    grid-template: minmax(0, 1fr) auto / 1fr;
  }
  :global(:root.big-text) .roster .keys {
    grid-template-columns: 1fr 1fr;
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
  /* a bot's level goes under its name, with room for two faders: nothing moves when they come and go */
  .players li.bot {
    grid-template: auto 36px / 20px 1fr;
    gap: 1px 5px;
  }
  .players li.bot .hand {
    grid-row: 1 / 3;
  }
  .players li.bot .level {
    display: grid;
    align-items: center;
    justify-items: start;
  }
  :global(:root.big-text) .players li.bot {
    grid-template-rows: auto 46px;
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
  :global(:root.big-text) .who {
    /* "(you)" beside the name */
    display: block;
    font-size: 16px;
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
  :global(:root.big-text) .tagline {
    font-size: 10px;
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
  :global(:root.big-text) .key {
    color: #120d1c;
    font-size: 11px;
    letter-spacing: 0;
  }
  :global(:root.strong-contrast) .key:not(:disabled, .danger) {
    background: #e9e4f6;
    color: #000;
    text-shadow: none;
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
  .key:is(:disabled, :global(.barred)) {
    filter: brightness(0.55) saturate(0.6);
    cursor: not-allowed;
  }
  /* light on dark, not dark on dark */
  :global(:root.big-text) .key:disabled {
    background: #3a334c;
    color: #aaa0c2;
    filter: none;
    text-shadow: none;
    box-shadow:
      inset 0 2px 0 #4a4163,
      0 3px 0 #1a1626;
  }
  .addbot {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 6px 10px;
    margin-bottom: 10px;
    padding: 6px 8px;
    background: #15101f;
    border: 2px solid #07050c;
    box-shadow:
      inset 2px 2px 0 #000,
      0 2px 0 #3a3150;
  }
  /* as much room as the two switches need: nothing moves when they come and go */
  .addbot .level {
    display: grid;
    align-items: center;
    justify-items: center;
    height: 38px;
  }
  :global(:root.big-text) .addbot .level {
    height: 46px;
  }
  /* (no room for it with larger words, and the key beside it says the same) */
  :global(:root.big-text) .addbot .engrave {
    display: none;
  }
  :global(:root.big-text) .addbot {
    grid-template-columns: 1fr auto;
  }
  :global(:root.big-text) .addbot .apart {
    grid-column: 1;
  }
  /* a latching key with a lamp */
  .apart {
    grid-column: 1 / 3;
    justify-self: start;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 6px 4px 5px;
    border: 2px solid #07050c;
    background: #2a2340;
    color: var(--print);
    font: 8px var(--font-pix);
    letter-spacing: 0.08em;
    box-shadow:
      inset 0 2px 0 #40365f,
      0 2px 0 #1a1626;
    cursor: pointer;
  }
  :global(:root.big-text) .apart {
    font-size: 11px;
    letter-spacing: 0;
  }
  .apart[aria-checked="true"] {
    background: #1b1630;
    color: #ece6f7;
    box-shadow: inset 0 2px 0 #07050c;
  }
  .apart i {
    width: 6px;
    height: 6px;
    background: #0b0812;
    box-shadow: 0 0 0 1px #07050c;
  }
  .apart[aria-checked="true"] i {
    background: var(--star);
    box-shadow:
      0 0 0 1px #07050c,
      0 0 6px var(--star);
  }
  .legend {
    display: grid;
    gap: 2px;
    font: 7px var(--font-pix);
    letter-spacing: 0.06em;
    color: var(--print);
    visibility: hidden;
  }
  :global(:root.big-text) .legend {
    font-size: 10px;
    letter-spacing: 0;
  }
  .legend.on {
    visibility: visible;
  }
  .legend span {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .engrave {
    font: 8px var(--font-pix);
    color: var(--print);
    letter-spacing: 0.08em;
  }
  :global(:root.big-text) .engrave {
    font-size: 11px;
    letter-spacing: 0;
  }
  .note {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
    border-left: 3px solid var(--frame);
    padding-left: 8px;
  }
  :global(:root.big-text) .note {
    font-size: 15px;
  }
  .you {
    display: grid;
    grid-template-columns: 58px 1fr;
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
    gap: 4px;
    justify-items: start;
  }
  .tiny {
    font: 8px var(--font-pix);
    color: var(--muted);
  }
  :global(:root.big-text) .tiny {
    color: var(--print);
    font-size: 11px;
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
  /* one row for however many there are; the hand beside it shows what it is */
  .stepper {
    display: grid;
    grid-template-columns: 20px 112px 20px;
    gap: 2px;
    height: 20px;
    padding: 1px;
    background: #07050c;
  }
  .stepper output {
    line-height: 20px;
    text-align: center;
    white-space: nowrap;
  }
  .stepper button {
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    background: #3f3464;
    box-shadow:
      inset 1px 1px 0 #6d5fa0,
      inset -1px -1px 0 #2a2147;
    cursor: pointer;
  }
  .stepper button::before {
    content: "";
    width: 6px;
    height: 8px;
    background: #e4def4;
    clip-path: polygon(0 0, 100% 50%, 0 100%);
  }
  .stepper .back::before {
    rotate: 180deg;
  }
  .stepper button:hover {
    background: #54468a;
  }
  .stepper button:active {
    box-shadow: inset 2px 2px 0 #2a2147;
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
