<script lang="ts">
  import { handSvg, playerColour } from "$theme/art/hands";
  import { botLevel, type SeatRow } from "$ui/panel.svelte";
  import { t } from "$i18n/en";

  /** one player in the match tab: their hand in their own colour, their name and their pile */
  let { seat }: { seat: SeatRow } = $props();

  // two cards to an edge; past sixteen the pile only counts on
  const edges = $derived(Math.min(8, Math.ceil(seat.cards / 2)));
</script>

<li class:me={seat.you} class:off={seat.offline} style:--c={playerColour(seat.skin)}>
  <span class="face" aria-hidden="true">
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own hand art -->
    <i>{@html handSvg("palm", seat.skin)}</i>
    <b>{seat.n}</b>
  </span>
  <span class="who">
    {seat.name}
    {#if seat.you}<em>{t.lobby.you}</em>{/if}
    {#if seat.bot}<small>{t.lobby.botDifficulty(botLevel(seat.bot))}</small>{/if}
    {#if seat.offline}<small>{t.lobby.offline}</small>{/if}
  </span>
  <span class="cards" class:few={seat.cards <= 3} title={t.sidebar.cards(seat.cards)}>
    <span class="pile" aria-hidden="true">
      {#each { length: edges }, i (i)}<u style:bottom="{i * 3}px"></u>{/each}
    </span>
    <b>{seat.cards}</b>
  </span>
</li>

<style>
  li {
    display: grid;
    grid-template-columns: 42px 1fr auto;
    align-items: center;
    gap: 10px;
    min-height: 48px;
    padding-right: 9px;
    background: linear-gradient(90deg, color-mix(in srgb, var(--c) 30%, #1d1630), #1d1630 65%);
    border: 2px solid #07050c;
    box-shadow: inset 0 2px 0 #392f52;
  }
  .me {
    border-color: var(--accent);
    box-shadow: inset 0 2px 0 #5c4a92;
  }
  .off {
    opacity: 0.45;
  }
  .face {
    position: relative;
    align-self: stretch;
    overflow: hidden;
    background: color-mix(in srgb, var(--c) 78%, #000);
    box-shadow:
      inset 0 -8px 0 rgb(0 0 0 / 18%),
      2px 0 0 #07050c;
  }
  i {
    position: absolute;
    left: 9px;
    top: 5px;
    width: 27px;
  }
  i :global(svg) {
    display: block;
    width: 100%;
    height: auto;
  }
  .face b {
    position: absolute;
    left: 0;
    top: 0;
    padding: 0 4px;
    background: #07050c;
    font: 13px var(--font-term);
    color: #cfc6e4;
  }
  .who {
    min-width: 0;
    padding: 4px 0;
    overflow-wrap: anywhere;
  }
  em {
    font-style: normal;
    color: var(--muted);
  }
  small {
    display: block;
    font: 9px var(--font-pix);
    color: #a99fc0;
  }
  .cards {
    display: flex;
    align-items: flex-end;
    gap: 6px;
    color: #cfc6e4;
  }
  .cards b {
    min-width: 2ch;
    font: 24px/0.9 var(--font-term);
    text-align: right;
  }
  .few b {
    color: var(--star);
  }
  .pile {
    position: relative;
    width: 22px;
    height: 25px;
  }
  u {
    position: absolute;
    left: 0;
    width: 100%;
    height: 3px;
    background: #2d5fae;
    box-shadow:
      inset 0 1px 0 #e2b935,
      0 1px 0 #10183c;
  }
</style>
