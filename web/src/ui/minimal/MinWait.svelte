<script lang="ts">
  import { session } from "$app/session.svelte";
  import { isSpectating, type LobbyModel } from "$model/model";
  import { MIN_SEATS } from "$model/seats";
  import { t } from "$i18n/en";
  import Icon from "$ui/minimal/Icon.svelte";
  import { play } from "$ui/play.svelte";

  /**
   * What everyone is waiting for, between matches and rounds (minimal look), with the host's keys to
   * start and to pause. It stands in the display while there is nothing to type, so it covers no
   * card; whoever watches has it where the controls would be. Always two lines, each on one row,
   * so nothing jumps as the state changes.
   */
  let { lobby, keys = true }: { lobby: LobbyModel; keys?: boolean } = $props();
  const W = t.min.wait;

  const view = $derived.by(() => {
    const { match } = lobby.game;
    if (!match) {
      const m = play.matchState(lobby);
      return {
        text: m.next === null || m.few !== null || m.paused ? W.nextMatch : W.matchIn(m.next),
        note:
          m.few !== null
            ? W.few(m.few, MIN_SEATS)
            : m.paused
              ? W.paused
              : m.next !== null
                ? W.byItself
                : m.host
                  ? W.hostStarts
                  : W.forHost,
        go: m.host ? W.startMatch : null,
        can: m.canStart,
        start: () => session.send("StartMatch"),
        pause: m.pause,
        paused: m.paused,
      };
    }
    if (!match.round) {
      const r = play.roundState(lobby);
      return {
        text: r.next === null || r.paused ? W.nextRound : W.roundIn(r.next),
        note: r.paused ? W.paused : r.next !== null ? W.byItself : r.start ? W.hostRound : W.forHost,
        go: r.host ? W.startRound : null,
        can: r.start,
        start: () => session.send("StartRound"),
        pause: r.pause,
        paused: r.paused,
      };
    }
    return {
      text: W.watching,
      note: isSpectating(lobby) ? W.roundOn : W.dealtIn,
      go: null,
      can: false,
      start: () => undefined,
      pause: false,
      paused: false,
    };
  });
</script>

<div class="wait">
  <p>
    <strong>{view.text}</strong>
    <span>{view.note}</span>
  </p>
  {#if keys && view.pause}
    <button
      class="m-btn"
      aria-label={view.paused ? W.resume : W.pause}
      onclick={() => session.send({ SetAutoStartPaused: !view.paused })}
    >
      <Icon name={view.paused ? "play" : "pause"} size={18} />
    </button>
  {/if}
  {#if keys && view.go}
    <button class="m-btn primary" aria-label={view.go} disabled={!view.can} onclick={view.start}>
      {W.start}
    </button>
  {/if}
</div>

<style>
  .wait {
    display: flex;
    align-items: center;
    gap: 7px;
    width: 100%;
    height: 100%;
  }
  p {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 2px;
    margin: 0;
    font: 500 calc(13px * var(--k, 1)) / 1.25 var(--m-font);
    color: var(--m-muted);
  }
  strong,
  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  strong {
    font: 700 calc(16px * var(--k, 1)) / 1.2 var(--m-font);
    font-variant-numeric: tabular-nums;
    color: var(--m-text);
  }
  .wait .m-btn {
    flex: none;
    align-self: stretch;
    min-height: 0;
    padding: 0 calc(16px * var(--k, 1));
    border-radius: 10px;
    font-size: calc(15px * var(--k, 1));
  }
</style>
