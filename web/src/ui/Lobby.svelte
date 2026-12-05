<script lang="ts">
  import { generate } from "lean-qr";
  import { session } from "$app/session.svelte";
  import { isHost, type LobbyModel } from "$model/model";
  import type { BotDifficulty } from "$protocol/generated/BotDifficulty";
  import { handSvg } from "$theme/art/hands";
  import { t } from "$i18n/en";
  import NameDialog from "$ui/NameDialog.svelte";
  import Sidebar from "$ui/Sidebar.svelte";
  import SpaceBackdrop from "$ui/SpaceBackdrop.svelte";

  let { lobby }: { lobby: LobbyModel } = $props();

  let copied = $state(false);
  let showQr = $state(false);
  let renaming = $state(false);
  let difficulty: BotDifficulty = $state("Casual");
  let qr: HTMLCanvasElement | undefined = $state();

  const host = $derived(isHost(lobby));
  const me = $derived(lobby.players.find((p) => p.id === lobby.you));
  const inviteUrl = $derived(`${location.origin}${location.pathname}#${lobby.code}`);
  const canStart = $derived(host && lobby.players.length >= 3);
  const right = handSvg("right");

  $effect(() => {
    if (!qr || !showQr) return;
    const code = generate(inviteUrl);
    const size = code.size + 4;
    qr.width = size;
    qr.height = size;
    const ctx = qr.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#f1eee6";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#1d1826";
    for (let y = 0; y < code.size; y++) {
      for (let x = 0; x < code.size; x++) if (code.get(x, y)) ctx.fillRect(x + 2, y + 2, 1, 1);
    }
  });

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      copied = true;
      setTimeout(() => (copied = false), 1600);
    } catch {
      showQr = true;
    }
  }
</script>

<div class="shell">
  <section class="main">
    <SpaceBackdrop
      seed={11}
      holes={[{ x: 0.78, y: 0.62, r: 0.16 }]}
      clocks={[
        { x: 0.05, y: 0.82, r: 0.09, angle: -0.6, sag: 0.9 },
        { x: 0.95, y: 0.12, r: 0.07, angle: 0.7, sag: 0.8 },
      ]}
    />
    <header class="head">
      <div class="codebox">
        <span class="label">{t.lobby.code}</span>
        <div class="bigcode pix" aria-label={lobby.code}>
          {#each lobby.code as ch, i (i)}<span class="flap" aria-hidden="true">{ch}</span>{/each}
        </div>
      </div>
      <div class="actions">
        <button class="pbtn small copy" onclick={copyLink}>
          {copied ? t.lobby.copied : t.lobby.copyLink}
        </button>
        <button class="pbtn small" aria-expanded={showQr} onclick={() => (showQr = !showQr)}>
          {t.lobby.qr}
        </button>
        {#if showQr}
          <div class="qr pix">
            <canvas bind:this={qr} aria-label={t.lobby.scan}></canvas>
            <span>{t.lobby.scan}</span>
          </div>
        {/if}
      </div>
    </header>

    <ul class="grid">
      {#each lobby.players as player (player.id)}
        <li class="tile pix" class:me={player.id === lobby.you} class:off={!player.online}>
          {#if player.id === lobby.host}<span class="badge host">{t.lobby.host}</span>{/if}
          {#if player.bot}<span class="badge bot">{t.lobby.bot} · {player.bot.toUpperCase()}</span>{/if}
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- generated pixel art, no user input -->
          <div class="hand">{@html right}</div>
          <div class="name">
            {player.name}{#if player.id === lobby.you}<em> {t.lobby.you}</em>{/if}
          </div>
        </li>
      {/each}
    </ul>

    <footer class="foot">
      <button class="pbtn" onclick={() => (renaming = true)}>{t.lobby.changeName}</button>
      {#if host}
        <span class="bots">
          <select class="pbtn small" bind:value={difficulty} aria-label="Bot difficulty">
            <option value="Rookie">ROOKIE</option>
            <option value="Casual">CASUAL</option>
            <option value="Sharp">SHARP</option>
            <option value="Ace">ACE</option>
          </select>
          <button class="pbtn" onclick={() => session.addBot(difficulty)}>{t.lobby.addBot}</button>
        </span>
      {/if}
      <button
        class="pbtn primary"
        disabled={!canStart}
        title={!host ? t.lobby.hostOnly : lobby.players.length < 3 ? t.lobby.needThree : ""}
        onclick={() => session.send("StartGame")}
      >
        {t.lobby.startGame}
      </button>
      <button class="pbtn" onclick={() => session.send("LeaveLobby")}>{t.lobby.leave}</button>
    </footer>
  </section>
  <Sidebar {lobby} inGame={false} />
</div>

{#if renaming && me}
  <NameDialog current={me.name} close={() => (renaming = false)} />
{/if}

<style>
  .shell {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    height: 100%;
    min-height: 0;
  }
  .main {
    position: relative;
    display: grid;
    grid-template-rows: auto 1fr auto;
    gap: 18px;
    padding: 22px 16px;
    min-height: 0;
    overflow: hidden;
  }
  .main > :not(:global(canvas)) {
    position: relative;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    gap: 14px 22px;
    align-items: center;
    justify-content: center;
  }
  .codebox {
    display: grid;
    gap: 4px;
    justify-items: center;
  }
  /* a split-flap departure board */
  .bigcode {
    display: flex;
    gap: 6px;
    padding: 14px 18px;
  }
  .flap {
    position: relative;
    width: clamp(36px, 4.4vw, 58px);
    padding: 4px 0 2px;
    text-align: center;
    font: clamp(44px, 6vw, 72px) / 1 var(--font-term);
    color: var(--gold);
    text-shadow: 0 0 10px rgb(230 195 92 / 35%);
    border-radius: 6px;
    background: linear-gradient(#2a2433 0 49%, #15111b 51% 100%);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 12%),
      inset 0 -2px 0 rgb(0 0 0 / 40%),
      0 3px 0 #07050a;
    animation: flip 520ms steps(6) backwards;
  }
  .flap:nth-child(2) {
    animation-delay: 60ms;
  }
  .flap:nth-child(3) {
    animation-delay: 120ms;
  }
  .flap:nth-child(4) {
    animation-delay: 180ms;
  }
  .flap:nth-child(5) {
    animation-delay: 240ms;
  }
  .flap:nth-child(6) {
    animation-delay: 300ms;
  }
  /* the hinge line across the middle */
  .flap::after {
    content: "";
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    height: 2px;
    background: #050307;
  }
  @keyframes flip {
    from {
      transform: rotateX(90deg);
      color: transparent;
    }
  }
  .actions {
    position: relative;
    display: flex;
    gap: 8px;
  }
  .copy {
    min-width: 19ch;
  }
  .qr {
    position: absolute;
    top: calc(100% + 8px);
    right: 0;
    z-index: 5;
    display: grid;
    gap: 6px;
    justify-items: center;
    padding: 12px;
    background: var(--face);
    color: var(--ink);
    font-size: 12px;
  }
  .qr canvas {
    width: 148px;
    height: 148px;
    image-rendering: pixelated;
  }
  .grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 12px;
    align-content: start;
    overflow: auto;
    min-height: 0;
  }
  .tile {
    position: relative;
    display: grid;
    justify-items: center;
    gap: 6px;
    padding: 22px 10px 10px;
    animation: pop 350ms cubic-bezier(0.2, 1.4, 0.4, 1);
  }
  .tile.me {
    border-color: var(--accent);
  }
  .tile.off {
    opacity: 0.5;
  }
  @keyframes pop {
    from {
      transform: scale(0.6);
      opacity: 0;
    }
  }
  .hand {
    width: 40px;
  }
  .hand :global(svg) {
    width: 100%;
    display: block;
  }
  .name {
    font: 22px var(--font-term);
    text-align: center;
    overflow-wrap: anywhere;
  }
  .name em {
    font-style: normal;
    color: var(--muted);
  }
  .badge {
    position: absolute;
    top: 8px;
    font: 9px var(--font-pix);
  }
  .badge.host {
    left: 10px;
    color: var(--gold);
  }
  .badge.bot {
    right: 10px;
    color: var(--accent);
  }
  .foot {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    justify-content: center;
  }
  .bots {
    display: flex;
    gap: 6px;
  }
  select.pbtn {
    appearance: none;
    padding-inline: 10px;
  }
</style>
