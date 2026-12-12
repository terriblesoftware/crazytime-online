<script lang="ts">
  import { isHost, type LobbyModel } from "$model/model";
  import Rules from "$ui/Rules.svelte";
  import Sidebar from "$ui/Sidebar.svelte";
  import Square from "$ui/Square.svelte";
  import SpectateDialog from "$ui/SpectateDialog.svelte";
  import { spectate } from "$ui/panel.svelte";

  let { lobby }: { lobby: LobbyModel } = $props();
  let shell: HTMLElement | undefined = $state();
  let size = $state(0);

  /**
   * the rules column's narrowest (two rule cards side by side) and widest (wider only grows the
   * machine under the rack, squeezing the rack); the table gets the rest (D52, D98)
   */
  const RULES_MIN = 280;
  const RULES_MAX = 380;

  // the square takes the full height, as long as the rules column keeps its narrowest
  $effect(() => {
    const element = shell;
    if (!element) return;
    const measure = () => {
      const side = element.querySelector<HTMLElement>(":scope > aside.side");
      const sideWidth = (side?.offsetWidth ?? 0) + 16;
      size = Math.max(260, Math.min(element.clientHeight - 16, element.clientWidth - sideWidth - RULES_MIN));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    const side = element.querySelector(":scope > aside.side");
    if (side) observer.observe(side);
    return () => {
      observer.disconnect();
    };
  });
</script>

<div class="game" bind:this={shell} style:--square="{size}px" style:--rules-max="{RULES_MAX}px">
  <Rules rules={lobby.game.rules} host={isHost(lobby)} />
  <main class="stage">
    <Square {lobby} />
  </main>
  <Sidebar {lobby} />
</div>
{#if spectate.asking}<SpectateDialog />{/if}

<style>
  .game {
    display: grid;
    /* the rules column up to its widest, then any width left over goes round the table */
    grid-template-columns: minmax(180px, var(--rules-max)) minmax(var(--square), 1fr) auto;
    height: 100%;
    min-height: 0;
  }
  .stage {
    display: grid;
    place-items: center;
    min-width: 0;
    padding: 8px 0;
  }
</style>
