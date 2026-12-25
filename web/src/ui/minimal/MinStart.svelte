<script lang="ts">
  import { joinWithCode, startNotice } from "$ui/startCode";
  import { session } from "$app/session.svelte";
  import { LOBBY_CODE_LENGTH } from "$lib/lobbyCode";
  import { t } from "$i18n/en";
  import Icon from "$ui/minimal/Icon.svelte";
  import MinLogo from "$ui/minimal/MinLogo.svelte";
  import MinClientSettings from "$ui/minimal/MinClientSettings.svelte";
  import { tutorial } from "$ui/tutorial/tutorial.svelte";

  /**
   * The minimal look's start screen: the mark, a lobby code with Join beside it, and Host game.
   * One key stands out at a time: Host game, until a whole code is typed, then Join.
   */
  let code = $state("");
  let hint = $state("");
  let focused = $state(false);
  let settings = $state(false);

  const connecting = $derived(!session.ready);
  const full = $derived(code.length === LOBBY_CODE_LENGTH);
  const slots = $derived(Array.from({ length: LOBBY_CODE_LENGTH }, (_, i) => code[i] ?? ""));

  function join(event: SubmitEvent) {
    event.preventDefault();
    hint = joinWithCode(code) ?? "";
  }
</script>

<section class="start">
  <button class="corner" aria-label={t.sidebar.clientSettings} onclick={() => (settings = true)}>
    <Icon name="sliders" size={22} />
  </button>

  <button class="m-btn small lesson" data-tutorial="tutorial" onclick={() => tutorial.start()}>
    {t.tutorial.button}
  </button>

  <div class="top"><MinLogo /></div>

  <form class="form" onsubmit={join} novalidate>
    <!-- six places over one real input, so typing, pasting and the phone keyboard all just work -->
    <div class="code" class:focused class:bad={hint !== ""}>
      {#if code === "" && !focused}<span class="prompt">{t.min.enterCode}</span>{:else}
        <span class="slots" aria-hidden="true">
          {#each slots as ch, i (i)}<span class:caret={focused && i === code.length}>{ch}</span>{/each}
        </span>
      {/if}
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
        aria-label={t.start.code}
      />
    </div>
    <button class="m-btn" class:primary={full} type="submit" disabled={connecting}>{t.min.join}</button>
    <button
      class="m-btn host"
      class:primary={!full}
      data-tutorial="host"
      type="button"
      disabled={connecting}
      onclick={() => session.host()}
    >
      {t.min.host}
    </button>
    <p class="hint" role="status">
      {startNotice(hint)}
    </p>
  </form>

  {#if settings}
    <div class="sheet" role="dialog" aria-label={t.sidebar.clientSettings}>
      <header>
        <h2>{t.min.titles.client}</h2>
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
    padding: max(48px, 8dvh) 20px max(24px, 4dvh);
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
    border-radius: 14px;
    background: var(--m-raised);
    color: var(--m-text);
    cursor: pointer;
  }
  .corner {
    position: absolute;
    right: 16px;
    top: 16px;
  }
  .lesson {
    position: absolute;
    left: 16px;
    bottom: max(16px, env(safe-area-inset-bottom));
  }
  .form {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 10px;
    width: min(100%, 380px);
  }
  .form .m-btn {
    min-height: 60px;
    padding: 0 24px;
    font-size: 17px;
  }
  .form .host,
  .hint {
    grid-column: 1 / -1;
  }
  .code {
    position: relative;
    display: flex;
    align-items: center;
    padding: 0 16px;
    border-radius: 14px;
    background: var(--m-surface);
    box-shadow: inset 0 0 0 1.5px var(--m-line);
  }
  .code.focused {
    box-shadow: inset 0 0 0 2px var(--m-accent);
  }
  .code.bad {
    box-shadow: inset 0 0 0 2px var(--m-danger);
  }
  .prompt {
    font: 500 16px var(--m-font);
    color: var(--m-muted);
  }
  .slots {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 7px;
    width: 100%;
  }
  .slots span {
    display: grid;
    place-items: center;
    height: 36px;
    border-bottom: 2.5px solid var(--m-line);
    font: 800 24px var(--m-font);
  }
  .slots .caret {
    border-color: var(--m-accent);
  }
  .code input {
    position: absolute;
    inset: 0;
    width: 100%;
    opacity: 0;
    font-size: 16px;
    cursor: text;
  }
  .hint {
    min-height: 2.8em;
    margin: 0;
    text-align: center;
    font-size: 14px;
    line-height: 1.4;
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
    inset: 0 0 auto;
    height: var(--app-h);
    z-index: 40;
    display: flex;
    flex-direction: column;
    background: var(--m-bg);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: min(100%, 520px);
    margin: 0 auto;
    padding: 16px;
  }
  h2 {
    margin: 0;
    font: 900 26px/1.1 var(--m-font);
    letter-spacing: -0.02em;
  }
  .body {
    flex: 1;
    overflow: auto;
    width: min(100%, 520px);
    margin: 0 auto;
    padding: 0 16px 24px;
  }
</style>
