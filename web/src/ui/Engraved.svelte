<script lang="ts">
  /**
   * Words milled into metal, smooth where everything round them is pixels: a sunken floor, the wall
   * nearest the light in shadow, the far one catching it, and a bright burr along that edge.
   */
  let { text, arrow = false, size = 12.5 }: { text: string; arrow?: boolean; size?: number } = $props();
  const id = $props.id();
  let width = $state(0);
  let letters: SVGTextElement | undefined = $state();
  $effect(() => {
    // (again once the font is here)
    const measure = () => {
      if (letters && text) width = Math.ceil(letters.getComputedTextLength());
    };
    measure();
    void document.fonts.ready.then(measure);
  });
</script>

<svg
  width={width + 4 + (arrow ? size * 0.8 : 0)}
  height={size * 1.5}
  role="img"
  aria-label={text}
  style:font-size="{size}px"
>
  <defs>
    <filter {id} x="-5%" y="-20%" width="110%" height="140%" color-interpolation-filters="sRGB">
      <!-- the wall under the upper left edge, in shadow -->
      <feOffset in="SourceAlpha" dx="0.8" dy="0.9" result="down" />
      <feGaussianBlur in="down" stdDeviation="0.35" result="floor" />
      <feFlood class="dark" />
      <feComposite in2="floor" operator="out" />
      <feComposite in2="SourceAlpha" operator="in" result="shadow" />
      <!-- the wall across from it, lit -->
      <feOffset in="SourceAlpha" dx="-0.55" dy="-0.6" result="up" />
      <feFlood class="lit" />
      <feComposite in2="up" operator="out" />
      <feComposite in2="SourceAlpha" operator="in" result="light" />
      <!-- the burr outside -->
      <feOffset in="SourceAlpha" dx="0.45" dy="0.6" result="out" />
      <feFlood class="burr" />
      <feComposite in2="out" operator="in" result="burr" />
      <feMerge>
        <feMergeNode in="burr" />
        <feMergeNode in="SourceGraphic" />
        <feMergeNode in="light" />
        <feMergeNode in="shadow" />
      </feMerge>
    </filter>
  </defs>
  <g filter="url(#{id})">
    <text bind:this={letters} x="1.5" y={size * 1.08}>{text}</text>
    {#if arrow}
      <!-- (its foot on the line the letters stand on) -->
      <path
        d="M0 7L6 1M1.2 0.8H6.2V5.8"
        transform="translate({width + 1.5 + size * 0.2} {size * 0.5}) scale({size / 13})"
      />
    {/if}
  </g>
</svg>

<style>
  svg {
    display: block;
    overflow: visible;
    font-family: var(--font-engraved);
    font-weight: 600;
    letter-spacing: 0.01em;
  }
  text {
    fill: var(--floor, #47200f);
  }
  path {
    fill: none;
    stroke: var(--floor, #47200f);
    stroke-width: 1.5;
  }
  .dark {
    flood-color: var(--shade, #140505);
  }
  .lit {
    flood-color: var(--shine, #c07a50);
  }
  .burr {
    flood-color: var(--burr, #ffdcb8);
    flood-opacity: 0.85;
  }
</style>
