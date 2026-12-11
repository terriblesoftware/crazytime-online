<script lang="ts">
  import { generate } from "lean-qr";
  import { t } from "$i18n/en";

  /** The lobby's invite in the minimal look: the code in boxes, copy link, and a QR code. */
  let { code, compact = false }: { code: string; compact?: boolean } = $props();

  const inviteUrl = $derived(`${location.origin}${location.pathname}#${code}`);
  let copied = $state(false);
  let showQr = $state(false);
  let qr: HTMLCanvasElement | undefined = $state();

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      copied = true;
      setTimeout(() => (copied = false), 1600);
    } catch {
      showQr = true;
    }
  }

  $effect(() => {
    if (!qr || !showQr) return;
    const matrix = generate(inviteUrl);
    const size = matrix.size + 4;
    qr.width = size;
    qr.height = size;
    const ctx = qr.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#111016";
    for (let y = 0; y < matrix.size; y++) {
      for (let x = 0; x < matrix.size; x++) if (matrix.get(x, y)) ctx.fillRect(x + 2, y + 2, 1, 1);
    }
  });
</script>

<div class="invite" class:compact>
  <div class="code" aria-label={code}>
    {#each code as ch, i (i)}<span aria-hidden="true">{ch}</span>{/each}
  </div>
  <div class="row">
    <button class="m-btn copy" class:small={compact} onclick={copyLink}>
      {copied ? t.lobby.copied : compact ? t.min.copyLink : t.lobby.copyLink}
    </button>
    <button class="m-btn" class:small={compact} aria-expanded={showQr} onclick={() => (showQr = !showQr)}>
      {t.lobby.qr}
    </button>
  </div>
  {#if showQr}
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
  .compact .code {
    gap: 3px;
  }
  .compact .row {
    gap: 5px;
  }
  .compact .code span {
    width: clamp(18px, 5.4cqmin, 26px);
    height: clamp(25px, 7.4cqmin, 34px);
    border-radius: 7px;
    font-size: clamp(12px, 3.6cqmin, 16px);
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
