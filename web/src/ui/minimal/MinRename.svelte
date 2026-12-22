<script lang="ts">
  import { t } from "$i18n/en";
  import { MAX_NAME_CHARS, cleanName } from "$lib/playerName";
  import { panel } from "$ui/panel.svelte";

  /** Your name, being changed (the classic look's name dialog, inline). */
  let { current }: { current: string } = $props();
  let name = $state("");
  let input: HTMLInputElement | undefined = $state();

  $effect(() => {
    name = current;
    input?.select();
  });

  function save(event: SubmitEvent) {
    event.preventDefault();
    panel.rename(name);
  }
</script>

<form class="rename" onsubmit={save}>
  <input
    class="m-field"
    bind:this={input}
    bind:value={name}
    maxlength={MAX_NAME_CHARS}
    aria-label={t.name.title}
    onkeydown={(e) => {
      if (e.key === "Escape") panel.renaming = false;
    }}
  />
  <button class="m-btn primary" type="submit" disabled={cleanName(name) === null}>{t.min.save}</button>
  <button class="m-btn" type="button" onclick={() => (panel.renaming = false)}>{t.min.cancel}</button>
</form>

<style>
  .rename {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .rename input {
    flex: 1;
    min-width: 140px;
  }
</style>
