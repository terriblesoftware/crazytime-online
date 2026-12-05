<script lang="ts">
  import { session } from "$app/session.svelte";
  import { t } from "$i18n/en";

  let { current, close }: { current: string; close: () => void } = $props();
  let name = $state("");
  let input: HTMLInputElement | undefined = $state();

  $effect(() => {
    name = current;
    input?.select();
  });

  function save(event: SubmitEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length === 0 || trimmed.length > 20) return;
    session.rename(trimmed);
    close();
  }
</script>

<div
  class="back"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) close();
  }}
  onkeydown={(event) => {
    if (event.key === "Escape") close();
  }}
>
  <form class="dialog pix" onsubmit={save}>
    <h2 class="label">{t.name.title}</h2>
    <input class="field" bind:this={input} bind:value={name} maxlength="20" aria-label={t.name.title} />
    <div class="actions">
      <button class="pbtn" type="button" onclick={close}>{t.name.cancel}</button>
      <button class="pbtn primary" type="submit" disabled={name.trim().length === 0}>{t.name.save}</button>
    </div>
  </form>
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
    width: min(360px, calc(100% - 32px));
    padding: 22px;
  }
  h2 {
    margin: 0;
    font-size: 14px;
  }
  .field {
    font-size: 28px;
  }
  .actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
</style>
