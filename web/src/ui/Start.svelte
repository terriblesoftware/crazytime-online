<script lang="ts">
  import { session } from "$app/session.svelte";
  import { checkLobbyCode } from "$lib/lobbyCode";
  import { t } from "$i18n/en";
  import SpaceBackdrop from "$ui/SpaceBackdrop.svelte";

  let code = $state("");
  let hint = $state("");
  let editingServer = $state(false);
  let server = $state(session.settings.endpoint);

  const leftReason = $derived(session.model.leftReason);
  const connecting = $derived(session.status.kind !== "open");

  function join(event: SubmitEvent) {
    event.preventDefault();
    const check = checkLobbyCode(code);
    if (!check.ok) {
      hint = check.reason === "length" ? t.start.codeLength : t.start.codeCharacter(check.character);
      session.sfx("deny");
      return;
    }
    hint = "";
    session.join(check.code);
  }
</script>

<section class="start">
  <SpaceBackdrop
    seed={3}
    holes={[{ x: 0.74, y: 0.24, r: 0.2 }]}
    clocks={[
      { x: 0.14, y: 0.3, r: 0.12, angle: -0.35, sag: 0.9 },
      { x: 0.86, y: 0.62, r: 0.14, angle: 0.5, sag: 1 },
      { x: 0.24, y: 0.8, r: 0.06, angle: 1.1, sag: 0.6 },
      { x: 0.9, y: 0.1, r: 0.05, angle: -1.2, sag: 0.7 },
    ]}
  />
  <form class="box pix" onsubmit={join} novalidate>
    <h1 class="wordmark">CHAOZ<br />TIME<small>{t.tagline}</small></h1>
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
        aria-label="Lobby code"
      />
      <button class="pbtn primary" type="submit" disabled={connecting}>{t.start.join}</button>
    </div>
    <button class="pbtn" type="button" disabled={connecting} onclick={() => session.host()}>
      {t.start.host}
    </button>
    <p class="hint" role="status">
      {#if hint}{hint}{:else if leftReason}{t.start.left[
          leftReason
        ]}{:else if session.status.kind === "reconnecting"}{t.start.unreachable(
          session.settings.endpoint,
        )}{/if}
    </p>
    <div class="server">
      {#if editingServer}
        <input class="field small" bind:value={server} aria-label={t.settings.server} spellcheck="false" />
        <button
          class="pbtn small"
          type="button"
          onclick={() => {
            session.saveSettings({ endpoint: server.trim() });
            editingServer = false;
          }}
        >
          {t.settings.apply}
        </button>
      {:else}
        <button class="link" type="button" onclick={() => (editingServer = true)}>
          {t.start.server}: {session.settings.endpoint}
        </button>
      {/if}
    </div>
  </form>
</section>

<style>
  .start {
    position: relative;
    height: 100%;
    display: grid;
    place-items: center;
    overflow: hidden;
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
  .wordmark {
    margin: 0 0 14px;
    font: 700 clamp(40px, 7vw, 60px) / 0.95 var(--font-pix);
    text-align: center;
    color: var(--gold);
    text-shadow:
      3px 3px 0 var(--gold-deep),
      6px 6px 0 rgb(0 0 0 / 40%);
  }
  .wordmark small {
    display: block;
    margin-top: 12px;
    font: 400 10px var(--font-pix);
    color: var(--muted);
    text-shadow: none;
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
