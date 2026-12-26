<script lang="ts">
  import { joinWithCode, startNotice } from "$ui/startCode";
  import { session } from "$app/session.svelte";
  import { t } from "$i18n/en";
  import SpaceBackdrop from "$ui/SpaceBackdrop.svelte";
  import PerfToggles from "$ui/PerfToggles.svelte";
  import CodeTiles from "$ui/CodeTiles.svelte";
  import Logo from "$ui/Logo.svelte";
  import { tutorial } from "$ui/tutorial/tutorial.svelte";

  let code = $state("");
  let hint = $state("");
  let editingServer = $state(false);
  let server = $state(session.settings.endpoint);

  const connecting = $derived(!session.ready);

  function join(event: SubmitEvent) {
    event.preventDefault();
    hint = joinWithCode(code) ?? "";
  }
  function applyServer() {
    editingServer = !session.setServer(server);
    hint = editingServer ? t.start.badServer : "";
    server = editingServer ? server : session.settings.endpoint;
  }
</script>

<section class="start">
  <SpaceBackdrop logoClock />
  <div class="perf pix" aria-label={t.sidebar.performance}><PerfToggles /></div>
  <button class="pbtn small lesson" data-tutorial="tutorial" onclick={() => tutorial.start()}>
    {t.tutorial.button}
  </button>
  <div class="column">
    <Logo />
    <form class="box pix" onsubmit={join} novalidate>
      <div class="row">
        <CodeTiles
          bind:value={code}
          bad={hint !== ""}
          oninput={() => {
            code = code.toUpperCase();
            hint = "";
          }}
        />
        <button class="pbtn primary" type="submit" disabled={connecting}>{t.start.join}</button>
      </div>
      <button
        class="pbtn host"
        data-tutorial="host"
        type="button"
        disabled={connecting}
        onclick={() => session.host()}
      >
        <svg viewBox="0 0 14 9" shape-rendering="crispEdges" aria-hidden="true">
          <path fill="#c7afff" d="M5 0h4v1h1v2H4V1h1z" />
          <path fill="#e4def4" d="M2 3h10v1h2v2h-2v1H2V6H0V4h2z" />
          <path fill="#3f8fb5" d="M3 5h1v1H3zM6 5h2v1H6zM10 5h1v1h-1z" />
        </svg>
        {t.start.host}
      </button>
      <p class="hint" role="status">
        {startNotice(hint)}
      </p>
      <div class="server">
        {#if editingServer}
          <input
            class="field small"
            bind:value={server}
            aria-label={t.settings.server}
            spellcheck="false"
            onkeydown={(event) => {
              // (not the form's Enter, which joins)
              if (event.key !== "Enter") return;
              event.preventDefault();
              applyServer();
            }}
          />
          <button class="pbtn small" type="button" onclick={applyServer}>
            {t.settings.apply}
          </button>
        {:else}
          <button class="link" type="button" onclick={() => (editingServer = true)}>
            {t.start.server}: {session.settings.endpoint}
          </button>
        {/if}
      </div>
    </form>
  </div>
</section>

<style>
  .start {
    position: relative;
    height: 100%;
    display: grid;
    place-items: center;
    overflow: hidden;
  }
  /* performance switches tucked into the bottom-right corner */
  .perf {
    position: absolute;
    right: 12px;
    bottom: 12px;
    z-index: 2;
    width: 280px;
    padding: 10px 12px;
  }
  /* the tutorial, in the other corner */
  .lesson {
    position: absolute;
    left: 12px;
    bottom: 12px;
    z-index: 2;
  }
  .box {
    position: relative;
    display: grid;
    gap: 12px;
    width: min(380px, calc(100% - 32px));
    padding: 26px 22px 14px;
    animation: rise 420ms cubic-bezier(0.2, 1.3, 0.4, 1);
  }
  @keyframes rise {
    from {
      transform: translateY(24px);
      opacity: 0;
    }
  }
  .column {
    position: relative;
    display: grid;
    gap: 18px;
    justify-items: center;
  }
  .row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 10px;
  }
  .host {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: center;
  }
  .host svg {
    width: 28px;
    margin: -3px 0;
    filter: drop-shadow(0 2px 0 rgb(0 0 0 / 50%));
  }
  .server {
    /* the same with the field open */
    height: 36px;
    align-items: center;
    display: flex;
    gap: 6px;
    justify-content: center;
  }
  .field.small {
    flex: 1;
    font-size: 20px;
    padding: 4px 8px;
    letter-spacing: 0;
  }
  .link {
    border: 0;
    background: none;
    padding: 0;
    font: 9px var(--font-pix);
    color: var(--faint);
    overflow-wrap: anywhere;
  }
  :global(:root.big-text) .link {
    font-size: 11px;
  }
  .link:hover {
    color: var(--muted);
  }
  .hint {
    /* two lines, said or not */
    min-height: 2.8em;
    margin: 0;
    font-size: 13px;
    line-height: 1.4;
    color: #ff8a80;
    text-align: center;
  }
</style>
