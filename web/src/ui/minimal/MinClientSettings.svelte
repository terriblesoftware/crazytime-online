<script lang="ts">
  import { BACKDROPS, LOOKS, THEMES, session } from "$app/session.svelte";
  import type { LobbyModel } from "$model/model";
  import { t } from "$i18n/en";
  import { panel } from "$ui/panel.svelte";
  import MinRename from "$ui/minimal/MinRename.svelte";

  /**
   * This device's settings (the Client tab, and the start screen's settings sheet), in the classic
   * sidebar's order: your name, the volumes, the server, the performance switches (background,
   * animations, look, and the minimal look's colours), the controls.
   */
  let { lobby }: { lobby: LobbyModel | null } = $props();
  let server = $state(session.settings.endpoint);
  const M = t.min;
  const me = $derived(lobby?.players.find((p) => p.id === lobby.you));
  const VOLUMES = [
    ["masterVolume", M.master],
    ["musicVolume", M.music],
    ["sfxVolume", M.sfx],
  ] as const;
</script>

<div class="m-group">
  <span class="m-label">{t.sidebar.clientSettings}</span>
  {#if lobby && me}
    <span class="m-label small">{t.settings.name}</span>
    {#if panel.renaming}
      <MinRename current={me.name} />
    {:else}
      <div class="row">
        <span class="name">{me.name}</span>
        <button class="m-btn small" onclick={() => (panel.renaming = true)}>{M.rename}</button>
      </div>
    {/if}
  {/if}
  {#each VOLUMES as [key, label] (key)}
    <label class="slider">
      <span class="m-label small">{label}</span>
      <input
        type="range"
        min="0"
        max="1"
        step="0.05"
        value={session.settings[key]}
        oninput={(e) => {
          session.saveSettings({ [key]: Number(e.currentTarget.value) });
        }}
        onchange={() => {
          session.sfx("click");
        }}
      />
    </label>
  {/each}
  <span class="m-label small">{t.settings.server}</span>
  {#if lobby}
    <span class="mono" title={t.settings.serverLocked}>{session.settings.endpoint}</span>
    <p class="m-note">{t.settings.serverLocked}</p>
  {:else}
    <form
      class="server"
      onsubmit={(e) => {
        e.preventDefault();
        session.saveSettings({ endpoint: server.trim() });
      }}
    >
      <input class="m-field mono" bind:value={server} aria-label={t.settings.server} spellcheck="false" />
      <button class="m-btn" type="submit">{M.apply}</button>
    </form>
  {/if}
</div>

<div class="m-group">
  <span class="m-label">{t.sidebar.performance}</span>
  <span class="m-label small">{t.settings.backdrop}</span>
  <div class="m-seg" role="radiogroup" aria-label={t.settings.backdrop}>
    {#each BACKDROPS as backdrop, i (backdrop)}
      <button
        role="radio"
        aria-checked={session.settings.backdrop === backdrop}
        title={t.settings.backdropNames[i]}
        onclick={() => {
          session.saveSettings({ backdrop });
        }}
      >
        {t.settings.backdropMarks[i]}
      </button>
    {/each}
  </div>
  <p class="m-note">{M.backdropNote}</p>
  <label class="row">
    <span>{M.animations}</span>
    <input
      class="switch"
      type="checkbox"
      role="switch"
      checked={session.settings.animations}
      title={t.settings.animationsHint}
      onchange={(e) => {
        session.saveSettings({ animations: e.currentTarget.checked });
      }}
    />
  </label>
  <span class="m-label small">{M.look}</span>
  <div class="m-seg" role="radiogroup" aria-label={M.look}>
    {#each LOOKS as look (look)}
      <button
        role="radio"
        aria-checked={session.settings.look === look}
        onclick={() => {
          session.saveSettings({ look });
        }}
      >
        {M.looks[look]}
      </button>
    {/each}
  </div>
  <p class="m-note">{M.lookNote}</p>
  <span class="m-label small">{M.theme}</span>
  <div class="m-seg" role="radiogroup" aria-label={M.theme}>
    {#each THEMES as theme (theme)}
      <button
        role="radio"
        aria-checked={session.settings.theme === theme}
        onclick={() => {
          session.saveSettings({ theme });
        }}
      >
        {M.themes[theme]}
      </button>
    {/each}
  </div>
  <p class="m-note">{M.themeNote}</p>
</div>

<div class="m-group keys">
  <span class="m-label">{t.sidebar.controls}</span>
  <div class="grid">
    {#each t.controls as [key, what] (key)}<kbd>{key}</kbd><span>{what}</span>{/each}
  </div>
</div>

<style>
  .small {
    font-size: 11px;
    margin-top: 2px;
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: 44px;
    font-size: 15px;
  }
  .name {
    font-size: 16px;
    font-weight: 600;
  }
  .switch {
    appearance: none;
    position: relative;
    flex: none;
    width: 46px;
    height: 28px;
    margin: 0;
    border-radius: 14px;
    background: var(--m-raised);
    cursor: pointer;
    transition: background 150ms;
  }
  .switch::after {
    content: "";
    position: absolute;
    top: 3px;
    left: 3px;
    width: 22px;
    height: 22px;
    border-radius: 11px;
    background: var(--m-muted);
    transition:
      transform 150ms,
      background 150ms;
  }
  .switch:checked {
    background: var(--m-accent);
  }
  .switch:checked::after {
    transform: translateX(18px);
    background: var(--m-on-accent);
  }
  .slider {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .slider input {
    width: 100%;
    accent-color: var(--m-accent);
  }
  .mono {
    font-family: var(--m-mono);
    font-size: 13px;
    color: var(--m-muted);
    overflow-wrap: anywhere;
  }
  .server {
    display: flex;
    gap: 8px;
  }
  .server input {
    flex: 1;
    min-width: 0;
  }
  .grid {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 6px 10px;
    align-items: baseline;
    font-size: 13px;
  }
  kbd {
    padding: 2px 6px;
    border: 0;
    border-radius: 6px;
    background: var(--m-raised);
    box-shadow: none;
    color: var(--m-text);
    font: 600 11px var(--m-mono);
    white-space: nowrap;
  }
</style>
