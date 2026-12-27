<script lang="ts">
  import { session } from "$app/session.svelte";
  import { t } from "$i18n/en";
  import Dialog from "$ui/Dialog.svelte";

  /** "Join another lobby?" (classic look): an invite followed while you are in a lobby */
  let { from, to }: { from: string; to: string } = $props();
  let keep: HTMLButtonElement | undefined = $state();
  $effect(() => {
    keep?.focus();
  });
</script>

<Dialog title={t.moveLobby.title.toUpperCase()} role="alertdialog" close={() => session.declineInvite()}>
  <p>{t.moveLobby.text(from, to)}</p>
  <div class="actions">
    <button class="pbtn" bind:this={keep} onclick={() => session.declineInvite()}>
      {t.moveLobby.no.toUpperCase()}
    </button>
    <button class="pbtn danger" onclick={() => session.acceptInvite()}>
      {t.moveLobby.yes.toUpperCase()}
    </button>
  </div>
</Dialog>

<style>
  p {
    margin: 0;
    line-height: 1.45;
  }
</style>
