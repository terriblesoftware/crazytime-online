<script lang="ts">
  import { t } from "$i18n/en";
  import { spectate } from "$ui/panel.svelte";

  /** "Watch instead?" (minimal look): giving up your seat in the running match (ui/panel.svelte.ts) */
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
  <div class="dialog" role="alertdialog" aria-labelledby="spectate-title" aria-describedby="spectate-text">
    <h2 id="spectate-title">{t.sidebar.spectateTitle}</h2>
    <p id="spectate-text">{t.sidebar.spectateWarning}</p>
    <div class="actions">
      <button class="m-btn" bind:this={keep} onclick={() => spectate.cancel()}>{t.sidebar.spectateNo}</button>
      <button class="m-btn danger" onclick={() => spectate.confirm()}>{t.sidebar.spectateYes}</button>
    </div>
  </div>
</div>

<style>
  .back {
    /* over the game view (its parent: the stage, or the whole screen on a phone) */
    position: absolute;
    inset: 0;
    z-index: 70;
    display: grid;
    place-items: center;
    padding: 16px;
    background: var(--m-scrim);
  }
  .dialog {
    display: grid;
    gap: 14px;
    width: min(400px, 100%);
    padding: 22px;
    border-radius: 24px;
    background: var(--m-surface);
    color: var(--m-text);
    box-shadow: 0 20px 60px var(--m-shade);
  }
  h2 {
    margin: 0;
    font: 800 15px var(--m-font);
    letter-spacing: 0.08em;
  }
  p {
    margin: 0;
    font: 400 15px/1.45 var(--m-font);
    color: var(--m-muted);
  }
  .actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
</style>
