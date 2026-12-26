<script lang="ts">
  import { session } from "$app/session.svelte";
  import { t } from "$i18n/en";
  import { anomaly } from "$ui/panel.svelte";

  /** The little square key with a flag at the end of a round in the log (both looks): opens Report anomaly. */
  let { round }: { round: string } = $props();
  const reported = $derived(session.reported.includes(round));
  const label = $derived(reported ? t.anomaly.flagged : t.anomaly.flag);
</script>

<button
  class:reported
  type="button"
  title={label}
  aria-label={label}
  disabled={reported}
  onclick={() => anomaly.ask(round)}
>
  <svg viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true">
    <path class="face" d="M0 0h12v12h-12z" />
    <path class="lit" d="M0 0h12v1h-11v11h-1z" />
    <path class="shade" d="M12 12h-12v-1h11v-11h1z" />
    <!-- the pole and the outline of the cloth, which is filled in once it is reported -->
    <g class="flag">
      <path d="M3 2h1v7h-1z M4 2h2v1h-2z M6 3h3v1h-3z M4 5h2v1h-2z M6 6h3v1h-3z M8 4h1v2h-1z" />
      {#if reported}<path d="M4 3h2v2h-2z M6 4h2v2h-2z" />{/if}
    </g>
  </svg>
</button>

<style>
  button {
    position: relative;
    flex: none;
    align-self: center;
    display: block;
    margin: -4px 0;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
  }
  /* easier to hit than it is big */
  button::after {
    content: "";
    position: absolute;
    inset: -8px;
  }
  svg {
    display: block;
    width: 24px;
    height: 24px;
  }
  .face {
    fill: var(--key-face, #3a3158);
  }
  .lit {
    fill: var(--key-lit, #6d619a);
  }
  .shade {
    fill: var(--key-shade, #0f0b1a);
  }
  .flag {
    fill: var(--key-mark, #efe9ff);
  }
  button:hover .flag,
  button:focus-visible .flag,
  .reported .flag {
    fill: var(--key-on, #ff8a80);
  }
  /* pushed in: while you press it, and for good once it is reported. The flag goes with the key,
     by one pixel of the drawing */
  button:active .flag,
  .reported .flag {
    transform: translate(1px, 1px);
  }
  button:active .lit,
  .reported .lit {
    fill: var(--key-shade, #0f0b1a);
  }
  button:active .shade,
  .reported .shade {
    fill: var(--key-lit, #6d619a);
  }
  .reported {
    cursor: default;
  }
</style>
