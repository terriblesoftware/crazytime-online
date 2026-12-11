<script lang="ts">
  import { session } from "$app/session.svelte";
  import { checkLobbyCode, LOBBY_CODE_LENGTH } from "$lib/lobbyCode";
  import { t } from "$i18n/en";
  import Icon from "$ui/minimal/Icon.svelte";
  import MinLogo from "$ui/minimal/MinLogo.svelte";
  import MinClientSettings from "$ui/minimal/MinClientSettings.svelte";

  /** The minimal look's start screen: the mark, a six-box lobby code, JOIN, HOST GAME. */
  let code = $state("");
  let hint = $state("");
  let focused = $state(false);
  let settings = $state(false);

  const leftReason = $derived(session.model.leftReason);
  const connecting = $derived(session.status.kind !== "open");
  const boxes = $derived(Array.from({ length: LOBBY_CODE_LENGTH }, (_, i) => code[i] ?? ""));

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
  <button class="corner" aria-label={t.sidebar.clientSettings} onclick={() => (settings = true)}>
    <Icon name="sliders" size={22} />
  </button>

  <div class="top"><MinLogo /></div>

  <form class="form" onsubmit={join} novalidate>
    <label class="m-label" for="m-code">{t.lobby.code}</label>
    <!-- six boxes over one real input, so typing, pasting and the phone keyboard all just work -->
    <div class="code" class:bad={hint !== ""}>
      {#each boxes as ch, i (i)}
        <span class="box" class:caret={focused && i === Math.min(code.length, LOBBY_CODE_LENGTH - 1)}>
          {ch}
        </span>
      {/each}
      <input
        id="m-code"
        bind:value={code}
        oninput={() => {
          code = code.toUpperCase().replace(/\s/g, "");
          hint = "";
        }}
        onfocus={() => (focused = true)}
        onblur={() => (focused = false)}
        maxlength={LOBBY_CODE_LENGTH}
        autocomplete="off"
        autocapitalize="characters"
        spellcheck="false"
        aria-label="Lobby code"
      />
    </div>
    <button class="m-btn primary big" type="submit" disabled={connecting}>{t.start.join}</button>
    <div class="or"><span></span>{t.min.or}<span></span></div>
    <button class="m-btn big" type="button" disabled={connecting} onclick={() => session.host()}>
      {t.start.host}
    </button>
    <p class="hint" role="status">
      {#if hint}{hint}{:else if leftReason}{t.start.left[
          leftReason
        ]}{:else if session.status.kind === "reconnecting"}{t.start.unreachable(
          session.settings.endpoint,
        )}{/if}
    </p>
  </form>

  {#if settings}
    <div class="sheet" role="dialog" aria-label={t.sidebar.clientSettings}>
      <header>
        <h2>{t.sidebar.client}</h2>
        <button class="close" aria-label={t.min.close} onclick={() => (settings = false)}>
          <Icon name="close" size={20} />
        </button>
      </header>
      <div class="body"><MinClientSettings lobby={null} /></div>
    </div>
  {/if}
</section>

<style>
  .start {
    position: relative;
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    padding: max(48px, 8vh) 20px max(24px, 4vh);
    overflow: auto;
  }
  .top {
    flex: 1;
    display: grid;
    place-items: center;
  }
  .corner,
  .close {
    display: grid;
    place-items: center;
    width: 48px;
    height: 48px;
    border: 0;
    border-radius: 24px;
    background: var(--m-surface);
    color: var(--m-text);
    cursor: pointer;
  }
  .corner {
    position: absolute;
    right: 16px;
    top: 16px;
  }
  .form {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: min(100%, 360px);
  }
  .code {
    position: relative;
    display: flex;
    gap: 8px;
  }
  .box {
    flex: 1;
    display: grid;
    place-items: center;
    height: 60px;
    border-radius: 14px;
    background: var(--m-surface);
    box-shadow: inset 0 0 0 1.5px var(--m-line);
    font: 700 26px var(--m-mono);
    color: var(--m-text);
  }
  .box.caret {
    box-shadow: inset 0 0 0 2px var(--m-accent);
  }
  .code.bad .box {
    box-shadow: inset 0 0 0 2px var(--m-danger);
  }
  .code input {
    position: absolute;
    inset: 0;
    width: 100%;
    opacity: 0;
    font-size: 16px;
    cursor: text;
  }
  .big {
    min-height: 56px;
    border-radius: 28px;
    font-size: 16px;
    letter-spacing: 0.04em;
  }
  .or {
    display: flex;
    align-items: center;
    gap: 12px;
    color: var(--m-muted);
    font-size: 13px;
  }
  .or span {
    flex: 1;
    height: 1px;
    background: var(--m-line);
  }
  .hint {
    min-height: 1.4em;
    margin: 0;
    text-align: center;
    font-size: 13px;
    color: var(--m-danger);
  }
  /* short landscape screens: the mark beside the form */
  @media (orientation: landscape) and (max-height: 560px) {
    .start {
      flex-direction: row;
      justify-content: center;
      gap: 6vw;
      padding: 20px 72px 20px 24px;
    }
    .top {
      flex: none;
    }
  }
  .sheet {
    position: fixed;
    inset: 0;
    z-index: 40;
    display: flex;
    flex-direction: column;
    background: var(--m-bg);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px;
  }
  h2 {
    margin: 0;
    font: 800 22px var(--m-font);
  }
  .body {
    flex: 1;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: min(100%, 520px);
    margin: 0 auto;
    padding: 0 16px 24px;
  }
</style>
