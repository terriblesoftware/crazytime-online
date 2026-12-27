<script lang="ts">
  import type { Card } from "$protocol/generated/Card";
  import type { PlayerId } from "$protocol/generated/PlayerId";
  import type { JudgeRound } from "$protocol/generated/judge/JudgeRound";
  import { formatCount } from "$protocol/counts";
  import { t } from "$i18n/en";
  import { j } from "$i18n/judge";
  import { FLAT_HAND_H, FLAT_HAND_W, FLAT_TIP } from "$theme/art/flatHand";
  import { extraArtUrl, onCardArt, preloadCardArt, scannedFaceUrl } from "$theme/art/scans";
  import FlatHand from "$ui/minimal/FlatHand.svelte";
  import { actOf, handsDown, letterOf } from "./steps";

  /**
   * The table after a step, drawn like the minimal look's (ui/minimal/MinTable) but standing still:
   * whoever just did something has the bright rim, and what was said before stays readable.
   */
  let { round, at }: { round: JudgeRound; at: number } = $props();

  const RIM = 35;
  let arrived = $state(0);
  $effect(() => onCardArt(() => arrived++));
  void preloadCardArt();
  const faceOf = (card: Card) => (arrived >= 0 ? scannedFaceUrl(card) : null);

  const board = $derived(round.steps[at]?.board ?? round.start);
  const act = $derived(actOf(round.steps[at]));
  const hands = $derived(handsDown(round.steps, at));
  const seats = $derived(
    board.seats.map((seat, i, all) => ({ ...seat, angle: 90 + (i * 360) / all.length })),
  );
  const angleOf = (id: PlayerId) => seats.find((seat) => seat.player === id)?.angle ?? null;
  /** what was said last, and before that by someone else */
  const bubbles = $derived.by(() => {
    const found: { player: PlayerId; said: string; fresh: boolean }[] = [];
    for (let i = at; i >= 0 && found.length < 2; i--) {
      const { player, said } = actOf(round.steps[i]) ?? {};
      if (player !== undefined && said && !found.some((b) => b.player === player))
        found.push({ player, said, fresh: i === at });
    }
    return found;
  });
  const place = (angle: number, reach = 1) => {
    const a = (angle * Math.PI) / 180;
    return { x: Math.cos(a) * RIM * reach, y: Math.sin(a) * RIM * reach };
  };
  /** beside a seat's pile, on the owner's left */
  const beside = (angle: number) => {
    const a = (angle * Math.PI) / 180;
    const seat = place(angle);
    return { x: seat.x - Math.sin(a) * 20, y: seat.y + Math.cos(a) * 20 };
  };
  const tipX = (FLAT_TIP.x / FLAT_HAND_W) * 100;
  const tipY = (FLAT_TIP.y / FLAT_HAND_H) * 100;
</script>

<div class="table" style:--rim="{RIM}cqmin">
  <svg class="dial" viewBox="-100 -100 200 200" aria-hidden="true">
    <circle r="100" class="edge" /><circle r="93" class="felt" />
  </svg>
  <img class="stop m-card" src={extraArtUrl("stop")} alt="" draggable="false" />

  {#each hands as hand, i (i)}
    {@const angle = angleOf(hand.player)}
    {#if angle !== null}
      {#each hand.hit === "Double" ? [-1, 1] : [0] as side (side)}
        <div
          class="hand"
          style:transform-origin="{tipX}% {tipY}%"
          style:transform="translate(-{tipX}%, -{tipY}%) rotate({angle - 90}deg) translateX({side * 34}%)"
        >
          <FlatHand skin={undefined} palm={hand.hit === "UpsideDown"} mirror={side < 0} />
        </div>
      {/each}
    {/if}
  {/each}

  {#each seats as seat (seat.player)}
    {@const p = place(seat.angle)}
    {@const top = seat.revealed.at(-1)}
    {@const face = top ? faceOf(top) : null}
    <div
      class="seat"
      class:acts={act?.player === seat.player}
      style:left="calc(50% + {p.x}cqmin)"
      style:top="calc(50% + {p.y}cqmin)"
    >
      <div class="slot">
        {#if top && face}
          <img
            class="m-card"
            src={face}
            alt="{t.clockName(top.clock)} {formatCount(top.time)}"
            draggable="false"
          />
        {:else}<span class="empty"></span>{/if}
        <span class="count" aria-label={t.min.hidden(seat.hidden)}>{seat.hidden}</span>
      </div>
      <span class="name">{letterOf(round, seat.player)}</span>
    </div>
  {/each}

  {#each bubbles as bubble (bubble.player)}
    {@const angle = angleOf(bubble.player)}
    {#if angle !== null}
      {@const q = beside(angle)}
      <span
        class="bubble"
        class:fresh={bubble.fresh}
        style:left="calc(50% + {q.x}cqmin)"
        style:top="calc(50% + {q.y}cqmin)"
      >
        {bubble.said}
      </span>
    {/if}
  {/each}
  {#if at < 0}<span class="bubble fresh middle">{j.starts(letterOf(round, round.starter))}</span>{/if}
</div>

<style>
  .table {
    position: relative;
    container-type: size;
    min-height: 0;
    --card: clamp(56px, 17cqmin, 150px);
  }
  .dial {
    position: absolute;
    left: 50%;
    top: 50%;
    width: calc(var(--rim) * 2);
    height: calc(var(--rim) * 2);
    translate: -50% -50%;
  }
  .edge {
    fill: var(--m-table-line);
  }
  .felt {
    fill: var(--m-table);
  }
  .stop {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 17cqmin;
    translate: -50% -50%;
  }
  .hand {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 11cqmin;
    aspect-ratio: 60 / 110;
  }
  .seat {
    position: absolute;
    display: grid;
    justify-items: center;
    gap: 6px;
    translate: -50% -50%;
  }
  .slot {
    position: relative;
    width: var(--card);
    height: var(--card);
  }
  .slot img {
    width: 100%;
    height: 100%;
  }
  .empty {
    display: block;
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    border: 2px dashed var(--m-table-line);
    border-radius: 8%;
    background: var(--m-bg);
  }
  .count {
    position: absolute;
    right: -8px;
    bottom: -6px;
    min-width: 18px;
    padding: 2px 5px;
    border-radius: 11px;
    background: var(--m-raised);
    font: 700 13px/1.35 var(--m-font);
    text-align: center;
  }
  .name {
    min-width: 26px;
    padding: 2px 6px;
    border-radius: 10px;
    background: var(--m-surface);
    font: 800 16px/1.35 var(--m-font);
    text-align: center;
  }
  .acts .name {
    background: var(--m-accent);
    color: var(--m-on-accent);
  }
  .bubble {
    position: absolute;
    translate: -50% -50%;
    max-width: 26cqmin;
    padding: 6px 13px;
    border-radius: 16px;
    background: var(--m-raised);
    color: var(--m-muted);
    font: 700 clamp(15px, 3.4cqmin, 24px) / 1.2 var(--m-font);
    text-align: center;
  }
  .bubble.fresh {
    background: var(--m-text);
    color: var(--m-bg);
  }
  .bubble.middle {
    left: 50%;
    top: 50%;
  }
</style>
