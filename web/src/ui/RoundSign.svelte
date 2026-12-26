<script lang="ts">
  import { t } from "$i18n/en";

  /** NEW ROUND, on a departure board let down over the table on two chains; up for `ms` */
  let { ms }: { ms: number } = $props();
  const letters = Array.from(t.game.newRound).map((ch, i) => ({ ch, i }));
</script>

<div class="round-banner timed" style:--hold="{ms}ms" aria-hidden="true">
  <i class="l"></i><i class="r"></i>
  <div class="board">
    {#each letters as { ch, i } (i)}
      {#if ch === " "}<span class="gap"></span>{:else}<span class="flap" style:--i={i}><b>{ch}</b></span>{/if}
    {/each}
  </div>
</div>

<style>
  .round-banner {
    position: absolute;
    left: 50%;
    /* from the top of the whole room (ui/Square), on chains as long as that takes */
    top: calc(-1 * var(--room-y));
    z-index: 20;
    padding-top: calc(7cqmin + var(--room-y));
    transform: translate(-50%, 0);
    transform-origin: 50% -8cqmin;
    pointer-events: none;
    animation: hang var(--hold) linear forwards;
  }
  @keyframes hang {
    0% {
      transform: translate(-50%, -110%);
      animation-timing-function: cubic-bezier(0.3, 0, 0.5, 1);
    }
    13% {
      transform: translate(-50%, 0.8cqmin) rotate(0.9deg);
    }
    20% {
      transform: translate(-50%, -0.6cqmin) rotate(-0.7deg);
    }
    28%,
    84% {
      transform: translate(-50%, 0);
      animation-timing-function: cubic-bezier(0.6, 0, 1, 0.5);
    }
    100% {
      transform: translate(-50%, -115%);
    }
  }
  i {
    position: absolute;
    top: -6cqmin;
    width: 0.9cqmin;
    height: calc(13.4cqmin + var(--room-y));
    background: repeating-linear-gradient(
      #07050c 0 0.25cqmin,
      #a9a4c2 0.25cqmin 0.6cqmin,
      #5d5675 0.6cqmin 1.2cqmin,
      #07050c 1.2cqmin 1.45cqmin
    );
  }
  .l {
    left: 4cqmin;
  }
  .r {
    right: 4cqmin;
  }
  .board {
    display: flex;
    gap: 0.5cqmin;
    padding: 1.5cqmin 1.8cqmin;
    background: #3a3054;
    border: 3px solid #07050c;
    box-shadow:
      inset 3px 3px 0 #6a5d92,
      inset -3px -3px 0 #1f1930,
      0 0.8cqmin 0 rgb(0 0 0 / 40%);
  }
  .gap {
    width: 1.5cqmin;
  }
  .flap {
    position: relative;
    width: 3.7cqmin;
    height: 5.5cqmin;
    background: linear-gradient(#2a2438 50%, #15111e 50%);
    box-shadow: 0 0 0 2px #07050c;
    perspective: 14cqmin;
  }
  .flap b {
    display: grid;
    place-items: center;
    height: 100%;
    background: linear-gradient(#2a2438 50%, #15111e 50%);
    font: 5.2cqmin/1 var(--font-term);
    color: var(--star);
    animation: flip 380ms calc(200ms + var(--i) * 40ms) steps(6) backwards;
  }
  .flap::after {
    content: "";
    position: absolute;
    inset: calc(50% - 1px) 0 auto;
    height: 2px;
    background: #050307;
  }
  @keyframes flip {
    from {
      transform: rotateX(-90deg);
    }
    60% {
      transform: rotateX(20deg);
    }
  }
</style>
