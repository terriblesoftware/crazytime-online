<script lang="ts">
  import { ruleSentence } from "$ui/minimal/plain";
  import type { RuleSide } from "$ui/ruleWording";

  /** A rule card's words as a sentence, its key phrase bold. */
  let { english, side }: { english: string; side: RuleSide } = $props();
</script>

<!-- one line on purpose: line breaks here would print as spaces (e.g. before a full stop) -->
<!-- prettier-ignore -->
<span>{#each ruleSentence(english, side) as piece, i (i)}{#if piece.hot}<b>{piece.text}</b>{:else}{piece.text}{/if}{/each}</span>
