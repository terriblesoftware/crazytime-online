<script lang="ts">
  import { session } from "$app/session.svelte";
  import { SPACE_ART_URL } from "$theme/art/space";
  import { t } from "$i18n/en";
  import { lookChooser } from "$ui/lookChooser.svelte";

  /**
   * "Choose the look" (D89): the first start asks, and the settings' "switch theme" buttons ask
   * again. Each look is offered as a button in its own style, one above the other: Classic as a
   * maximalist pixel-art plate cut from the painted space (deep bevel, glow, twinkling stars, a strip
   * of tape over its corner saying it is recommended), Minimal as a flat pill. Styled on its own:
   * it sits over either look. The first time there is no way round it but to choose.
   */
  const L = t.looks;
  const current = $derived(session.settings.lookChosen ? session.settings.look : null);
  /** a few stars on the classic plate, at fixed places */
  const STARS = [
    { x: 8, y: 22, d: 0 },
    { x: 21, y: 72, d: 0.6 },
    { x: 37, y: 18, d: 1.3 },
    { x: 63, y: 80, d: 0.3 },
    { x: 78, y: 24, d: 1.8 },
    { x: 91, y: 64, d: 0.9 },
  ];
</script>

<div class="back" role="dialog" aria-modal="true" aria-labelledby="look-title">
  <div class="panel">
    <h2 id="look-title">{L.title}</h2>
    <div class="options">
      <div class="option">
        <div class="classic-wrap">
          <button
            class="classic"
            class:current={current === "classic"}
            style:--space="url({SPACE_ART_URL})"
            onclick={() => lookChooser.pick("classic")}
          >
            {#each STARS as star, i (i)}
              <span
                class="star"
                style:left="{star.x}%"
                style:top="{star.y}%"
                style:animation-delay="{star.d}s"
              ></span>
            {/each}
            <span class="word">{L.classic}</span>
          </button>
          <span class="tape" aria-hidden="true">{L.recommended}</span>
        </div>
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
    overflow: auto;
    background: rgb(6 4 12 / 78%);
  }
  .panel {
    width: min(440px, 100%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 22px;
    padding: 28px 24px 22px;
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
  /* one above the other: Classic, then Minimal */
  .options {
    display: flex;
    flex-direction: column;
    gap: 26px;
    width: 100%;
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

  /* ---- Classic: a plate cut from the painted space, deeply bevelled, glowing */
  .classic-wrap {
    position: relative;
    width: 100%;
  }
  .classic {
    position: relative;
    display: grid;
    place-items: center;
    width: 100%;
    min-height: 92px;
    padding: 0 16px;
    overflow: hidden;
    border: 4px solid #07050c;
    border-radius: 0;
    background:
      radial-gradient(120% 90% at 30% 20%, rgb(190 120 255 / 35%), transparent 60%),
      var(--space) center 40% / 160% auto,
      #1a1030;
    box-shadow:
      inset 4px 4px 0 #c9a8ff,
      inset 8px 8px 0 rgb(122 82 210 / 60%),
      inset -4px -4px 0 #2a1650,
      inset -8px -8px 0 rgb(10 6 24 / 70%),
      0 6px 0 #07050c,
      0 10px 0 #2a1650,
      0 0 34px rgb(150 90 255 / 45%);
    image-rendering: pixelated;
    transition:
      transform 80ms,
      box-shadow 80ms;
  }
  .classic:hover {
    box-shadow:
      inset 4px 4px 0 #e2ccff,
      inset 8px 8px 0 rgb(150 110 240 / 60%),
      inset -4px -4px 0 #2a1650,
      inset -8px -8px 0 rgb(10 6 24 / 70%),
      0 6px 0 #07050c,
      0 10px 0 #2a1650,
      0 0 46px rgb(170 110 255 / 65%);
  }
  .classic:active {
    transform: translateY(6px);
    box-shadow:
      inset 4px 4px 0 #2a1650,
      inset -4px -4px 0 #c9a8ff,
      0 0 0 #07050c,
      0 4px 0 #2a1650,
      0 0 26px rgb(150 90 255 / 40%);
  }
  .word {
    position: relative;
    z-index: 1;
    font:
      700 26px "Silkscreen",
      "Courier New",
      monospace;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: #f6f0ff;
    text-shadow:
      3px 3px 0 #2a1650,
      -1px -1px 0 #e2ccff,
      0 0 14px rgb(200 150 255 / 85%);
    -webkit-font-smoothing: none;
  }
  /* pixel stars twinkling on the plate */
  .star {
    position: absolute;
    width: 4px;
    height: 4px;
    background: #fff;
    box-shadow:
      4px 0 0 rgb(255 255 255 / 55%),
      -4px 0 0 rgb(255 255 255 / 55%),
      0 4px 0 rgb(255 255 255 / 55%),
      0 -4px 0 rgb(255 255 255 / 55%);
    animation: twinkle 2.2s steps(4) infinite;
  }
  @keyframes twinkle {
    50% {
      opacity: 0.15;
      transform: scale(0.6);
    }
  }
  /* "Recommended" on a strip of tape stuck over the top corner */
  .tape {
    position: absolute;
    right: -14px;
    top: -12px;
    z-index: 2;
    padding: 4px 16px 5px;
    transform: rotate(9deg);
    background: rgb(240 226 178 / 92%);
    color: #4a3b1c;
    font:
      400 15px "Gochi Hand",
      "Comic Sans MS",
      cursive;
    box-shadow: 0 2px 6px rgb(0 0 0 / 40%);
    /* torn ends */
    clip-path: polygon(
      0 8%,
      4% 0,
      8% 10%,
      12% 2%,
      88% 0,
      92% 9%,
      96% 1%,
      100% 10%,
      100% 90%,
      96% 100%,
      92% 91%,
      88% 99%,
      12% 100%,
      8% 90%,
      4% 99%,
      0 92%
    );
    pointer-events: none;
  }

  /* ---- Minimal: a flat pill */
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
    outline-offset: 5px;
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
