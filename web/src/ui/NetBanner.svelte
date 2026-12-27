<script lang="ts">
  import { session } from "$app/session.svelte";
  import { t } from "$i18n/en";
  import { isBuiltInRule } from "$ui/panel.svelte";
  import { exportRules } from "$ui/ruleFiles";

  const status = $derived(session.status);
  /** the server stopped: a page that is too old for the new one has to be loaded again first */
  const interrupted = $derived(status.kind === "outdated" ? null : session.interrupted);
  const hasRules = $derived(interrupted?.lobby.game.rules.some((rule) => !isBuiltInRule(rule)) ?? false);
  const button = $derived(session.settings.look === "minimal" ? "m-btn" : "pbtn");
</script>

{#if interrupted}
  <div class="blocker">
    <div class="box pix" role="alertdialog" aria-labelledby="stopped-title" aria-describedby="stopped-text">
      <h2 id="stopped-title">{t.net[interrupted.kind === "gone" ? "gone" : "restart"].title}</h2>
      <p id="stopped-text" class="news">
        {#if interrupted.kind === "gone"}
          {hasRules ? t.net.gone.text : t.net.gone.noRules}
        {:else}
          {status.kind === "lost" ? t.net.restart.long : t.net.restart.text}
        {/if}
      </p>
      <div class="actions">
        {#if hasRules}
          <button
            class={button}
            onclick={() => {
              exportRules(interrupted.lobby);
            }}
          >
            {t.net.exportRules}
          </button>
        {/if}
        {#if interrupted.kind === "gone"}
          <button class="{button} primary" onclick={() => (session.interrupted = null)}>
            {t.net.gone.close}
          </button>
        {:else}
          <span class="dot" class:round={button === "m-btn"} aria-hidden="true"></span>
        {/if}
      </div>
    </div>
  </div>
{:else if status.kind === "reconnecting"}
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
  .dot.round {
    border-radius: 50%;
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
  h2 {
    margin: 0;
    font-size: 15px;
  }
  /* (as high whichever it says) */
  .news {
    min-height: 4.5em;
    line-height: 1.5;
  }
  .actions {
    display: flex;
    gap: 14px;
    align-items: center;
    min-height: 40px;
  }
  .pbtn {
    text-transform: uppercase;
  }
</style>
