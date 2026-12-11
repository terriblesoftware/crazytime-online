<script lang="ts">
  import { session } from "$app/session.svelte";
  import { t } from "$i18n/en";
  import { lookChooser } from "$ui/lookChooser.svelte";

  /**
   * "Choose the look" (D89): the first start asks, and the settings' "switch theme" buttons ask
   * again. Each look is offered as a button in its own style (a pixel-art key for Classic, a flat
   * pill for Minimal), so the choice shows what you get. Styled on its own: it sits over either
   * look. The first time there is no way round it but to choose.
   */
  const L = t.looks;
  const current = $derived(session.settings.lookChosen ? session.settings.look : null);
</script>

<div class="back" role="dialog" aria-modal="true" aria-labelledby="look-title">
  <div class="panel">
    <h2 id="look-title">{L.title}</h2>
    <div class="options">
      <div class="option">
        <button
          class="classic"
          class:current={current === "classic"}
          onclick={() => lookChooser.pick("classic")}
        >
          {L.classic}
        </button>
        <p>{L.classicNote}</p>
      </div>
      <div class="option">
        <button
          class="minimal"
          class:current={current === "minimal"}
          onclick={() => lookChooser.pick("minimal")}
        >
          {L.minimal}
        </button>
        <p>{L.minimalNote}</p>
      </div>
    </div>
    <p class="note">{L.note}</p>
    {#if session.settings.lookChosen}
      <button class="close" onclick={() => lookChooser.close()}>{L.close}</button>
    {/if}
  </div>
</div>

<style>
  .back {
    position: fixed;
    inset: 0;
    z-index: 90;
    display: grid;
    place-items: center;
    padding: 16px;
    background: rgb(6 4 12 / 78%);
  }
  .panel {
    width: min(560px, 100%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 22px;
    padding: 28px 22px 22px;
    border-radius: 20px;
    background: #17141f;
    box-shadow: 0 20px 60px rgb(0 0 0 / 50%);
    color: #eeebf5;
    font:
      15px/1.4 "Inter Variable",
      "Inter",
      system-ui,
      sans-serif;
    text-align: center;
  }
  h2 {
    margin: 0;
    font:
      800 24px "Inter Variable",
      "Inter",
      system-ui,
      sans-serif;
  }
  .options {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 18px;
    width: 100%;
  }
  @media (max-width: 460px) {
    .options {
      grid-template-columns: 1fr;
    }
  }
  .option {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }
  .option p {
    margin: 0;
    font-size: 13px;
    color: #a8a2b8;
  }
  button {
    cursor: pointer;
  }
  /* the classic look's own key: pixel type on a bevelled plate */
  .classic {
    width: 100%;
    min-height: 64px;
    padding: 0 16px;
    border: 3px solid #0a0811;
    border-radius: 0;
    background: #6d4fb5;
    box-shadow:
      inset 3px 3px 0 #a98be8,
      inset -3px -3px 0 #3d2a6e,
      0 4px 0 #0a0811;
    color: #f4efff;
    font:
      700 16px "Silkscreen",
      "Courier New",
      monospace;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    image-rendering: pixelated;
    -webkit-font-smoothing: none;
  }
  .classic:active {
    transform: translateY(3px);
    box-shadow:
      inset 3px 3px 0 #3d2a6e,
      inset -3px -3px 0 #a98be8,
      0 1px 0 #0a0811;
  }
  /* the minimal look's: a flat pill */
  .minimal {
    width: 100%;
    min-height: 64px;
    padding: 0 16px;
    border: 0;
    border-radius: 32px;
    background: #8f80f7;
    color: #120f1c;
    font:
      700 18px "Inter Variable",
      "Inter",
      system-ui,
      sans-serif;
  }
  .minimal:active {
    transform: scale(0.98);
  }
  .current {
    outline: 3px solid #eeebf5;
    outline-offset: 4px;
  }
  .note {
    margin: 0;
    font-size: 12px;
    color: #a8a2b8;
  }
  .close {
    border: 0;
    background: none;
    color: #a8a2b8;
    font:
      600 13px "Inter Variable",
      "Inter",
      system-ui,
      sans-serif;
    text-decoration: underline;
  }
</style>
