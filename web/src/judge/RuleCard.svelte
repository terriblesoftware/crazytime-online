<script lang="ts">
  import { ruleArtUrl } from "$theme/art/scans";
  import RuleText from "$ui/RuleText.svelte";
  import { ruleWording, type RuleSide } from "$ui/ruleWording";

  /** One side of a rule card, like ui/RuleFace but on its own: that one needs the whole game around it. */
  let { english, side }: { english: string; side: RuleSide } = $props();
  const wording = $derived(ruleWording(english, side));
  /** the panel with the words: [top, bottom], in hundredths of the card */
  const panel = $derived(
    wording.clock ? [16, wording.box[3] * 100] : wording.digits ? [22, 78] : [17, 83],
  ) satisfies number[];
  /** letters as large as the panel holds (they are about half as wide as high) */
  const size = $derived.by(() => {
    const letters = wording.words.reduce((n, piece) => n + piece.text.length, wording.advanced ? 22 : 0);
    const height = (panel[1] ?? 0) - (panel[0] ?? 0) - (wording.digits ? 22 : 0);
    // (the time's tiles are 8.92 em wide)
    return Math.min(wording.digits ? 8 : 13, Math.sqrt((74 * height) / (letters * 0.72)));
  });
</script>

<span class="card m-card" style:background-image="url({ruleArtUrl(wording.art)})">
  <span class="panel" style:top="{panel[0]}%" style:height="{(panel[1] ?? 0) - (panel[0] ?? 0)}%">
    <span style:font-size="{size}cqw"><RuleText {wording} /></span>
  </span>
</span>

<style>
  .card {
    position: relative;
    container-type: inline-size;
    width: 100%;
    aspect-ratio: 1;
    background-size: 100% 100%;
  }
  .panel {
    position: absolute;
    left: 10%;
    width: 80%;
    display: grid;
    place-items: center;
    border-radius: 3cqw;
    background: #f3efe9;
    line-height: 1.1;
    text-align: center;
  }
</style>
