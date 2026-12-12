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

  // the square takes the full height; the rules column gets every remaining pixel (D52)
  $effect(() => {
    const element = shell;
    if (!element) return;
    const measure = () => {
      const side = element.querySelector<HTMLElement>(":scope > aside.side");
      const sideWidth = (side?.offsetWidth ?? 0) + 16;
      size = Math.max(260, Math.min(element.clientHeight - 16, element.clientWidth - sideWidth - 210));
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

<div class="game" bind:this={shell} style:--square="{size}px">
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
    grid-template-columns: minmax(180px, 1fr) var(--square) auto;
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
