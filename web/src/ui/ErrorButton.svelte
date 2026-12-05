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
  /* pixel-art shading: flat colour bands with hard edges, solid outlines, no blur */
  .unit {
    --o: #050406;
    position: absolute;
    left: 2cqmin;
    bottom: 2cqmin;
    z-index: 8;
    width: 18cqmin;
    aspect-ratio: 1;
    background: repeating-linear-gradient(-45deg, #ffd21c 0 1.7cqmin, #17141b 1.7cqmin 3.4cqmin);
    border: 0.5cqmin solid var(--o);
    box-shadow:
      inset 0.45cqmin 0.45cqmin 0 #fff2a6,
      inset -0.45cqmin -0.45cqmin 0 #8a6a08,
      0 0.9cqmin 0 var(--o);
    clip-path: polygon(
      0 1cqmin,
      0.5cqmin 1cqmin,
      0.5cqmin 0.5cqmin,
      1cqmin 0.5cqmin,
      1cqmin 0,
      calc(100% - 1cqmin) 0,
      calc(100% - 1cqmin) 0.5cqmin,
      calc(100% - 0.5cqmin) 0.5cqmin,
      calc(100% - 0.5cqmin) 1cqmin,
      100% 1cqmin,
      100% 100%,
      0 100%
    );
    perspective: 40cqmin;
  }
  /* square Phillips screws: two-tone head, dark cross, outline */
  .screw {
    position: absolute;
    width: 1.8cqmin;
    aspect-ratio: 1;
    background:
      linear-gradient(transparent 40%, #26262e 40% 60%, transparent 60%) center / 60% 60% no-repeat,
      linear-gradient(90deg, transparent 40%, #26262e 40% 60%, transparent 60%) center / 60% 60% no-repeat,
      linear-gradient(135deg, #f4f4f8 0 50%, #8c8c98 50% 100%);
    border: 0.3cqmin solid var(--o);
  }
  .tl {
    left: 1.1cqmin;
    top: 1.1cqmin;
  }
  .tr {
    right: 1.1cqmin;
    top: 1.1cqmin;
  }
  .bl {
    left: 1.1cqmin;
    bottom: 1.1cqmin;
  }
  .br {
    right: 1.1cqmin;
    bottom: 1.1cqmin;
  }
  /* the chrome ring: hard light and dark segments */
  .bezel {
    position: absolute;
    inset: 2.4cqmin;
    border-radius: 50%;
    background: conic-gradient(
      from -45deg,
      #ffffff 0 18%,
      #c6c6d2 18% 30%,
      #6e6e7c 30% 48%,
      #2a2a33 48% 70%,
      #6e6e7c 70% 82%,
      #c6c6d2 82% 100%
    );
    border: 0.45cqmin solid var(--o);
    box-shadow: 0 0.8cqmin 0 var(--o);
  }
  /* the dark gap between ring and cap */
  .bezel::before {
    content: "";
    position: absolute;
    inset: 0.8cqmin;
    border-radius: 50%;
    background: #120a0a;
  }
  .cap {
    position: absolute;
    inset: 1.25cqmin;
    padding: 0;
    border: 0.4cqmin solid #1a0202;
    border-radius: 50%;
    cursor: pointer;
    /* three flat red bands and two hard highlights */
    background:
      radial-gradient(ellipse 22% 12% at 34% 24%, #fff6f0 0 70%, transparent 71%),
      radial-gradient(ellipse 34% 22% at 36% 28%, #ff9a86 0 70%, transparent 71%),
      radial-gradient(ellipse 10% 6% at 72% 78%, #ffb4a4 0 70%, transparent 71%),
      radial-gradient(circle at 46% 40%, #f23a2c 0 52%, #c81c12 52% 76%, #8a0e08 76%);
    /* the short side wall below it, as a solid band */
    box-shadow:
      0 0.7cqmin 0 #a3170d,
      0 0.7cqmin 0 0.4cqmin #1a0202;
    transform: translateY(-0.55cqmin);
    transition: transform 60ms steps(2);
  }
  .label {
    display: block;
    color: #fff4e4;
    font: 700 2.2cqmin var(--font-pix);
    letter-spacing: 0;
    text-shadow:
      0.2cqmin 0 0 #4a0603,
      -0.2cqmin 0 0 #4a0603,
      0 0.2cqmin 0 #4a0603,
      0 -0.2cqmin 0 #4a0603,
      0 0.4cqmin 0 #4a0603;
  }
  .cap:hover:not(:disabled) {
    filter: brightness(1.08);
  }
  /* pressed: the cap drops level with the ring and darkens */
  .cap:active:not(:disabled),
  .slamming .cap {
    transform: translateY(0.3cqmin);
    filter: brightness(0.82);
    box-shadow:
      0 0.1cqmin 0 #a3170d,
      0 0.1cqmin 0 0.4cqmin #1a0202;
  }
  /* the clear acrylic cover: flat tint, hard glare stripes, a light pixel edge */
  .glass {
    position: absolute;
    inset: 0.6cqmin;
    pointer-events: none;
    transform-origin: 50% 0;
    background:
      linear-gradient(
        135deg,
        transparent 0 14%,
        rgb(255 255 255 / 32%) 14% 21%,
        transparent 21% 30%,
        rgb(255 255 255 / 16%) 30% 34%,
        transparent 34%
      ),
      rgb(210 230 255 / 10%);
    border: 0.45cqmin solid rgb(230 240 255 / 45%);
    box-shadow: inset 0.45cqmin 0.45cqmin 0 rgb(255 255 255 / 30%);
    transition:
      transform 220ms steps(5),
      opacity 160ms steps(4);
  }
  /* lifting: the cover tips back on its hinge and fades as it turns edge-on */
  .unit:hover:not(.disabled) .glass,
  .unit:focus-within:not(.disabled) .glass,
  .slamming .glass {
    transform: rotateX(62deg);
    opacity: 0;
  }
  .disabled .cap {
    cursor: default;
    filter: saturate(0.35) brightness(0.7);
  }
</style>
