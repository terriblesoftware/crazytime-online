<script lang="ts">
  import { t } from "$i18n/en";

  /**
   * A heavy panic button: a steel base plate, a deep collar, a tall red cap that sinks most of
   * the way into the collar when pressed, and a hinged safety glass that swings up as you reach
   * for it. Clicks pass through the glass. Raising `slams` plays the press (keyboard reports).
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
    timer = setTimeout(() => (slamming = false), 260);
  }
</script>

<div class="unit" class:disabled class:slamming bind:this={root}>
  <span class="screw tl"></span><span class="screw tr"></span><span class="screw bl"></span><span
    class="screw br"
  ></span>
  <div class="collar">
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
  <div class="glass" aria-hidden="true"><span class="hinge"></span></div>
</div>

<style>
  .unit {
    --steel-hi: #8d84a6;
    --steel: #4a4262;
    --steel-lo: #1d1729;
    position: absolute;
    left: 2cqmin;
    bottom: 2cqmin;
    z-index: 8;
    width: 17cqmin;
    aspect-ratio: 1;
    border-radius: 2.2cqmin;
    background: var(--noise), radial-gradient(120% 90% at 30% 15%, #6a6189, var(--steel) 45%, #2a2340 100%);
    background-blend-mode: overlay, normal;
    box-shadow:
      inset 0 0.35cqmin 0 rgb(255 255 255 / 22%),
      inset 0 -0.5cqmin 0 rgb(0 0 0 / 45%),
      0 0 0 0.35cqmin var(--steel-lo),
      0 1.2cqmin 1.8cqmin rgb(0 0 0 / 55%);
    perspective: 40cqmin;
  }
  .screw {
    position: absolute;
    width: 1.5cqmin;
    aspect-ratio: 1;
    border-radius: 50%;
    background:
      linear-gradient(135deg, transparent 44%, #2a2238 45% 56%, transparent 57%),
      radial-gradient(circle at 35% 30%, #d6d0e6, #7d7498 55%, #3b3452);
    box-shadow: 0 0.15cqmin 0 rgb(0 0 0 / 60%);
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
  /* the dark well the cap sinks into */
  .collar {
    position: absolute;
    inset: 2.2cqmin;
    border-radius: 50%;
    background: radial-gradient(circle at 50% 60%, #07050b 55%, #1c1626 72%, #403857 100%);
    box-shadow:
      inset 0 0.8cqmin 1.2cqmin rgb(0 0 0 / 90%),
      0 -0.2cqmin 0 rgb(0 0 0 / 50%),
      0 0.25cqmin 0 rgb(255 255 255 / 18%);
  }
  .cap {
    --lift: 2.3cqmin;
    position: absolute;
    left: 9%;
    right: 9%;
    top: 4%;
    aspect-ratio: 1;
    border: 0;
    border-radius: 50%;
    padding: 0;
    cursor: pointer;
    background:
      radial-gradient(circle at 36% 28%, rgb(255 255 255 / 75%) 0 6%, transparent 22%),
      radial-gradient(circle at 50% 42%, #ff6d5c, #e2382c 52%, #a01d15 82%, #6d0f09);
    /* the cap's side wall: one solid cylinder with a dark bottom rim */
    box-shadow:
      0 var(--lift) 0 #8e170f,
      0 calc(var(--lift) + 0.3cqmin) 0 #4a0805,
      0 calc(var(--lift) + 0.6cqmin) 0.8cqmin rgb(0 0 0 / 65%),
      inset 0 -0.5cqmin 0.6cqmin rgb(80 0 0 / 50%);
    transform: translateY(calc(var(--lift) * -0.55));
    transition:
      transform 70ms cubic-bezier(0.3, 0, 0.6, 1),
      box-shadow 70ms cubic-bezier(0.3, 0, 0.6, 1),
      filter 120ms;
  }
  .label {
    display: block;
    color: #fff3ef;
    font: 700 1.9cqmin var(--font-pix);
    letter-spacing: 0.02em;
    text-shadow:
      0 0.25cqmin 0 #6d0f09,
      0 -0.1cqmin 0 rgb(255 255 255 / 35%);
  }
  .cap:hover:not(:disabled) {
    filter: brightness(1.08);
  }
  /* pressed: the cap drops deep into the collar */
  .cap:active:not(:disabled),
  .slamming .cap {
    transform: translateY(calc(var(--lift) * 0.2));
    box-shadow:
      0 0.35cqmin 0 #8e170f,
      0 0.6cqmin 0 #4a0805,
      0 0.8cqmin 0.4cqmin rgb(0 0 0 / 80%),
      inset 0 0.6cqmin 0.8cqmin rgb(60 0 0 / 55%);
    transition-duration: 40ms;
  }
  /* the safety glass, hinged at the top edge */
  .glass {
    position: absolute;
    inset: 0.9cqmin;
    border-radius: 1.6cqmin;
    pointer-events: none;
    transform-origin: 50% 0;
    transform: rotateX(0deg);
    background:
      linear-gradient(
        125deg,
        rgb(255 255 255 / 34%) 0 9%,
        transparent 10% 32%,
        rgb(255 255 255 / 12%) 33% 38%,
        transparent 39%
      ),
      rgb(190 220 255 / 9%);
    border: 0.3cqmin solid rgb(220 235 255 / 45%);
    box-shadow:
      inset 0 0 1.2cqmin rgb(200 225 255 / 18%),
      0 0.6cqmin 1cqmin rgb(0 0 0 / 35%);
    transition:
      transform 260ms cubic-bezier(0.2, 1.4, 0.5, 1),
      opacity 160ms ease-out;
  }
  .hinge {
    position: absolute;
    left: 25%;
    right: 25%;
    top: -0.9cqmin;
    height: 1.1cqmin;
    border-radius: 0.5cqmin;
    background: linear-gradient(#c9c2dd, #5f5779);
    box-shadow: 0 0.2cqmin 0 rgb(0 0 0 / 50%);
  }
  /* lifting: the glass tips back on its hinge and fades as it turns edge-on */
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
    filter: saturate(0.35) brightness(0.65);
  }
</style>
