<script lang="ts">
  import { session } from "$app/session.svelte";
  import { t } from "$i18n/en";
  import { readTypedDigits } from "$protocol/counts";
  import type { ClockState } from "$input/clock";
  import { onBump } from "$ui/bump.svelte";
  import { extraArtUrl } from "$theme/art/scans";

  const cardBack = extraArtUrl("back");

  let {
    clock,
    shake,
    turnOn,
    submit,
    disabled = false,
    behind = false,
    won,
  }: {
    clock: ClockState;
    shake: number;
    turnOn: () => void;
    submit: (lay: boolean) => void;
    /** shown but inert (in the lobby, before you are dealt in) */
    disabled?: boolean;
    /** the hands are up in front of it: a click is a hit, not a key press */
    behind?: boolean;
    /** out of cards: the two keys give way to one tall I WON key that calls this */
    won?: (() => void) | undefined;
  } = $props();

  const SEGMENTS: Record<string, string> = {
    "0": "abcdef",
    "1": "bc",
    "2": "abged",
    "3": "abgcd",
    "4": "fgbc",
    "5": "afgcd",
    "6": "afgedc",
    "7": "abc",
    "8": "abcdefg",
    "9": "abcdfg",
    _: "d",
  };
  const X = [0, 14, 31, 45];

  function segment(k: string, ox: number): string {
    const h = (y: number) =>
      `${ox + 2},${y} ${ox + 3},${y - 1} ${ox + 9},${y - 1} ${ox + 10},${y} ${ox + 9},${y + 1} ${ox + 3},${y + 1}`;
    const v = (x: number, y0: number, y1: number) =>
      `${x},${y0 + 1} ${x + 1},${y0 + 2} ${x + 1},${y1 - 2} ${x},${y1 - 1} ${x - 1},${y1 - 2} ${x - 1},${y0 + 2}`;
    switch (k) {
      case "a":
        return h(1.5);
      case "g":
        return h(11);
      case "d":
        return h(20.5);
      case "f":
        return v(ox + 1.2, 1.5, 11);
      case "b":
        return v(ox + 10.8, 1.5, 11);
      case "e":
        return v(ox + 1.2, 11, 20.5);
      default:
        return v(ox + 10.8, 11, 20.5);
    }
  }

  const display = $derived.by(() => {
    if (!clock.on) return { kind: "off" as const };
    if (clock.phrase) return { kind: "phrase" as const };
    const typed = readTypedDigits(clock.digits);
    if (typed.kind === "empty")
      return { kind: "digits" as const, chars: ["_", null, null, null], bad: false, blink: true };
    const [hh, mm] = typed.text.split(":");
    return {
      kind: "digits" as const,
      chars: [hh?.[0] ?? null, hh?.[1] ?? null, mm?.[0] ?? null, mm?.[1] ?? null],
      bad: typed.kind === "invalid",
      blink: false,
    };
  });

  let lcd: HTMLElement | undefined = $state();
  onBump(
    () => shake,
    () =>
      session.settings.animations &&
      lcd?.animate(
        [
          { transform: "translateX(-0.6cqmin)" },
          { transform: "translateX(0.6cqmin)" },
          { transform: "none" },
        ],
        { duration: 150, easing: "steps(3)" },
      ),
  );
</script>

<div
  class="clock"
  data-tutorial="clock"
  class:on={clock.on}
  class:disabled
  class:behind
  title={disabled ? t.game.idleControl : undefined}
>
  <span class="screw tl"></span><span class="screw tr"></span><span class="screw bl"></span><span
    class="screw br"
  ></span>
  <button
    class="lcd"
    bind:this={lcd}
    onclick={() => (clock.on ? undefined : turnOn())}
    aria-label={t.game.clock}
    {disabled}
    title={disabled ? t.game.idleControl : clock.on ? "" : t.game.clockHint}
  >
    {#if display.kind === "phrase"}
      <span class="phrase">{t.game.ruleName[0]}<br />{t.game.ruleName[1]}</span>
    {:else if display.kind === "digits"}
      <svg viewBox="-1 0 58 22" aria-hidden="true">
        {#each display.chars as ch, i (i)}
          {#each "abcdefg" as k (k)}
            {@const lit = ch !== null && (SEGMENTS[ch] ?? "").includes(k)}
            <polygon
              class:blink={lit && display.blink && i === 0}
              points={segment(k, X[i] ?? 0)}
              fill={lit ? (display.bad ? "var(--seg-bad)" : "var(--seg)") : "var(--seg-off)"}
            />
          {/each}
        {/each}
        <rect x="27.3" y="6" width="1.8" height="1.8" fill={display.bad ? "var(--seg-bad)" : "var(--seg)"} />
        <rect x="27.3" y="14" width="1.8" height="1.8" fill={display.bad ? "var(--seg-bad)" : "var(--seg)"} />
      </svg>
    {/if}
  </button>
  <div class="buttons">
    {#if won}
      <button class="key won" data-tutorial="win" onclick={won} {disabled} title={t.game.iWon}>
        {t.game.iWon}
      </button>
    {:else}
      <button
        class="key say"
        title={t.game.sayHint}
        aria-label={t.game.say}
        {disabled}
        onclick={() => submit(false)}
      >
        <svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
          <path fill="currentColor" d="M1 6h2v4H1zM3 5h2v6H3zM5 4h2v8H5zM7 3h2v10H7zM9 2h2v12H9z" />
          <path fill="currentColor" d="M3 10h2v4H3z" opacity="0.7" />
          <path fill="currentColor" d="M12 5h1v1h-1zM13 4h1v1h-1zM12 10h1v1h-1zM13 11h1v1h-1zM13 7h2v2h-2z" />
        </svg>
      </button>
      <button
        class="key lay"
        title={t.game.sayLayHint}
        aria-label={t.game.sayLay}
        {disabled}
        onclick={() => submit(true)}
        style:background-image="url({cardBack})"
      ></button>
    {/if}
  </div>
</div>

<style>
  /* inert: dimmer, nothing reacts */
  .clock.disabled,
  .clock:has(:global(.barred)) {
    filter: saturate(0.55) brightness(0.8);
  }
  .clock.behind {
    pointer-events: none;
  }
  .clock.disabled button {
    cursor: default;
    pointer-events: none;
  }
  /* a chunky handheld device: riveted dark steel, a recessed LCD behind glass, two keys */
  .clock {
    position: absolute;
    /* in the corner of the whole room, not of the square (ui/Square) */
    right: calc(2cqmin - var(--out-x));
    bottom: calc(2cqmin - var(--out-y));
    z-index: 8;
    display: grid;
    grid-template-columns: auto auto;
    gap: 1.2cqmin;
    padding: 1.8cqmin 2cqmin;
    /* flat steel with hard pixel bevels */
    background: #3a3152;
    border: 0.5cqmin solid #07050c;
    box-shadow:
      inset 0.45cqmin 0.45cqmin 0 #5e5384,
      inset -0.45cqmin -0.45cqmin 0 #1f1930,
      0 0.8cqmin 0 #07050c;
  }
  .screw {
    position: absolute;
    width: 1.2cqmin;
    aspect-ratio: 1;
    background: linear-gradient(135deg, #d8d0ee 0 50%, #4a4166 50% 100%);
    border: 0.2cqmin solid #07050c;
  }
  .tl {
    left: 0.6cqmin;
    top: 0.6cqmin;
  }
  .tr {
    right: 0.6cqmin;
    top: 0.6cqmin;
  }
  .bl {
    left: 0.6cqmin;
    bottom: 0.6cqmin;
  }
  .br {
    right: 0.6cqmin;
    bottom: 0.6cqmin;
  }
  .lcd {
    position: relative;
    width: 22cqmin;
    height: 10.5cqmin;
    padding: 0 1.2cqmin;
    display: grid;
    place-items: center;
    background: var(--lcd);
    border: 0.45cqmin solid #07050c;
    box-shadow:
      inset 0 0.6cqmin 0 #000,
      0 0.45cqmin 0 #5e5384;
    cursor: pointer;
    overflow: hidden;
  }
  /* glare on the glass */
  .lcd::after {
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
    /* a hard glare stripe on the glass */
    background: linear-gradient(160deg, transparent 0 8%, rgb(255 255 255 / 9%) 8% 18%, transparent 18%);
  }
  .on .lcd {
    background: #07120a;
  }
  .lcd svg {
    width: 100%;
    height: 72%;
    filter: drop-shadow(0 0 0.25cqmin rgb(108 240 138 / 45%));
  }
  .phrase {
    font: 3cqmin/0.9 var(--font-term);
    color: var(--seg);
    text-transform: uppercase;
    text-shadow: 0 0 1cqmin rgb(108 240 138 / 50%);
  }
  .blink {
    animation: blink 1s steps(1) infinite;
  }
  @keyframes blink {
    50% {
      opacity: 0;
    }
  }
  .buttons {
    display: grid;
    gap: 1cqmin;
    align-content: center;
  }
  .key {
    width: 5.2cqmin;
    aspect-ratio: 1;
    padding: 0;
    display: grid;
    place-items: center;
    border: 0.4cqmin solid #07050c;
    cursor: pointer;
    transition: transform 50ms steps(1);
  }
  /* a white plastic key with a megaphone */
  .say {
    color: #2b2438;
    background: #e8e4f2;
    box-shadow:
      inset 0 0.35cqmin 0 #ffffff,
      inset 0 -0.35cqmin 0 #b4adc8,
      0 0.45cqmin 0 #07050c;
  }
  .say svg {
    width: 68%;
    height: 68%;
  }
  /* a real card: press it to lay your card */
  .lay {
    background-size: cover;
    background-position: center;
    image-rendering: pixelated;
    box-shadow:
      0 0.3cqmin 0 #b8a04a,
      0 0.6cqmin 0 #07050c;
  }
  /* out of cards: one tall gold key in the place of both, no wider than they are */
  .won {
    height: calc(5.2cqmin * 2 + 1cqmin);
    aspect-ratio: auto;
    padding: 0;
    line-height: 1.6;
    text-align: center;
    color: #2a1d05;
    font: 700 1.35cqmin/1.6 var(--font-pix);
    background: #e6c35c;
    border-color: #6e5414;
    box-shadow:
      inset 0 0.35cqmin 0 #fff3c4,
      inset 0 -0.6cqmin 0 #b48b2a,
      0 0.45cqmin 0 #07050c;
    animation: shine 1.4s steps(4) infinite;
  }
  @keyframes shine {
    50% {
      filter: brightness(1.25);
      box-shadow:
        inset 0 0.35cqmin 0 #fff3c4,
        inset 0 -0.6cqmin 0 #b48b2a,
        0 0 2.4cqmin rgb(230 195 92 / 70%);
    }
  }
  .key:hover {
    filter: brightness(1.08);
  }
  .key:active {
    transform: translateY(0.45cqmin);
    box-shadow: none;
  }
</style>
