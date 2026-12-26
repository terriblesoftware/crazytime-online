<script lang="ts">
  import { handSvg } from "$theme/art/hands";
  import { botWords, type SeatRow } from "$ui/panel.svelte";
  import { t } from "$i18n/en";
  import PixelText from "$ui/PixelText.svelte";
  import CardTube from "$ui/CardTube.svelte";

  /**
   * one player in the match tab: their hand, their name, and how many cards
   * they have left: the number, and a glass tube as full as that is of the biggest pile (`most`)
   */
  let { seat, most }: { seat: SeatRow; most: number } = $props();
</script>

<li class:me={seat.you} class:off={seat.offline} class:robot={seat.skin === "Robot"}>
  <span class="face" aria-hidden="true">
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own hand art -->
    <i>{@html handSvg("palm", seat.skin)}</i>
    <b>{seat.n}</b>
  </span>
  <span class="who">
    {seat.name}
    {#if seat.you}<em>{t.lobby.you}</em>{/if}
    {#if seat.bot}<small class="plays"><PixelText text={botWords(seat.bot, t.lobby.botPlays)} /></small>{/if}
    {#if seat.offline}<small>{t.lobby.offline}</small>{/if}
  </span>
  <span class="cards" class:few={seat.cards <= 3} title={t.sidebar.cards(seat.cards)}>
    <CardTube level={seat.cards / most} seed={seat.id} />
    <b>{seat.cards}</b>
  </span>
</li>

<style>
  li {
    --c: #7a66a8;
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
  .robot {
    --c: #5b7478;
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
  .face i {
    position: absolute;
    left: 9px;
    top: 5px;
    width: 27px;
  }
  .face i :global(svg) {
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
    color: var(--print);
  }
  .cards {
    display: flex;
    align-items: center;
    gap: 7px;
    color: #cfc6e4;
  }
  .cards b {
    min-width: 2ch;
    font: 24px/0.9 var(--font-term);
    text-align: right;
  }
  :global(:root.big-text) .who {
    font-size: 16px;
  }
  :global(:root.big-text) small {
    font-size: 10px;
    letter-spacing: -0.06em;
    /* (its own breaks only) */
    white-space: pre;
  }
  :global(:root.big-text) .cards b {
    font-size: 30px;
  }
  .few b {
    color: var(--star);
  }
  /* (two levels go on two lines) */
  .plays {
    white-space: pre-line;
  }
</style>
