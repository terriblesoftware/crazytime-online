<script lang="ts">
  import { t } from "$i18n/en";
  import { InviteBox, drawInviteQr } from "$ui/invite.svelte";

  /**
   * The lobby's invite in the minimal look: the code to read out, copy link, and a QR code, behind
   * a key or always there (`open`, in the popup over the table, which then never changes size).
   */
  let { code, open = false }: { code: string; open?: boolean } = $props();

  const box = new InviteBox();
  let qr: HTMLCanvasElement | undefined = $state();

  $effect(() => {
    if (qr) drawInviteQr(qr, code, "#ffffff", "#161130");
  });
</script>

<div class="invite">
  <div class="code"><small>{t.min.code}</small><b>{code}</b></div>
  <div class="row">
    <button class="m-btn copy" onclick={() => box.copy(code)}>
      {box.copied ? t.min.copied : t.min.copyLink}
    </button>
    {#if !open}
      <button class="m-btn" aria-expanded={box.showQr} onclick={() => (box.showQr = !box.showQr)}>
        {t.lobby.qr}
      </button>
    {/if}
  </div>
  {#if open || box.showQr}
    <canvas bind:this={qr} aria-label={t.lobby.scan}></canvas>
  {/if}
</div>

<style>
  .invite {
    display: grid;
    gap: 10px;
    width: 100%;
  }
  .code {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
  }
  small {
    font: 500 14px var(--m-font);
    color: var(--m-muted);
  }
  b {
    font: 900 26px/1.1 var(--m-font);
    letter-spacing: 0.08em;
    user-select: text;
  }
  .row {
    display: flex;
    gap: 8px;
  }
  .copy {
    flex: 1;
  }
  canvas {
    justify-self: center;
    width: min(180px, 42cqmin);
    height: min(180px, 42cqmin);
    border-radius: 12px;
    image-rendering: pixelated;
  }
</style>
