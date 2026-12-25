<script lang="ts">
  import { t } from "$i18n/en";

  /**
   * Somebody reported an error: a red rubber stamp in the middle of the table, which goes a little
   * dark and out of focus behind it; up for `ms`. Kept calm on purpose: it comes up often.
   */
  let { by, ms }: { by: string; ms: number } = $props();
</script>

<div class="splash timed" style:--hold="{ms}ms">
  <div class="dim" aria-hidden="true"></div>
  <div class="ink">
    <b>{t.game.errorStamp}</b>
    <span>{t.game.reportedByLine} <em>{by}</em></span>
  </div>
</div>

<style>
  .splash {
    position: absolute;
    inset: 0;
    z-index: 26;
    display: grid;
    place-items: center;
    pointer-events: none;
  }
  @keyframes away {
    85% {
      opacity: 1;
    }
    to {
      opacity: 0;
    }
  }
  /* fades by itself, not with the whole splash: inside a see-through parent it could not blur the table */
  .dim {
    position: absolute;
    inset: 0;
    background: rgb(10 5 18 / 58%);
    backdrop-filter: blur(3px);
    mask: radial-gradient(closest-side, #000 35%, transparent 88%);
    animation:
      dim 140ms linear backwards,
      away var(--hold) linear forwards;
  }
  @keyframes dim {
    from {
      opacity: 0;
    }
  }
  .ink {
    position: relative;
    max-width: 52%;
    padding: 1.5cqmin 2.7cqmin 1.2cqmin;
    border: 0.8cqmin solid #e2382b;
    outline: 0.3cqmin solid #e2382b;
    outline-offset: 0.5cqmin;
    rotate: -8deg;
    text-align: center;
    color: #e2382b;
    background: rgb(226 56 43 / 10%);
    /* worn rubber: specks and a patch where the ink did not take */
    mask:
      radial-gradient(circle at 22% 30%, transparent 0 0.3cqmin, #000 0.45cqmin) 0 0 / 12.6cqmin 7.1cqmin,
      radial-gradient(circle at 70% 60%, transparent 0 0.16cqmin, #000 0.3cqmin) 1.7cqmin 1cqmin / 9.2cqmin
        14.7cqmin,
      linear-gradient(112deg, #000 62%, rgb(0 0 0 / 55%) 70%, #000 82%);
    mask-composite: intersect;
    animation:
      stamp 140ms ease-in backwards,
      away var(--hold) linear forwards;
  }
  /* animations off: up for as long as the splash is, instead of faded away at once */
  :global(:root.still) .dim,
  :global(:root.still) .ink {
    animation: none;
  }
  b {
    display: block;
    font: 700 8cqmin/0.95 var(--font-pix);
    letter-spacing: 0.04em;
  }
  span {
    display: block;
    margin-top: 0.7cqmin;
    padding-top: 0.7cqmin;
    border-top: 0.35cqmin solid;
    font: 1.5cqmin var(--font-pix);
  }
  em {
    font: 3cqmin/0.9 var(--font-hand);
    color: #ffd9c9;
    overflow-wrap: anywhere;
  }
  @keyframes stamp {
    from {
      transform: scale(1.35);
      opacity: 0;
    }
  }
</style>
