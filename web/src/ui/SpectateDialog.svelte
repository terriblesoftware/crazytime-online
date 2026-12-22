<script lang="ts">
  import { t } from "$i18n/en";
  import Dialog from "$ui/Dialog.svelte";
  import { spectate } from "$ui/panel.svelte";

  /** "Watch instead?" (classic look): giving up your seat in the running match (ui/panel.svelte.ts) */
  let keep: HTMLButtonElement | undefined = $state();
  $effect(() => {
    keep?.focus();
  });
</script>

<Dialog title={t.sidebar.spectateTitle} role="alertdialog" close={() => spectate.cancel()}>
  <p>{t.sidebar.spectateWarning}</p>
  <div class="actions">
    <button class="pbtn" bind:this={keep} onclick={() => spectate.cancel()}>{t.sidebar.spectateNo}</button>
    <button class="pbtn danger" onclick={() => spectate.confirm()}>{t.sidebar.spectateYes}</button>
  </div>
</Dialog>

<style>
  p {
    margin: 0;
    line-height: 1.45;
  }
</style>
