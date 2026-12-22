<script lang="ts">
  import type { HandSkin } from "$protocol/generated/HandSkin";
  import FlatHand from "$ui/minimal/FlatHand.svelte";

  /** A player's picture in lists: their flat hand coming up into a disc. */
  let { skin, size }: { skin: HandSkin | undefined; size: number } = $props();
</script>

<span class="disc" style:width="{size}px" style:height="{size}px"><span><FlatHand {skin} /></span></span>

<style>
  .disc {
    position: relative;
    display: block;
    flex: none;
    overflow: hidden;
    border-radius: 50%;
    background: var(--m-raised);
  }
  .disc > span {
    position: absolute;
    left: 21%;
    top: 14%;
    width: 58%;
    height: 106%;
  }
</style>
