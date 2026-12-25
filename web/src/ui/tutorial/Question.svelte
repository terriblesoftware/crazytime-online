<script lang="ts">
  import { t } from "$i18n/en";
  import { tutorial } from "$ui/tutorial/tutorial.svelte";

  /**
   * The questions before the tutorial: have you played before (the first visit), join your friends
   * or learn first (a first visit by an invite link), and going on after a reload. Styled on its own
   * like the theme popup, as no look is chosen yet.
   */
  const T = t.tutorial;
  const view = $derived.by(() => {
    const { stage } = tutorial;
    switch (stage.kind) {
      case "played":
        return {
          title: T.played.title,
          keys: [
            { text: T.played.yes, go: () => tutorial.hasPlayed() },
            { text: T.played.no, go: () => tutorial.isNew() },
          ],
        };
      case "invited":
        return {
          title: T.invited.title,
          keys: [
            { text: T.invited.now, go: () => tutorial.hasPlayed() },
            { text: T.invited.first, go: () => tutorial.start() },
          ],
        };
      case "resume": {
        const { part } = stage;
        return {
          title: T.resume.title,
          keys: [
            { text: T.resume.skip, go: () => tutorial.skip() },
            { text: T.resume.go, go: () => tutorial.start(part) },
          ],
        };
      }
      case "none":
      case "theme":
      case "steps":
      case "handover":
      case "skipped":
        return null;
    }
  });
</script>

{#if view}
  <div class="back" role="dialog" aria-modal="true" aria-labelledby="question">
    <div class="panel">
      <h2 id="question">{view.title}</h2>
      <div class="keys">
        {#each view.keys as key (key.text)}<button onclick={key.go}>{key.text}</button>{/each}
      </div>
    </div>
  </div>
{/if}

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
    width: min(440px, 100%);
    padding: 30px 24px 24px;
    border-radius: 20px;
    background: #17141f;
    box-shadow: 0 20px 60px rgb(0 0 0 / 50%);
    color: #eeebf5;
    text-align: center;
  }
  h2 {
    margin: 0 0 24px;
    font:
      800 24px/1.2 "Inter Variable",
      "Inter",
      system-ui,
      sans-serif;
  }
  .keys {
    display: flex;
    gap: 12px;
  }
  button {
    flex: 1;
    min-height: 60px;
    padding: 8px 14px;
    border: 0;
    border-radius: 16px;
    background: #8f80f7;
    color: #120f1c;
    font:
      700 17px/1.2 "Inter Variable",
      "Inter",
      system-ui,
      sans-serif;
    cursor: pointer;
  }
  button:hover {
    background: #a295fb;
  }
  button:active {
    transform: scale(0.98);
  }
</style>
