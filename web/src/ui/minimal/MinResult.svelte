<script lang="ts">
  import { session } from "$app/session.svelte";
  import { playerName, type LobbyModel } from "$model/model";
  import { t } from "$i18n/en";
  import HandDisc from "$ui/minimal/HandDisc.svelte";
  import Icon from "$ui/minimal/Icon.svelte";
  import MinWait from "$ui/minimal/MinWait.svelte";
  import { verdictRows } from "$ui/minimal/verdictRows";
  import { play } from "$ui/play.svelte";

  /**
   * How a round or a match ended (D105): who takes the cards, the reason, what was expected and who
   * reported it; or the final count; and what starts the next one. On a desktop in front of the
   * table (D106), where only the part with the keys stays once the rest is closed; where there is no
   * room for that, over the keys, which do nothing then, so the table stays in view. The log has the
   * whole trace (unless the host turned it off).
   */
  let { lobby, over }: { lobby: LobbyModel; over: "table" | "keys" } = $props();
  const name = (id: number) => playerName(lobby, id);
  const match = $derived(lobby.game.match);
  const end = $derived(play.showVerdict && match && !match.round ? match.lastRoundEnd : null);
  const verdict = $derived(end ? verdictRows(end, name) : null);

  /** (in front of the table only when nothing else comes: the winner there first, then a new rule) */
  const waits = $derived(over === "table" && (play.winnerFirst || play.reveals.length > 0));
  const won = $derived(
    !match &&
      !waits &&
      play.showWinner &&
      lobby.game.lastMatchEnd &&
      typeof lobby.game.lastMatchEnd === "object"
      ? lobby.game.lastMatchEnd.PlayerWonMatch
      : null,
  );
  /** the winner, then everyone by the cards they had left */
  const count = $derived(
    won === null
      ? []
      : [...lobby.game.lastMatchSeats].sort(
          (a, b) => Number(b.id === won) - Number(a.id === won) || a.hidden - b.hidden,
        ),
  );
  /** between rounds with nothing (more) to tell: just what starts the next one */
  const bare = $derived(
    over === "table" &&
      !session.scripted &&
      match !== null &&
      !match.round &&
      !play.showVerdict &&
      play.splash === null,
  );
  const skin = (id: number) => lobby.players.find((p) => p.id === id)?.skin;
  function close() {
    play.showVerdict = false;
    play.showWinner = false;
  }
</script>

{#if bare}
  <div class="result over-table bare"><div class="next"><MinWait {lobby} stacked /></div></div>
{:else if verdict || count.length > 0}
  <div
    class="result over-{over}"
    class:verdict={verdict !== null}
    class:final={verdict === null}
    data-tutorial={verdict === null ? undefined : "verdict"}
    role="status"
  >
    <button class="close dismiss" aria-label={t.min.close} onclick={close}>
      <Icon name="close" size={18} />
    </button>
    <div class="body">
      {#if verdict}
        <h2>{verdict.title}</h2>
        <dl>
          {#each verdict.rows as row (row.label)}
            <dt>{row.label}</dt>
            <dd>
              {row.text}{#if row.note}<small>{row.note}</small>{/if}
            </dd>
          {/each}
        </dl>
        {#if verdict.rows.length > 0 && lobby.settings.match_log}
          <p>{verdict.others > 0 ? t.min.verdict.others(verdict.others) : t.min.verdict.log}</p>
        {:else if verdict.others > 0}
          <p>{t.min.verdict.othersNoLog(verdict.others)}</p>
        {/if}
      {:else}
        <ol>
          {#each count as seat (seat.id)}
            <li class:first={seat.id === won}>
              <HandDisc skin={skin(seat.id)} size={seat.id === won ? 40 : 30} />
              <b>{name(seat.id)}</b>
              <span aria-label={t.sidebar.cards(seat.hidden)}>
                {seat.hidden === 0 ? t.min.noCards : seat.hidden}
              </span>
            </li>
          {/each}
        </ol>
      {/if}
    </div>
    <!-- (the tutorial goes on by itself) -->
    {#if !session.scripted}
      <div class="next"><MinWait {lobby} stacked={over === "table"} /></div>
    {/if}
  </div>
{/if}

<style>
  .result {
    position: absolute;
    inset: 0;
    z-index: 6;
    display: flex;
    flex-direction: column;
    container-type: inline-size;
    border-radius: var(--result-r, 22px);
    background: var(--m-surface);
    animation: up 240ms cubic-bezier(0.2, 0.9, 0.3, 1);
  }
  @keyframes up {
    from {
      opacity: 0;
      visibility: hidden;
      translate: 0 32px;
    }
  }
  .over-table {
    z-index: 11;
    width: min(430px, calc(100% - 24px));
    height: fit-content;
    /* its start key is where it always is (--key-y, set by MinGame: how far under the table's middle);
       the card grows upwards from there */
    --foot: calc(50% - var(--key-y) - 24px - 22px * var(--ks));
    inset: auto 0 var(--foot);
    max-height: calc(100% - var(--foot) - 12px);
    margin: 0 auto;
    border-radius: 24px;
    box-shadow:
      inset 0 0 0 1.5px var(--m-line),
      0 16px 40px var(--m-shade);
    --k: 1;
  }
  .over-table .body {
    padding: 20px 20px 14px;
  }
  .over-table .next {
    height: auto;
    margin: 0 12px 12px;
    padding: 12px;
  }
  /* (not for a moment that is over at once) */
  .bare {
    width: 300px;
    animation-delay: 300ms;
    animation-fill-mode: backwards;
  }
  .over-table.bare .next {
    margin-top: 12px;
  }
  .body {
    flex: 1;
    min-height: 0;
    overflow: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--m-line) transparent;
    padding: calc(16px * var(--k, 1)) calc(16px * var(--k, 1)) 8px;
  }
  .final .body {
    padding: calc(10px * var(--k, 1)) calc(10px * var(--k, 1)) 8px;
  }
  .close {
    position: absolute;
    right: 8px;
    top: 8px;
    z-index: 1;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border: 0;
    border-radius: 12px;
    background: none;
    color: var(--m-muted);
    cursor: pointer;
  }
  .close:focus-visible {
    outline: 2px solid var(--m-accent);
  }
  h2 {
    margin: 0 36px calc(12px * var(--k, 1)) 0;
    font: 900 max(19px, calc(23px * var(--k, 1))) / 1.12 var(--m-font);
    letter-spacing: -0.02em;
    text-wrap: balance;
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: calc(9px * var(--k, 1)) 14px;
    margin: 0;
    font: 600 max(13px, calc(15px * var(--k, 1))) / 1.35 var(--m-font);
  }
  dt {
    font-weight: 500;
    color: var(--m-muted);
  }
  dd {
    min-width: 0;
    margin: 0;
    overflow-wrap: anywhere;
  }
  small {
    display: block;
    font: inherit;
    font-weight: 500;
    color: var(--m-muted);
  }
  p {
    margin: calc(12px * var(--k, 1)) 0 0;
    font: 500 13px/1.3 var(--m-font);
    color: var(--m-muted);
  }
  ol {
    display: grid;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 38px;
    padding: 0 14px 0 13px;
    font: 700 15px/1.2 var(--m-font);
    font-variant-numeric: tabular-nums;
  }
  li b {
    flex: 1;
    min-width: 0;
    font-weight: inherit;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .first {
    min-height: 54px;
    margin-bottom: 4px;
    /* clear of the close key, which sits on the bar's end */
    padding: 0 46px 0 8px;
    border-radius: 14px;
    background: var(--m-accent);
    color: var(--m-on-accent);
    font-size: 17px;
  }
  .first span:last-child {
    font-size: 13px;
    font-weight: 600;
  }
  .final .close {
    top: calc(10px * var(--k, 1) + 7px);
    right: calc(10px * var(--k, 1) + 4px);
    color: var(--m-on-accent);
  }
  .next {
    flex: none;
    height: calc(68px * var(--k, 1));
    margin: 0 8px 8px;
    padding: 7px 7px 7px 14px;
    border-radius: 14px;
    background: var(--m-bg);
  }
  /* a narrow panel: the name first */
  @container (max-width: 290px) {
    .first span:last-child {
      display: none;
    }
  }
</style>
