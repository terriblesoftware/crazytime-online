<script lang="ts">
  import type { Snippet } from "svelte";

  /**
   * A small box over the whole screen (classic look): a title, whatever is asked, and its keys.
   * Escape or a click beside it closes it.
   */
  let {
    title,
    close,
    role = "dialog",
    children,
  }: { title: string; close: () => void; role?: "dialog" | "alertdialog"; children: Snippet } = $props();
  const id = $props.id();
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
  <div class="dialog pix" {role} aria-modal="true" aria-labelledby={id}>
    <h2 class="label" {id}>{title}</h2>
    {@render children()}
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
  .dialog :global(.actions) {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
</style>
