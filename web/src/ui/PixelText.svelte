<script lang="ts">
  /**
   * Text in the pixel font, with its ∞ drawn: the font has no such glyph, and the one a browser
   * borrows from another font comes out tiny. A figure eight on its side, as tall as the digits.
   */
  let { text }: { text: string } = $props();
  const INFINITY = "M6 3 C4.6 0.9 1 0.9 1 3 C1 5.1 4.6 5.1 6 3 C7.4 0.9 11 0.9 11 3 C11 5.1 7.4 5.1 6 3 Z";
</script>

{#each text.split("∞") as part, i (i)}{#if i > 0}<svg viewBox="0 0 12 6" role="img" aria-label="∞">
      <path d={INFINITY} />
    </svg>{/if}{part}{/each}

<style>
  svg {
    display: inline-block;
    width: 1.57em;
    height: 0.86em;
    vertical-align: -0.1em;
    overflow: visible;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
  }
</style>
