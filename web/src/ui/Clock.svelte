<script lang="ts">
  import { readTypedDigits } from "$protocol/counts";
  import type { ClockState } from "$input/clock";

  let {
    clock,
    shake,
    turnOn,
    submit,
  }: { clock: ClockState; shake: number; turnOn: () => void; submit: (lay: boolean) => void } = $props();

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
  $effect(() => {
    if (shake > 0 && lcd) {
      lcd.animate(
        [
          { transform: "translateX(-0.6cqmin)" },
          { transform: "translateX(0.6cqmin)" },
          { transform: "none" },
        ],
        {
          duration: 150,
          easing: "steps(3)",
        },
      );
    }
  });
</script>

<div class="clock pix">
  <button
    class="lcd"
    bind:this={lcd}
    onclick={() => (clock.on ? undefined : turnOn())}
    aria-label="Count clock"
    title={clock.on ? "" : "Click, Space or your pile to turn on the clock"}
  >
    {#if display.kind === "phrase"}
      <span class="phrase">the name<br />of this rule</span>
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
    <button
      title="Say only, keep your card (Shift+Enter)"
      aria-label="Say only"
      onclick={() => submit(false)}
    >
      <svg viewBox="0 0 16 16" shape-rendering="crispEdges">
        <path
          fill="currentColor"
          d="M2 6h3v4H2zM5 5h2v6H5zM7 4h2v8H7zM9 3h2v10H9zM12 6h1v4h-1zM14 4h1v8h-1z"
        />
      </svg>
    </button>
    <button title="Say and lay card (Enter)" aria-label="Say and lay card" onclick={() => submit(true)}>
      <svg viewBox="0 0 16 16" shape-rendering="crispEdges">
        <path fill="currentColor" fill-rule="evenodd" d="M3 2h10v12H3zM4 3v10h8V3z" /><path
          fill="currentColor"
          d="M7 5h2v2h2v2H9v2H7V9H5V7h2z"
        />
      </svg>
    </button>
  </div>
</div>

<style>
  .clock {
    position: absolute;
    right: 2.5cqmin;
    bottom: 2.5cqmin;
    z-index: 8;
    display: grid;
    grid-template-columns: auto auto;
    gap: 0.9cqmin;
    padding: 1cqmin;
  }
  .lcd {
    width: 21cqmin;
    height: 9.5cqmin;
    padding: 0 1cqmin;
    display: grid;
    place-items: center;
    background: var(--lcd);
    border: 0.5cqmin solid #24202f;
    box-shadow:
      inset 0 0 0 0.3cqmin #000,
      inset 0 0 3cqmin rgb(108 240 138 / 6%);
    cursor: pointer;
  }
  .lcd svg {
    width: 100%;
    height: 72%;
    filter: drop-shadow(0 0 0.6cqmin rgb(108 240 138 / 35%));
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
    gap: 0.8cqmin;
    align-content: center;
  }
  .buttons button {
    width: 4.4cqmin;
    aspect-ratio: 1;
    padding: 0;
    display: grid;
    place-items: center;
    background: #d8d2e6;
    color: var(--ink);
    border: 0.35cqmin solid var(--frame-hi);
    box-shadow: inset 0 -0.4cqmin 0 #8f88a6;
  }
  .buttons button:active {
    box-shadow: none;
    transform: translateY(0.3cqmin);
  }
  .buttons svg {
    width: 70%;
    height: 70%;
  }
</style>
