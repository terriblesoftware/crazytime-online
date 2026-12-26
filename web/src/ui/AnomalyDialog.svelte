<script lang="ts">
  import { t } from "$i18n/en";
  import Dialog from "$ui/Dialog.svelte";
  import { MAX_NOTE, anomaly } from "$ui/panel.svelte";

  /** Report anomaly (classic look): what it is, and a note to go with it (ui/panel.svelte.ts) */
  let note: HTMLTextAreaElement | undefined = $state();
  $effect(() => {
    note?.focus();
  });
</script>

<Dialog title={t.anomaly.title} close={() => anomaly.cancel()}>
  {#each t.anomaly.about as text (text)}<p>{text}</p>{/each}
  <label>
    {t.anomaly.note}
    <textarea class="field" rows="3" maxlength={MAX_NOTE} bind:this={note} bind:value={anomaly.note}
    ></textarea>
  </label>
  <div class="actions">
    <button class="pbtn" onclick={() => anomaly.cancel()}>{t.anomaly.cancel}</button>
    <button class="pbtn primary" onclick={() => anomaly.send()}>{t.anomaly.send}</button>
  </div>
</Dialog>

<style>
  p {
    margin: 0;
    line-height: 1.45;
  }
  label {
    display: grid;
    gap: 6px;
  }
  textarea {
    resize: none;
    font-size: 20px;
    line-height: 1.2;
  }
</style>
