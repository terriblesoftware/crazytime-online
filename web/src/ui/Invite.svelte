<script lang="ts">
  import { t } from "$i18n/en";
  import { copyInvite, drawInviteQr } from "$ui/invite";

  /**
   * The lobby's invite: the code on split-flap tiles, a copy-link button and a QR code. Shown in
   * the Lobby tab and in the next-match box, so people can be invited before a match starts.
   */
  let { code, centred = false }: { code: string; centred?: boolean } = $props();

  let copied = $state(false);
  let showQr = $state(false);
  let qr: HTMLCanvasElement | undefined = $state();

  async function copyLink() {
    if (await copyInvite(code)) {
      copied = true;
      setTimeout(() => (copied = false), 1600);
    } else showQr = true;
  }

  $effect(() => {
    if (qr && showQr) drawInviteQr(qr, code, "#f1eee6", "#1d1826");
  });
</script>

<div class="invite" class:centred>
  <div class="code" aria-label={code}>
    {#each code as ch, i (i)}<span class="flap" aria-hidden="true">{ch}</span>{/each}
  </div>
  <div class="row">
    <button class="pbtn small copy" onclick={copyLink}>{copied ? t.lobby.copied : t.lobby.copyLink}</button>
    <button class="pbtn small" aria-expanded={showQr} onclick={() => (showQr = !showQr)}>{t.lobby.qr}</button>
  </div>
  {#if showQr}
    <div class="qr">
      <canvas bind:this={qr} aria-label={t.lobby.scan}></canvas>
      <span>{t.lobby.scan}</span>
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
  .copy {
    min-width: 17ch;
  }
  .qr {
    display: grid;
    gap: 6px;
    justify-items: center;
    padding: 10px;
    border-radius: 0;
    background: var(--face);
    color: var(--ink);
    font-size: 12px;
  }
  .qr canvas {
    width: 148px;
    height: 148px;
    image-rendering: pixelated;
  }
  .centred {
    justify-items: center;
  }
</style>
