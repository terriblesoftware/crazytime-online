<script lang="ts">
  import { t } from "$i18n/en";
  import Dialog from "$ui/Dialog.svelte";
  import { MAX_NAME_CHARS, cleanName } from "$lib/playerName";
  import { panel } from "$ui/panel.svelte";

  let { current }: { current: string } = $props();
  let name = $state("");
  let input: HTMLInputElement | undefined = $state();

  $effect(() => {
    name = current;
    input?.select();
  });
</script>

<Dialog title={t.name.title} close={() => (panel.renaming = false)}>
  <form
    onsubmit={(event) => {
      event.preventDefault();
      panel.rename(name);
    }}
  >
    <input
      class="field"
      bind:this={input}
      bind:value={name}
      maxlength={MAX_NAME_CHARS}
      aria-label={t.name.title}
    />
    <div class="actions">
      <button class="pbtn" type="button" onclick={() => (panel.renaming = false)}>{t.name.cancel}</button>
      <button class="pbtn primary" type="submit" disabled={cleanName(name) === null}>{t.name.save}</button>
    </div>
  </form>
</Dialog>

<style>
  form {
    display: grid;
    gap: 12px;
  }
  .field {
    font-size: 28px;
  }
</style>
