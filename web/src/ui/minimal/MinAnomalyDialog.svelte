<script lang="ts">
  import { t } from "$i18n/en";
  import { MAX_NOTE, anomaly } from "$ui/panel.svelte";

  /** Report anomaly (minimal look): what it is, and a note to go with it (ui/panel.svelte.ts) */
</script>

<div
  class="back"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) anomaly.cancel();
  }}
  onkeydown={(event) => {
    if (event.key === "Escape") anomaly.cancel();
  }}
>
  <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="anomaly-title">
    <h2 id="anomaly-title">{t.anomaly.title}</h2>
    {#each t.anomaly.about as text (text)}<p>{text}</p>{/each}
    <label>
      {t.anomaly.note}
      <textarea class="m-field" rows="3" maxlength={MAX_NOTE} bind:value={anomaly.note}></textarea>
    </label>
    <div class="actions">
      <button class="m-btn" onclick={() => anomaly.cancel()}>{t.anomaly.cancel}</button>
      <button class="m-btn primary" onclick={() => anomaly.send()}>{t.anomaly.send}</button>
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
    width: min(440px, 100%);
    max-height: 100%;
    overflow-y: auto;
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
  label {
    display: grid;
    gap: 6px;
    font: 600 14px/1.4 var(--m-font);
  }
  textarea {
    height: auto;
    padding-block: 10px;
    resize: none;
    line-height: 1.4;
  }
  .actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
</style>
