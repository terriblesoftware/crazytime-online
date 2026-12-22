<script lang="ts">
  import { joinWithCode, startNotice } from "$ui/startCode";
  import { session } from "$app/session.svelte";
  import { t } from "$i18n/en";
  import SpaceBackdrop from "$ui/SpaceBackdrop.svelte";
  import PerfToggles from "$ui/PerfToggles.svelte";
  import { LOGO_URL } from "$theme/art/brand";

  let code = $state("");
  let hint = $state("");
  let editingServer = $state(false);
  let server = $state(session.settings.endpoint);

  const connecting = $derived(session.status.kind !== "open");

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
  <div class="column">
    <h1 class="logo"><img src={LOGO_URL} alt={t.title} /></h1>
    <form class="box pix" onsubmit={join} novalidate>
      <div class="row">
        <input
          class="field code"
          class:bad={hint !== ""}
          bind:value={code}
          oninput={() => {
            code = code.toUpperCase();
            hint = "";
          }}
          maxlength="6"
          placeholder={t.start.codePlaceholder}
          autocomplete="off"
          spellcheck="false"
          aria-label={t.start.code}
        />
        <button class="pbtn primary" type="submit" disabled={connecting}>{t.start.join}</button>
      </div>
      <button class="pbtn" type="button" disabled={connecting} onclick={() => session.host()}>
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
  .logo {
    margin: 0;
    display: grid;
    justify-items: center;
    animation: drop 600ms steps(6) backwards;
  }
  .logo img {
    display: block;
    width: min(520px, 86vw);
    height: auto;
    filter: drop-shadow(0 6px 0 rgb(0 0 0 / 45%));
  }
  @keyframes drop {
    from {
      transform: translateY(-30px);
      opacity: 0;
    }
  }
  .row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 10px;
  }
  .code {
    letter-spacing: 0.25em;
    text-transform: uppercase;
    font-size: 34px;
  }
  .server {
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
  .link:hover {
    color: var(--muted);
  }
  .hint {
    min-height: 18px;
    margin: 0;
    font-size: 13px;
    color: #ff8a80;
    text-align: center;
  }
</style>
