<script lang="ts" module>
  export type IconName =
    | "hand"
    | "menu"
    | "close"
    | "backspace"
    | "megaphone"
    | "plus"
    | "chevron"
    | "sliders"
    | "list"
    | "people"
    | "clock"
    | "phone"
    | "trophy"
    | "alert"
    | "bot"
    | "exit"
    | "pause"
    | "eye"
    | "play"
    /** the same as above: --||-- */
    | "same";
</script>

<script lang="ts">
  /**
   * The minimal look's line icons (24×24, round strokes in the current colour). Decorative: the
   * button around an icon carries its name.
   */
  let {
    name,
    size = 24,
    stroke = 2,
    mirror = false,
  }: { name: IconName; size?: number; stroke?: number; mirror?: boolean } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={stroke}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  style:transform={mirror ? "scaleX(-1)" : undefined}
>
  {#if name === "hand"}
    <path d="M18 11V6a2 2 0 0 0-4 0" /><path d="M14 10V4a2 2 0 0 0-4 0v2" /><path
      d="M10 10.5V6a2 2 0 0 0-4 0v8"
    /><path
      d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-6-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"
    />
  {:else if name === "same"}
    <path d="M1.5 12h6" /><path d="M10.3 8.5v7" /><path d="M13.7 8.5v7" /><path d="M16.5 12h6" />
  {:else if name === "menu"}
    <path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h16" />
  {:else if name === "close"}
    <path d="M6 6l12 12" /><path d="M18 6 6 18" />
  {:else if name === "backspace"}
    <path d="M21 5H9l-6 7 6 7h12z" /><path d="m16 9.5-5 5" /><path d="m11 9.5 5 5" />
  {:else if name === "megaphone"}
    <path d="m3 11 18-5v12L3 14v-3z" /><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
  {:else if name === "plus"}
    <path d="M12 4v16" /><path d="M4 12h16" />
  {:else if name === "chevron"}
    <path d="m6 9 6 6 6-6" />
  {:else if name === "sliders"}
    <path d="M4 7h10" /><path d="M18 7h2" /><circle cx="16" cy="7" r="2" /><path d="M4 17h2" /><path
      d="M10 17h10"
    /><circle cx="8" cy="17" r="2" />
  {:else if name === "list"}
    <path d="M8 6h12" /><path d="M8 12h12" /><path d="M8 18h12" /><path d="M4 6h.01" /><path
      d="M4 12h.01"
    /><path d="M4 18h.01" />
  {:else if name === "people"}
    <circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path
      d="M16 4.5a3.5 3.5 0 0 1 0 7"
    /><path d="M18 14.5a6.5 6.5 0 0 1 3.5 5.5" />
  {:else if name === "clock"}
    <circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" />
  {:else if name === "phone"}
    <rect x="6" y="3" width="12" height="18" rx="2.5" /><path d="M11 18h2" />
  {:else if name === "trophy"}
    <path d="M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M7 6H4v1a3 3 0 0 0 3 3" /><path
      d="M17 6h3v1a3 3 0 0 1-3 3"
    /><path d="M12 14v4" /><path d="M8 20h8" />
  {:else if name === "alert"}
    <path d="M12 4v10" /><path d="M12 19.5v.5" />
  {:else if name === "bot"}
    <rect x="5" y="8" width="14" height="11" rx="3" /><path d="M12 4v4" /><circle
      cx="9.5"
      cy="13"
      r="1"
    /><circle cx="14.5" cy="13" r="1" />
  {:else if name === "exit"}
    <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" /><path d="M10 16l-4-4 4-4" /><path d="M6 12h10" />
  {:else if name === "pause"}
    <path d="M9 5v14" /><path d="M15 5v14" />
  {:else if name === "eye"}
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />
  {:else}
    <path d="M7 5l12 7-12 7z" />
  {/if}
</svg>
