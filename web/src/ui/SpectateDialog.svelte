<script lang="ts">
  import { t } from "$i18n/en";
  import { spectate } from "$ui/panel.svelte";

  /** "Watch instead?" (classic look): giving up your seat in the running match (ui/panel.svelte.ts) */
  let keep: HTMLButtonElement | undefined = $state();
  $effect(() => {
    keep?.focus();
  });
</script>

<div
  class="back"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) spectate.cancel();
  }}
  onkeydown={(event) => {
    if (event.key === "Escape") spectate.cancel();
  }}
>
  <div
    class="dialog pix"
    role="alertdialog"
    aria-labelledby="spectate-title"
    aria-describedby="spectate-text"
  >
    <h2 class="label" id="spectate-title">{t.sidebar.spectateTitle}</h2>
    <p id="spectate-text">{t.sidebar.spectateWarning}</p>
    <div class="actions">
      <button class="pbtn" bind:this={keep} onclick={() => spectate.cancel()}>{t.sidebar.spectateNo}</button>
      <button class="pbtn danger" onclick={() => spectate.confirm()}>{t.sidebar.spectateYes}</button>
    </div>
  </div>
</div>

<style>
  .back {
    position: fixed;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: center;
    background: rgb(5 4 8 / 65%);
  }
  .dialog {
    display: grid;
    gap: 12px;
    width: min(400px, calc(100% - 32px));
    padding: 22px;
  }
  h2 {
    margin: 0;
    font-size: 14px;
  }
  p {
    margin: 0;
    line-height: 1.45;
  }
  .actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
</style>
