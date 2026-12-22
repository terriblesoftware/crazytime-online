<script lang="ts">
  import { t } from "$i18n/en";
  import OneOf from "$ui/OneOf.svelte";
  import { InviteBox, drawInviteQr } from "$ui/invite.svelte";

  /**
   * The lobby's invite: the code on split-flap tiles, a copy-link button and a QR code. Shown in
   * the Lobby tab and in the next-match box, so people can be invited before a match starts. The QR
   * code comes up over what is there, so nothing moves for it.
   */
  let { code, centred = false }: { code: string; centred?: boolean } = $props();

  const box = new InviteBox();
  let qr: HTMLCanvasElement | undefined = $state();

  $effect(() => {
    if (qr && box.showQr) drawInviteQr(qr, code, "#f1eee6", "#1d1826");
  });
</script>

<div class="invite" class:centred>
  <div class="code" aria-label={code}>
    {#each code as ch, i (i)}<span class="flap" aria-hidden="true">{ch}</span>{/each}
  </div>
  <div class="row">
    <button class="pbtn small copy" onclick={() => box.copy(code)}>
      <OneOf text={box.copied ? t.lobby.copied : t.lobby.copyLink} room={[t.lobby.copyLink]} />
    </button>
    <button class="pbtn small" aria-expanded={box.showQr} onclick={() => (box.showQr = !box.showQr)}>
      {t.lobby.qr}
    </button>
  </div>
  {#if box.showQr}
    <div class="qr">
      <canvas bind:this={qr} aria-label={t.lobby.scan}></canvas>
      <span>{t.lobby.scan}</span>
      <button class="pbtn small" onclick={() => (box.showQr = false)}>{t.lobby.closeQr}</button>
    </div>
  {/if}
</div>

<style>
  .invite {
    display: grid;
    gap: 8px;
    justify-items: start;
  }
  .code {
    display: flex;
    gap: 3px;
  }
  .flap {
    position: relative;
    width: 26px;
    text-align: center;
    font: 30px / 1.1 var(--font-term);
    color: var(--star);
    border-radius: 0;
    background: linear-gradient(#2a2433 0 50%, #15111b 50% 100%);
    box-shadow: 0 2px 0 #07050a;
  }
  .flap::after {
    content: "";
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    height: 1px;
    background: #050307;
  }
  .row {
    display: flex;
    gap: 6px;
  }
  .invite:not(.centred) {
    position: relative;
    width: 100%;
  }
  /* over the invite and what is above it; in the next-match box, over the whole box */
  .qr {
    position: absolute;
    z-index: 3;
    inset: auto 0 0;
    display: grid;
    grid-template: 1fr auto / auto 1fr;
    gap: 8px 12px;
    align-items: center;
    padding: 10px;
    border-radius: 0;
    background: var(--face);
    color: var(--ink);
    font-size: 12px;
  }
  .qr span {
    align-self: end;
  }
  .qr .pbtn {
    justify-self: start;
  }
  .centred .qr {
    inset: 6px;
    grid-template-columns: 1fr 1fr;
    grid-template-rows: 1fr 1fr;
    justify-items: start;
    font-size: 15px;
  }
  .centred .qr .pbtn {
    align-self: start;
  }
  .centred .qr canvas {
    justify-self: end;
    height: 100%;
    width: auto;
    aspect-ratio: 1;
    min-height: 0;
  }
  .qr canvas {
    grid-row: 1 / -1;
    width: 148px;
    height: 148px;
    image-rendering: pixelated;
  }
  .centred {
    justify-items: center;
  }
</style>
