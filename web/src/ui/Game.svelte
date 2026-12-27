<script lang="ts">
  import { session } from "$app/session.svelte";
  import { isHost, type LobbyModel } from "$model/model";
  import Rules from "$ui/Rules.svelte";
  import Sidebar from "$ui/Sidebar.svelte";
  import Square from "$ui/Square.svelte";
  import AnomalyDialog from "$ui/AnomalyDialog.svelte";
  import InviteDialog from "$ui/InviteDialog.svelte";
  import SpectateDialog from "$ui/SpectateDialog.svelte";
  import { reading } from "$ui/reading.svelte";
  import { RULES_MAX, SIDE_MAX, sideLayout } from "$ui/sideLayout";
  import { anomaly, panel, spectate } from "$ui/panel.svelte";

  let { lobby }: { lobby: LobbyModel } = $props();
  let shell: HTMLElement | undefined = $state();
  let size = $state(0);

  // the columns beside the table (ui/sideLayout)
  let side = $state({ width: SIDE_MAX, zoom: 1 });

  $effect(() => {
    const element = shell;
    if (!element) return;
    const larger = reading.largePanels;
    const folded = panel.collapsed;
    const measure = () => {
      const layout = sideLayout(element.clientWidth, element.clientHeight, { larger, folded });
      side = layout.side;
      size = layout.table;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  });
</script>

<div
  class="game"
  bind:this={shell}
  style:--square="{size}px"
  style:--rules-max="{RULES_MAX}px"
  style:--side-width="{side.width}px"
  style:--side-zoom={side.zoom}
>
  <Rules rules={lobby.game.rules} host={isHost(lobby)} waiting={lobby.game.match === null} />
  <main class="stage">
    <Square {lobby} />
  </main>
  <Sidebar {lobby} />
</div>
{#if session.invitedElsewhere}<InviteDialog from={lobby.code} to={session.invitedElsewhere} />
{:else if spectate.asking}<SpectateDialog />{/if}
{#if anomaly.asking}<AnomalyDialog />{/if}

<style>
  .game {
    display: grid;
    /* the rules column up to its widest, then any width left over goes round the table */
    grid-template-columns: minmax(180px, var(--rules-max)) minmax(var(--square), 1fr) auto;
    height: 100%;
    min-height: 0;
  }
  .stage {
    /* (what is centred on the table hangs in here: ui/RuleReveal) */
    position: relative;
    min-width: 0;
  }
</style>
