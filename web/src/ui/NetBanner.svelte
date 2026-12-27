<script lang="ts">
  import { session } from "$app/session.svelte";
  import { t } from "$i18n/en";

  const status = $derived(session.status);
</script>

{#if status.kind === "reconnecting"}
  <div class="banner pix" role="status"><span class="dot"></span>{t.net.reconnecting}</div>
{:else if status.kind === "outdated" && status.older === "server"}
  <div class="banner pix" role="status">{t.net.oldServer}</div>
{:else if status.kind === "outdated"}
  <div class="blocker">
    <div class="box pix">
      <p>{t.net.oldPage}</p>
      <button
        class={session.settings.look === "minimal" ? "m-btn primary" : "pbtn primary"}
        onclick={() => location.reload()}
      >
        {t.net.reload}
      </button>
    </div>
  </div>
{:else if status.kind === "replaced" || (status.kind === "lost" && session.model.lobby)}
  <div class="blocker">
    <div class="box pix">
      <p>{status.kind === "lost" ? t.net.lost : t.net.replaced}</p>
      <button
        class={session.settings.look === "minimal" ? "m-btn primary" : "pbtn primary"}
        onclick={() => location.reload()}
      >
        {t.net.retry}
      </button>
    </div>
  </div>
{/if}

<style>
  .banner {
    position: fixed;
    top: 12px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 90;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 12px;
    font: 11px var(--font-pix);
  }
  .dot {
    width: 8px;
    height: 8px;
    background: var(--star);
    animation: blink 800ms steps(2) infinite;
  }
  @keyframes blink {
    50% {
      opacity: 0.2;
    }
  }
  .blocker {
    position: fixed;
    inset: 0;
    z-index: 95;
    display: grid;
    place-items: center;
    background: rgb(5 4 8 / 75%);
  }
  .box {
    display: grid;
    gap: 14px;
    justify-items: center;
    padding: 24px;
    max-width: 360px;
    text-align: center;
  }
  p {
    margin: 0;
  }
  .pbtn {
    text-transform: uppercase;
  }
</style>
