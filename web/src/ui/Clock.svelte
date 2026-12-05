<script lang="ts">
  import { readTypedDigits } from "$protocol/counts";
  import type { ClockState } from "$input/clock";
  import { extraArtUrl } from "$theme/art/scans";

  const cardBack = extraArtUrl("back");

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

<div class="clock" class:on={clock.on}>
  <span class="screw tl"></span><span class="screw tr"></span><span class="screw bl"></span><span
    class="screw br"
  ></span>
  <button
    class="lcd"
    bind:this={lcd}
    onclick={() => (clock.on ? undefined : turnOn())}
    aria-label="Count clock"
    title={clock.on ? "" : "Just type a time, or click your pile to lay a card"}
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
      class="key say"
      title="Say only, keep your card (Shift+Enter)"
      aria-label="Say only"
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
      title="Say the typed time and lay card (Enter)"
      aria-label="Say and lay card"
      onclick={() => submit(true)}
      style:background-image="url({cardBack})"
    ></button>
  </div>
</div>

<style>
  /* a chunky handheld device: riveted dark steel, a recessed LCD behind glass, two keys */
  .clock {
    position: absolute;
    right: 2cqmin;
    bottom: 2cqmin;
    z-index: 8;
    display: grid;
    grid-template-columns: auto auto;
    gap: 1.2cqmin;
    padding: 1.8cqmin 2cqmin;
    border-radius: 2cqmin;
    background: var(--noise), radial-gradient(120% 100% at 25% 10%, #5c5379, #352d4c 55%, #1f1930);
    background-blend-mode: overlay, normal;
    box-shadow:
      inset 0 0.35cqmin 0 rgb(255 255 255 / 20%),
      inset 0 -0.5cqmin 0 rgb(0 0 0 / 50%),
      0 0 0 0.35cqmin #120e1a,
      0 1.2cqmin 1.8cqmin rgb(0 0 0 / 55%);
  }
  .screw {
    position: absolute;
    width: 1.2cqmin;
    aspect-ratio: 1;
    border-radius: 50%;
    background:
      linear-gradient(45deg, transparent 44%, #2a2238 45% 56%, transparent 57%),
      radial-gradient(circle at 35% 30%, #d6d0e6, #7d7498 55%, #3b3452);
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
    border: 0;
    border-radius: 1cqmin;
    background: radial-gradient(120% 90% at 50% 120%, rgb(108 240 138 / 5%), transparent 60%), var(--lcd);
    box-shadow:
      inset 0 0.6cqmin 1cqmin rgb(0 0 0 / 95%),
      0 0 0 0.35cqmin #0a0810,
      0 0.3cqmin 0 0.35cqmin rgb(255 255 255 / 12%);
    cursor: pointer;
    overflow: hidden;
  }
  /* glare on the glass */
  .lcd::after {
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(160deg, rgb(255 255 255 / 10%) 0 28%, transparent 29%);
  }
  .on .lcd {
    background: radial-gradient(120% 90% at 50% 120%, rgb(108 240 138 / 11%), transparent 60%), var(--lcd);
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
    gap: 1cqmin;
    align-content: center;
  }
  .key {
    width: 5.2cqmin;
    aspect-ratio: 1;
    padding: 0;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 0.8cqmin;
    cursor: pointer;
    transition:
      transform 60ms,
      box-shadow 60ms;
  }
  /* a white plastic key with a megaphone */
  .say {
    color: #2b2438;
    background: linear-gradient(#f4f1fa, #c9c2da);
    box-shadow:
      inset 0 0.25cqmin 0 #fff,
      0 0.55cqmin 0 #7f7898,
      0 0.55cqmin 0 0.25cqmin #0d0a14,
      0 0.9cqmin 0.8cqmin rgb(0 0 0 / 55%);
  }
  .say svg {
    width: 68%;
    height: 68%;
  }
  /* a real card: press it to lay your card */
  .lay {
    background-size: cover;
    background-position: center;
    box-shadow:
      0 0.3cqmin 0 #b8a04a,
      0 0.55cqmin 0 #6e5a1e,
      0 0.55cqmin 0 0.25cqmin #0d0a14,
      0 0.9cqmin 0.8cqmin rgb(0 0 0 / 55%);
  }
  .key:hover {
    filter: brightness(1.08);
  }
  .key:active {
    transform: translateY(0.5cqmin);
    box-shadow:
      0 0.05cqmin 0 #7f7898,
      0 0 0 0.25cqmin #0d0a14;
  }
</style>
