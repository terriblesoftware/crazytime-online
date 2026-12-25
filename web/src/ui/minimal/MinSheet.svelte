<script lang="ts">
  import type { Snippet } from "svelte";
  import { t } from "$i18n/en";
  import Icon from "$ui/minimal/Icon.svelte";

  /**
   * The menu where it has no column of its own (D105): on a phone held upright a sheet from below,
   * which leaves the table in view (tap the table, or pull the sheet down, to close it); on its
   * side a drawer from the right.
   */
  let { drawer, close, children }: { drawer: boolean; close: () => void; children: Snippet } = $props();

  /** how far the sheet is pulled down (px); null when nobody is pulling */
  let pulled: number | null = $state(null);
  let from = 0;
  const FAR = 90;

  function start(event: PointerEvent & { currentTarget: HTMLElement }) {
    if (drawer) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    from = event.clientY;
    pulled = 0;
  }
  function end() {
    if (pulled !== null && pulled > FAR) close();
    pulled = null;
  }
</script>

<button class="scrim" aria-label={t.min.close} tabindex="-1" onclick={close}></button>
<div
  class="sheet"
  class:drawer
  class:held={pulled !== null}
  role="dialog"
  aria-label={t.min.menu}
  style:translate={pulled === null ? null : `0 ${String(pulled)}px`}
>
  <div
    class="handle"
    role="presentation"
    onpointerdown={start}
    onpointermove={(event) => {
      if (pulled !== null) pulled = Math.max(0, event.clientY - from);
    }}
    onpointerup={end}
    onpointercancel={() => (pulled = null)}
  >
    {#if !drawer}<span class="grip"></span>{/if}
    <button
      class="close"
      data-tutorial="menu-close"
      aria-label={t.min.close}
      onpointerdown={(event) => {
        event.stopPropagation();
      }}
      onclick={close}
    >
      <Icon name="close" size={20} />
    </button>
  </div>
  <div class="inside">{@render children()}</div>
</div>

<style>
  .scrim {
    position: absolute;
    inset: 0;
    z-index: 49;
    border: 0;
    background: var(--m-scrim);
    opacity: 0.6;
  }
  .sheet {
    position: absolute;
    inset: auto 0 0;
    z-index: 50;
    height: min(74%, 720px);
    width: min(100%, 560px);
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    border-radius: 24px 24px 0 0;
    background: var(--m-bg);
    box-shadow: 0 -10px 40px var(--m-shade);
    animation: up 200ms ease-out;
    transition: translate 160ms;
  }
  .sheet.held {
    transition: none;
  }
  .drawer {
    inset: 0 0 0 auto;
    height: auto;
    width: min(360px, 60%);
    border-radius: 24px 0 0 24px;
    box-shadow: -10px 0 40px var(--m-shade);
    animation-name: in;
  }
  @keyframes up {
    from {
      translate: 0 60%;
    }
  }
  @keyframes in {
    from {
      translate: 60% 0;
    }
  }
  .handle {
    position: relative;
    flex: none;
    height: 26px;
    touch-action: none;
    cursor: grab;
  }
  .drawer .handle {
    position: static;
    height: 8px;
    cursor: default;
  }
  .grip {
    position: absolute;
    left: 50%;
    top: 9px;
    width: 40px;
    height: 5px;
    margin-left: -20px;
    border-radius: 3px;
    background: var(--m-line);
  }
  .close {
    position: absolute;
    right: 14px;
    top: 14px;
    z-index: 2;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 0;
    border-radius: 14px;
    background: var(--m-raised);
    color: var(--m-text);
    cursor: pointer;
  }
  /* beside the drawer, over the table */
  .drawer .close {
    left: -56px;
    right: auto;
  }
  .close:focus-visible {
    outline: 2px solid var(--m-accent);
    outline-offset: 2px;
  }
  .inside {
    flex: 1;
    min-height: 0;
  }
</style>
