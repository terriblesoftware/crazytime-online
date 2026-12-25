<script lang="ts">
  import { ON_PHONE, session } from "$app/session.svelte";
  import { SPACE_ART_URL } from "$theme/art/space";
  import { LOOK_PREVIEW_URL } from "$theme/art/brand";
  import { t } from "$i18n/en";
  import { lookChooser } from "$ui/lookChooser.svelte";
  import { placeArrows, placeLabel, type Arrow, type Label, type Rect } from "$ui/lookArrows";

  /**
   * "Choose a theme" (D89): the first start asks, and the settings' "switch theme" buttons ask
   * again. Each look is a button in its own style, one above the other, its name beside a small
   * picture of that look mid-match: Classic a maximalist pixel-art plate cut from the painted
   * space (deep bevel, glow, twinkling stars, a strip of tape over its corner saying it is
   * recommended), Minimal a flat rounded button. No words beyond that: the pictures explain.
   * On a phone it is the other way round: Minimal comes first and is the recommended one (the arrows
   * point at it), as Classic is laid out for a big screen.
   * Styled on its own: it sits over either look. The first time there is no way round choosing;
   * after that a click beside it or Escape keeps the look, as with the other popups.
   */
  const L = t.looks;

  // ---- the arrows round the popup, all pointing at the recommended look (ui/lookArrows.ts, D96)
  let back: HTMLDivElement | undefined = $state();
  let panel: HTMLDivElement | undefined = $state();
  let classic: HTMLButtonElement | undefined = $state();
  let minimal: HTMLButtonElement | undefined = $state();
  let arrows: Arrow[] = $state([]);
  /** "pick this", at the tail of one of them */
  let label: Label | null = $state(null);
  /** the scribbled words' size (Gochi Hand, 30px) */
  const LABEL_W = 130;
  const LABEL_H = 44;
  $effect(() => {
    if (!back || !panel || !classic || !minimal) return;
    const [b, p] = [back, panel];
    const [best, other] = ON_PHONE ? [minimal, classic] : [classic, minimal];
    const place = () => {
      const screen = b.getBoundingClientRect();
      // in the page's own pixels (the app may be zoomed to fit the screen, ui/zoom)
      const k = screen.width / (b.clientWidth || screen.width);
      const local = (r: DOMRect) => ({
        x: (r.left - screen.left) / k,
        y: (r.top - screen.top) / k,
        w: r.width / k,
        h: r.height / k,
      });
      // the words on the popup, by their text (a word's box can be wider than its letters)
      const words = [...p.querySelectorAll("h2, .tape span, .word, .close")].map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return local(range.getBoundingClientRect());
      });
      // the empty space in the other option, between its name and its picture
      const word = other.querySelector(".word");
      const shot = other.querySelector(".shot");
      let gap: Rect | null = null;
      if (word && shot) {
        const range = document.createRange();
        range.selectNodeContents(word);
        const [box, text, picture] = [
          local(other.getBoundingClientRect()),
          local(range.getBoundingClientRect()),
          local(shot.getBoundingClientRect()),
        ];
        gap = { x: text.x + text.w + 10, y: box.y + 6, w: picture.x - (text.x + text.w) - 20, h: box.h - 12 };
      }
      const room = { w: b.clientWidth, h: b.clientHeight };
      // (a local first: reading the state back here would make this effect depend on it)
      const placed = placeArrows(room, local(best.getBoundingClientRect()), words, gap);
      arrows = placed;
      label = placeLabel(placed, room, LABEL_W, LABEL_H);
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(b);
    observer.observe(p);
    return () => {
      observer.disconnect();
    };
  });

  const current = $derived(lookChooser.closable ? session.settings.look : null);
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

<svelte:window
  onkeydown={(event: KeyboardEvent) => {
    if (event.key === "Escape" && lookChooser.closable) lookChooser.close();
  }}
/>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<div
  class="back"
  role="dialog"
  aria-modal="true"
  aria-labelledby="look-title"
  tabindex="-1"
  bind:this={back}
  onclick={(event) => {
    if (lookChooser.closable && !panel?.contains(event.target as Node)) lookChooser.close();
  }}
>
  <div class="arrows" aria-hidden="true">
    {#each arrows as arrow, i (i)}
      <svg
        class="arrow"
        style:left="{arrow.x}px"
        style:top="{arrow.y}px"
        style:width="{arrow.length}px"
        style:--angle="{arrow.angle}deg"
        viewBox="0 0 100 40"
      >
        {#each arrow.strokes as d, j (j)}
          <path class="chalk" {d} style:stroke-width={arrow.pen} />
        {/each}
      </svg>
    {/each}
    {#if label}
      <span class="pick" style:left="{label.x}px" style:top="{label.y}px" style:--tilt="{label.tilt}deg">
        {L.pickThis}
        <!-- underlined in one quick, wobbly stroke -->
        <svg viewBox="0 0 100 10" preserveAspectRatio="none">
          <path d="M2 6 C 20 3, 45 9, 70 5 S 92 4, 98 7" />
        </svg>
      </span>
    {/if}
  </div>
  <div class="panel" data-tutorial="themes" bind:this={panel}>
    <h2 id="look-title">{L.title}</h2>
    <div class="options" class:phone={ON_PHONE}>
      <div class="classic-wrap">
        <button
          class="classic"
          bind:this={classic}
          class:current={current === "classic"}
          style:--space="url({SPACE_ART_URL})"
          onclick={() => lookChooser.pick("classic")}
        >
          {#each STARS as star, i (i)}
            <span class="star" style:left="{star.x}%" style:top="{star.y}%" style:animation-delay="{star.d}s"
            ></span>
          {/each}
          <span class="word">{L.classic}</span>
          <img class="shot" src={LOOK_PREVIEW_URL.classic} alt="" />
        </button>
        <span class="tape" aria-hidden="true"><span>{ON_PHONE ? L.bigScreens : L.recommended}</span></span>
      </div>
      <div class="minimal-wrap">
        <button
          class="minimal"
          bind:this={minimal}
          class:current={current === "minimal"}
          onclick={() => lookChooser.pick("minimal")}
        >
          <span class="word">{L.minimal}</span>
          <img class="shot" src={LOOK_PREVIEW_URL.minimal} alt="" />
        </button>
        <span class="tape slop" aria-hidden="true"><span>{ON_PHONE ? L.recommended : L.slop}</span></span>
      </div>
    </div>
    {#if lookChooser.closable}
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
  /* the arrows: over everything, never in the way of a click */
  .arrows {
    position: absolute;
    inset: 0;
    /* drawn over everything, the popup too, as if added afterwards */
    z-index: 2;
    pointer-events: none;
    overflow: hidden;
  }
  .arrow {
    position: absolute;
    overflow: visible;
    transform: translate(-50%, -50%) rotate(var(--angle));
  }
  /* "pick this": scribbled in the same red, right-aligned to an arrow's tail */
  .pick {
    position: absolute;
    transform: translate(-100%, -50%) rotate(var(--tilt));
    transform-origin: right center;
    color: #ed1c24;
    font:
      400 30px "Gochi Hand",
      "Comic Sans MS",
      cursive;
    line-height: 1;
    white-space: nowrap;
  }
  .pick svg {
    display: block;
    width: 100%;
    height: 10px;
    overflow: visible;
  }
  .pick path {
    fill: none;
    stroke: #ed1c24;
    stroke-width: 3;
    stroke-linecap: round;
    vector-effect: non-scaling-stroke;
  }
  /* Paint red, no glow: scribbled on top afterwards */
  .chalk {
    fill: none;
    stroke: #ed1c24;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .panel {
    position: relative;
    z-index: 1;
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
  .options.phone {
    flex-direction: column-reverse;
  }
  button {
    cursor: pointer;
  }

  /* ---- Classic: a plate cut from the painted space, deeply bevelled, glowing */
  .classic-wrap,
  .minimal-wrap {
    position: relative;
    width: 100%;
  }
  .classic {
    position: relative;
    display: flex;
    align-items: center;
    gap: 16px;
    width: 100%;
    min-height: 120px;
    padding: 14px 14px 14px 22px;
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
  /* each button's name, on the left (never broken; the pixel word scales with the screen) */
  .word {
    position: relative;
    z-index: 1;
    flex: 1;
    min-width: 0;
    text-align: left;
  }
  .classic .word {
    font:
      700 24px "Silkscreen",
      "Courier New",
      monospace;
    font-size: clamp(14px, 4vw, 24px);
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
  /* "Recommended" on a strip of tape stuck diagonally over the corner (over the picture too) */
  .tape {
    position: absolute;
    right: -10px;
    top: -6px;
    z-index: 2;
    transform: rotate(17deg);
    /* the shadow on the wrapper: the torn shape below would clip it off */
    filter: drop-shadow(0 2px 3px rgb(0 0 0 / 45%));
    pointer-events: none;
  }
  /* the minimal look's strip: over the other corner, tilted the other way */
  .tape.slop {
    right: auto;
    left: -10px;
    transform: rotate(-14deg);
  }
  .tape span {
    display: block;
    padding: 5px 24px 6px;
    background: rgb(240 226 178 / 94%);
    color: #4a3b1c;
    font:
      400 15px "Gochi Hand",
      "Comic Sans MS",
      cursive;
    white-space: nowrap;
    /* ripped at both ends, straight along its sides */
    clip-path: polygon(
      7% 0,
      93% 0,
      99% 11%,
      94% 23%,
      100% 37%,
      95% 50%,
      99% 63%,
      93% 77%,
      98% 90%,
      92% 100%,
      8% 100%,
      2% 88%,
      6% 75%,
      0 61%,
      5% 49%,
      1% 35%,
      6% 22%,
      0 10%
    );
  }

  /* ---- Minimal: a flat pill */
  /* each look's picture, inside its button, framed in that look's style */
  .shot {
    position: relative;
    z-index: 1;
    flex: none;
    width: min(42%, 180px);
    /* the UI's reference screen (ui/zoom) */
    aspect-ratio: 16 / 10;
    display: block;
  }
  .classic .shot {
    border: 3px solid #07050c;
    box-shadow:
      3px 3px 0 #2a1650,
      0 0 0 1px #c9a8ff;
    image-rendering: auto;
  }
  .minimal .shot {
    border-radius: 12px;
    box-shadow: 0 4px 14px rgb(0 0 0 / 35%);
  }
  .minimal {
    display: flex;
    align-items: center;
    gap: 16px;
    width: 100%;
    min-height: 120px;
    padding: 14px 14px 14px 26px;
    border: 0;
    border-radius: 26px;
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
