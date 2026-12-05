<script lang="ts">
  import { t } from "$i18n/en";

  /**
   * A big red ERROR button seen from above, after the user's reference art: a hazard-striped plate
   * with four Phillips screws, a thick chrome bezel, a glossy red cap with the word on it, and a
   * clear acrylic cover that tips back on its hinge as you reach for it (clicks go through it).
   * Pressing sinks the cap into the bezel. Raising `slams` plays the press (keyboard reports).
   */
  let {
    disabled,
    press,
    slams = 0,
    root = $bindable(),
  }: { disabled: boolean; press: () => void; slams?: number; root?: HTMLElement | undefined } = $props();

  let slamming = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    if (slams > 0) slam();
  });

  function slam(): void {
    clearTimeout(timer);
    slamming = true;
    timer = setTimeout(() => (slamming = false), 220);
  }
</script>

<div class="unit" class:disabled class:slamming bind:this={root}>
  <span class="screw tl"></span><span class="screw tr"></span><span class="screw bl"></span><span
    class="screw br"
  ></span>
  <div class="bezel">
    <button
      class="cap"
      {disabled}
      onclick={() => {
        slam();
        press();
      }}
      title="Report an error (E)"
    >
      <span class="label">{t.game.error}</span>
    </button>
  </div>
  <div class="glass" aria-hidden="true"></div>
</div>

<style>
  .unit {
    position: absolute;
    left: 2cqmin;
    bottom: 2cqmin;
    z-index: 8;
    width: 18cqmin;
    aspect-ratio: 1;
    border-radius: 1.6cqmin;
    background:
      var(--noise), linear-gradient(160deg, rgb(255 255 255 / 18%), transparent 45%, rgb(0 0 0 / 30%)),
      repeating-linear-gradient(-45deg, #f2c418 0 1.7cqmin, #1d1b21 1.7cqmin 3.4cqmin);
    background-blend-mode: overlay, normal, normal;
    box-shadow:
      inset 0 0.35cqmin 0 rgb(255 255 255 / 40%),
      inset 0.3cqmin 0 0 rgb(255 255 255 / 15%),
      inset 0 -0.6cqmin 0 rgb(0 0 0 / 50%),
      inset -0.3cqmin 0 0 rgb(0 0 0 / 30%),
      0 0 0 0.35cqmin #0b090d,
      0 0.8cqmin 0 #0b090d,
      0 1.6cqmin 1.8cqmin rgb(0 0 0 / 60%);
    perspective: 40cqmin;
  }
  /* Phillips screws */
  .screw {
    position: absolute;
    width: 1.9cqmin;
    aspect-ratio: 1;
    border-radius: 50%;
    background:
      linear-gradient(transparent 42%, #1e1e24 43% 57%, transparent 58%) center / 55% 55% no-repeat,
      linear-gradient(90deg, transparent 42%, #1e1e24 43% 57%, transparent 58%) center / 55% 55% no-repeat,
      radial-gradient(circle at 35% 30%, #f1f1f5, #9a9aa6 50%, #4a4a54);
    box-shadow:
      0 0 0 0.2cqmin #18161c,
      0 0.2cqmin 0.3cqmin rgb(0 0 0 / 60%);
  }
  .tl {
    left: 1.2cqmin;
    top: 1.2cqmin;
  }
  .tr {
    right: 1.2cqmin;
    top: 1.2cqmin;
  }
  .bl {
    left: 1.2cqmin;
    bottom: 1.2cqmin;
  }
  .br {
    right: 1.2cqmin;
    bottom: 1.2cqmin;
  }
  /* the thick chrome ring */
  .bezel {
    position: absolute;
    inset: 2.4cqmin;
    border-radius: 50%;
    background: linear-gradient(145deg, #fbfbfe, #a6a6b2 30%, #55555f 55%, #2c2c33 75%, #c4c4cc);
    /* a raised ring: lit top edge, shaded bottom edge, a shadow on the plate */
    box-shadow:
      inset 0 0.25cqmin 0 rgb(255 255 255 / 70%),
      inset 0 -0.35cqmin 0.2cqmin rgb(0 0 0 / 55%),
      0 0 0 0.3cqmin #121015,
      0 0.7cqmin 0 #121015,
      0 1cqmin 1cqmin rgb(0 0 0 / 65%);
  }
  /* the dark gap between ring and cap */
  .bezel::before {
    content: "";
    position: absolute;
    inset: 0.9cqmin;
    border-radius: 50%;
    background: #120a0a;
    box-shadow: inset 0 0.3cqmin 0.5cqmin rgb(0 0 0 / 90%);
  }
  .cap {
    position: absolute;
    inset: 1.25cqmin;
    padding: 0;
    border: 0;
    border-radius: 50%;
    cursor: pointer;
    background:
      radial-gradient(ellipse 34% 20% at 34% 22%, rgb(255 255 255 / 70%), transparent 70%),
      radial-gradient(ellipse 16% 9% at 74% 80%, rgb(255 210 200 / 35%), transparent 70%),
      radial-gradient(circle at 45% 40%, #ff5a46, #e8291d 48%, #b5160e 82%, #7c0b06);
    /* a thick cap standing out of the ring: a short side wall, a dark rim, a cast shadow */
    box-shadow:
      inset 0 0.3cqmin 0.2cqmin rgb(255 170 150 / 55%),
      inset 0 -0.7cqmin 1cqmin rgb(90 0 0 / 60%),
      0 0.75cqmin 0 #9c1a11,
      0 1cqmin 0 #4f0904,
      0 1.4cqmin 0.9cqmin rgb(0 0 0 / 70%);
    transform: translateY(-0.55cqmin);
    transition:
      transform 70ms cubic-bezier(0.3, 0, 0.6, 1),
      box-shadow 70ms,
      filter 120ms;
  }
  .label {
    display: block;
    color: #fdf1df;
    font: 700 2.2cqmin var(--font-pix);
    letter-spacing: 0;
    text-shadow:
      0 0.28cqmin 0 #8e140c,
      0 0 0.4cqmin rgb(120 0 0 / 50%);
  }
  .cap:hover:not(:disabled) {
    filter: brightness(1.07);
  }
  /* pressed: the cap sinks into the bezel, shaded by its rim */
  .cap:active:not(:disabled),
  .slamming .cap {
    transform: translateY(0.35cqmin) scale(0.96);
    filter: brightness(0.86);
    box-shadow:
      inset 0 0 0 0.3cqmin rgb(255 120 100 / 25%),
      inset 0 0.9cqmin 1.2cqmin rgb(60 0 0 / 70%),
      0 0.1cqmin 0 #4f0904,
      0 0.15cqmin 0.15cqmin rgb(0 0 0 / 90%);
    transition-duration: 40ms;
  }
  /* the clear acrylic cover, hinged along the top */
  .glass {
    position: absolute;
    inset: 0.5cqmin;
    border-radius: 1.3cqmin;
    pointer-events: none;
    transform-origin: 50% 0;
    background:
      linear-gradient(
        135deg,
        transparent 0 14%,
        rgb(255 255 255 / 30%) 15% 21%,
        transparent 22% 30%,
        rgb(255 255 255 / 14%) 31% 34%,
        transparent 35%
      ),
      rgb(210 230 255 / 7%);
    border: 0.45cqmin solid rgb(230 240 255 / 38%);
    box-shadow:
      inset 0.3cqmin 0.3cqmin 0 rgb(255 255 255 / 45%),
      inset -0.3cqmin -0.3cqmin 0 rgb(120 140 170 / 35%),
      inset 0 0 0 0.9cqmin rgb(255 255 255 / 5%);
    transition:
      transform 260ms cubic-bezier(0.2, 1.4, 0.5, 1),
      opacity 160ms ease-out;
  }
  /* lifting: the cover tips back on its hinge and fades as it turns edge-on */
  .unit:hover:not(.disabled) .glass,
  .unit:focus-within:not(.disabled) .glass,
  .slamming .glass {
    transform: rotateX(62deg);
    opacity: 0;
    transition:
      transform 240ms cubic-bezier(0.2, 1.2, 0.5, 1),
      opacity 200ms ease-in;
  }
  .disabled .cap {
    cursor: default;
    filter: saturate(0.35) brightness(0.7);
  }
</style>
