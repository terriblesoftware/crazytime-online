<script lang="ts">
  import { t } from "$i18n/en";
  import { InviteBox, drawInviteQr } from "$ui/invite.svelte";

  /** The lobby's invite in the minimal look: the code in boxes, copy link, and a QR code. */
  let { code }: { code: string } = $props();

  const box = new InviteBox();
  let qr: HTMLCanvasElement | undefined = $state();

  $effect(() => {
    if (qr && box.showQr) drawInviteQr(qr, code, "#ffffff", "#111016");
  });
</script>

<div class="invite">
  <div class="code" aria-label={code}>
    {#each code as ch, i (i)}<span aria-hidden="true">{ch}</span>{/each}
  </div>
  <div class="row">
    <button class="m-btn copy" onclick={() => box.copy(code)}>
      {box.copied ? t.lobby.copied : t.lobby.copyLink}
    </button>
    <button class="m-btn" aria-expanded={box.showQr} onclick={() => (box.showQr = !box.showQr)}>
      {t.lobby.qr}
    </button>
  </div>
  {#if box.showQr}
    <div class="qr">
      <canvas bind:this={qr} aria-label={t.lobby.scan}></canvas>
      <span class="m-note">{t.lobby.scan}</span>
    </div>
  {/if}
</div>

<style>
  .invite {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    width: 100%;
  }
  .code {
    display: flex;
    gap: 6px;
  }
  .code span {
    display: grid;
    place-items: center;
    width: 40px;
    height: 48px;
    border-radius: 12px;
    background: var(--m-raised);
    font: 700 22px var(--m-mono);
  }
  .row {
    display: flex;
    gap: 8px;
    width: 100%;
  }
  .copy {
    flex: 1;
    text-transform: none;
  }
  .qr {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
  }
  canvas {
    width: 180px;
    height: 180px;
    border-radius: 12px;
    image-rendering: pixelated;
  }
</style>
