<script lang="ts">
  import { t } from "$i18n/en";

  /** somebody reported an error: a big red rubber stamp comes down on the table; up for `ms` */
  let { by, ms }: { by: string; ms: number } = $props();
</script>

<div class="splash timed" style:--hold="{ms}ms">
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
    background: rgb(12 6 20 / 45%);
    animation: away var(--hold) steps(8) forwards;
  }
  @keyframes away {
    85% {
      opacity: 1;
    }
    to {
      opacity: 0;
    }
  }
  .ink {
    max-width: 84%;
    padding: 2.6cqmin 4.6cqmin 2cqmin;
    border: 1.4cqmin solid #e2382b;
    outline: 0.5cqmin solid #e2382b;
    outline-offset: 0.8cqmin;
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
    animation: stamp 260ms cubic-bezier(0.5, 0, 0.9, 0.5) backwards;
  }
  b {
    display: block;
    font: 700 14cqmin/0.95 var(--font-pix);
    letter-spacing: 0.04em;
  }
  span {
    display: block;
    margin-top: 1.2cqmin;
    padding-top: 1cqmin;
    border-top: 0.6cqmin solid;
    font: 2.2cqmin var(--font-pix);
  }
  em {
    font: 4.4cqmin/0.9 var(--font-hand);
    color: #ffd9c9;
    overflow-wrap: anywhere;
  }
  @keyframes stamp {
    0% {
      transform: scale(3.2);
      opacity: 0;
    }
    92% {
      transform: scale(0.94);
      opacity: 1;
    }
  }
</style>
