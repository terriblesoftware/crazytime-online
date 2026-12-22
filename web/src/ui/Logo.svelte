<script lang="ts">
  import { LOGO_URL } from "$theme/art/brand";
  import { t } from "$i18n/en";

  // where the metal catches the light, in % of the logo
  const GLINTS = [
    [13, 12],
    [47, 9],
    [96, 12],
    [93, 78],
  ] as const;
</script>

<!-- the wordmark, adrift: a soft light behind it and a band of light sliding over the metal -->
<h1 style:--logo="url({LOGO_URL})">
  <span class="float">
    <i class="halo"></i>
    <img src={LOGO_URL} alt={t.title} />
    <i class="metal"><i class="gleam"></i></i>
    {#each GLINTS as [x, y], i (i)}
      <b style:left="{x}%" style:top="{y}%" style:animation-delay="{1.35 + i * 0.28}s"></b>
    {/each}
  </span>
</h1>

<style>
  h1 {
    margin: 0;
    animation: drop 600ms steps(6) backwards;
  }
  @keyframes drop {
    from {
      transform: translateY(-60px);
      opacity: 0;
    }
  }
  .float {
    position: relative;
    display: block;
    animation: float 6s ease-in-out infinite;
  }
  @keyframes float {
    50% {
      transform: translateY(-7px);
    }
  }
  img {
    position: relative;
    display: block;
    width: min(520px, 86vw);
    height: auto;
    filter: drop-shadow(0 6px 0 rgb(0 0 0 / 45%));
  }
  .halo {
    position: absolute;
    inset: -12%;
    background: radial-gradient(closest-side, rgb(140 80 255 / 45%), transparent);
    animation: breathe 6s ease-in-out infinite;
  }
  @keyframes breathe {
    50% {
      opacity: 0.45;
    }
  }
  /* only where there is metal */
  .metal {
    position: absolute;
    inset: 0;
    overflow: hidden;
    mask: var(--logo) center / 100% 100%;
    mix-blend-mode: screen;
  }
  .gleam {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      105deg,
      transparent 42%,
      rgb(255 255 255 / 70%) 42% 47%,
      rgb(170 225 255 / 50%) 47% 52%,
      transparent 52%
    );
    transform: translateX(-100%);
    animation: sweep 7s linear infinite;
  }
  @keyframes sweep {
    0%,
    14% {
      transform: translateX(-75%);
    }
    34%,
    100% {
      transform: translateX(75%);
    }
  }
  b {
    position: absolute;
    width: 27px;
    height: 27px;
    margin: -13px;
    background:
      linear-gradient(#fff, #fff) center / 27px 3px no-repeat,
      linear-gradient(#fff, #fff) center / 3px 27px no-repeat,
      linear-gradient(#fff, #fff) center / 9px 9px no-repeat;
    opacity: 0;
    animation: glint 7s steps(1) infinite;
  }
  @keyframes glint {
    0% {
      opacity: 1;
      transform: scale(0.4);
    }
    2% {
      transform: scale(1);
    }
    4% {
      transform: scale(0.4);
    }
    6% {
      opacity: 0;
    }
  }
</style>
