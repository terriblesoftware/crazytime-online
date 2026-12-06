<script lang="ts">
  import type { ClockType } from "$protocol/generated/ClockType";
  import { clockArtUrl } from "$theme/art/scans";

  /**
   * A rule's text, drawn like the printed rule cards: a rule about a clock type shows that clock's
   * painting in a round cut-out, a rule about a time shows split-flap digits. Display only: the
   * server's English description is the source, nothing here decides anything.
   */
  let { text }: { text: string } = $props();

  const CLOCKS: readonly ClockType[] = [
    "Sun",
    "Hourglass",
    "Chinese",
    "Yellow",
    "Purple",
    "Watch",
    "Atomic",
    "TimeMachine",
  ];

  const face = $derived.by(() => {
    const type = /^(.*) of type (\w+)$/.exec(text);
    const clock = CLOCKS.find((c) => c === type?.[2]);
    if (type && clock) return { kind: "clock" as const, lead: type[1] ?? "", clock };
    const time = /^(.*?) shows? (\w\w):(\w\w)$/.exec(text);
    if (time)
      return {
        kind: "time" as const,
        lead: (time[1] ?? "").replace(/cards$/, "card"),
        digits: `${time[2] ?? ""}${time[3] ?? ""}`,
      };
    return { kind: "text" as const };
  });
</script>

{#if face.kind === "clock"}
  <span class="lead">{face.lead}</span>
  <span
    class="picture"
    role="img"
    aria-label={face.clock}
    style:background-image="url({clockArtUrl(face.clock)})"
  ></span>
{:else if face.kind === "time"}
  <span class="lead">{face.lead} shows</span>
  <span class="flaps" aria-label={`${face.digits.slice(0, 2)}:${face.digits.slice(2)}`}>
    {#each face.digits as d, i (i)}<span class="flap" class:gap={i === 2}>{d === "x" ? "·" : d}</span>{/each}
  </span>
{:else}
  {text}
{/if}

<style>
  .lead {
    display: block;
  }
  .picture {
    display: block;
    width: 64%;
    aspect-ratio: 1;
    margin: 0.35em auto 0;
    border-radius: 50%;
    /* the painting, without the card's white border (it is 91% of the card) */
    background-size: 165%;
    background-position: 50% 51.4%;
    border: 0.18em solid #fff;
    box-shadow:
      0 0 0 2px #1d1826,
      0 0.15em 0 #1d1826;
  }
  .flaps {
    display: flex;
    justify-content: center;
    gap: 0.12em;
    margin-top: 0.3em;
  }
  .flap {
    min-width: 1.05em;
    padding: 0.1em 0.05em;
    border-radius: 0.18em;
    background: linear-gradient(#2b2a31 0 50%, #111015 50%);
    color: #fff;
    font: 700 1.35em/1.1 var(--font-pix);
    text-align: center;
    box-shadow: 0 0.1em 0 #000;
  }
  .flap.gap {
    margin-left: 0.25em;
  }
</style>
