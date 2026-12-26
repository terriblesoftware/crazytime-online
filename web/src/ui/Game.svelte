<script lang="ts">
  import { isHost, type LobbyModel } from "$model/model";
  import Rules from "$ui/Rules.svelte";
  import Sidebar from "$ui/Sidebar.svelte";
  import Square from "$ui/Square.svelte";
  import AnomalyDialog from "$ui/AnomalyDialog.svelte";
  import SpectateDialog from "$ui/SpectateDialog.svelte";
  import { anomaly, panel, spectate } from "$ui/panel.svelte";

  let { lobby }: { lobby: LobbyModel } = $props();
  let shell: HTMLElement | undefined = $state();
  let size = $state(0);

  /**
   * The rules column must stay readable (the rule being read is shown in it, on the screen under
   * the rack, as wide as the column): at least RULES_MIN wide, the space it gives up included,
   * and no wider than RULES_MAX (more only grows the machine under the rack). On a squarer screen
   * the sidebar narrows first (SIDE_MAX down to SIDE_MIN), then the table gives up the rest; on a
   * wide one nothing changes (D52, D98, D99).
   */
  const RULES_MIN = 356;
  const RULES_MAX = 420;
  const SIDE_MAX = 300;
  /** (the tabs' names still fit, in the pixel font) */
  const SIDE_MIN = 285;
  /** the sidebar's margins */
  const SIDE_MARGIN = 16;
  let sideWidth = $state(SIDE_MAX);

  // the square takes the full height, as long as the rules column keeps its narrowest
  $effect(() => {
    const element = shell;
    if (!element) return;
    const measure = () => {
      const [width, height] = [element.clientWidth, element.clientHeight];
      const full = height - 16;
      // the sidebar narrows before the table shrinks
      sideWidth = Math.max(SIDE_MIN, Math.min(SIDE_MAX, width - full - RULES_MIN - SIDE_MARGIN));
      // folded away, it is as wide as it is folded
      const side = element.querySelector<HTMLElement>(":scope > aside.side");
      const sideOuter = panel.collapsed ? (side?.offsetWidth ?? 0) + SIDE_MARGIN : sideWidth + SIDE_MARGIN;
      size = Math.max(260, Math.min(full, width - sideOuter - RULES_MIN));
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

<div
  class="game"
  bind:this={shell}
  style:--square="{size}px"
  style:--rules-max="{RULES_MAX}px"
  style:--side-width="{sideWidth}px"
>
  <Rules rules={lobby.game.rules} host={isHost(lobby)} waiting={lobby.game.match === null} />
  <main class="stage">
    <Square {lobby} />
  </main>
  <Sidebar {lobby} />
</div>
{#if spectate.asking}<SpectateDialog />{/if}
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
    display: grid;
    place-items: center;
    min-width: 0;
    padding: 8px 0;
  }
</style>
