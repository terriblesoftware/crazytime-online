<script lang="ts">
  /** a question in the way of everything (minimal look): Escape or a click beside it is the safe answer */
  let {
    title,
    text,
    no,
    yes,
    cancel,
    confirm,
  }: {
    title: string;
    text: string;
    no: string;
    yes: string;
    cancel: () => void;
    confirm: () => void;
  } = $props();
  const id = $props.id();
  let keep: HTMLButtonElement | undefined = $state();
  $effect(() => {
    keep?.focus();
  });
</script>

<div
  class="back"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) cancel();
  }}
  onkeydown={(event) => {
    if (event.key === "Escape") cancel();
  }}
>
  <div class="dialog" role="alertdialog" aria-labelledby="{id}-title" aria-describedby="{id}-text">
    <h2 id="{id}-title">{title}</h2>
    <p id="{id}-text">{text}</p>
    <div class="actions">
      <button class="m-btn" bind:this={keep} onclick={cancel}>{no}</button>
      <button class="m-btn danger" onclick={confirm}>{yes}</button>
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
