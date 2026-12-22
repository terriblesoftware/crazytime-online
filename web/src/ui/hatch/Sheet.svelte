<script lang="ts">
  import RuleFace from "$ui/RuleFace.svelte";
  import type { RuleSide } from "$ui/ruleWording";

  /** one printed rule card, `size` wide */
  let { text, side, size }: { text: string; side: RuleSide; size: number } = $props();
</script>

<span class="sheet" style:width="{size}px" style:height="{size}px"><RuleFace {text} {side} /></span>

<style>
  .sheet {
    position: relative;
    display: block;
    border-radius: 6.7%;
    user-select: none;
    box-shadow:
      0 0 0 1.5px #1b1126,
      inset 1px 1px 0 rgb(255 255 255 / 55%);
  }
</style>
