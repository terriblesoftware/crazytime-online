<script lang="ts">
  import { session, LOOKS } from "$app/session.svelte";
  import { t } from "$i18n/en";

  /**
   * This device's settings in the minimal look: which look, animations, the three volumes, the
   * server (only off a lobby) and, with a keyboard, the controls.
   */
  let { inLobby }: { inLobby: boolean } = $props();
  let server = $state(session.settings.endpoint);
  const M = t.min;
</script>

<div class="m-group">
  <span class="m-label">{M.look}</span>
  <div class="m-seg" role="radiogroup" aria-label={M.look}>
    {#each LOOKS as look (look)}
      <button
        role="radio"
        aria-checked={session.settings.look === look}
        onclick={() => session.saveSettings({ look })}
      >
        {M.looks[look]}
      </button>
    {/each}
  </div>
  <p class="m-note">{M.lookNote}</p>
</div>

<div class="m-group">
  <label class="row">
    <span>{M.animations}</span>
    <input
      class="switch"
      type="checkbox"
      role="switch"
      checked={session.settings.animations}
      onchange={(e) => session.saveSettings({ animations: e.currentTarget.checked })}
    />
  </label>
  {#each [["masterVolume", M.master], ["musicVolume", M.music], ["sfxVolume", M.sfx]] as const as [key, label] (key)}
    <label class="slider">
      <span class="m-label">{label}</span>
      <input
        type="range"
        min="0"
        max="1"
        step="0.05"
        value={session.settings[key]}
        oninput={(e) => session.saveSettings({ [key]: Number(e.currentTarget.value) })}
        onchange={() => session.sfx("click")}
      />
    </label>
  {/each}
</div>

<div class="m-group">
  <span class="m-label">{t.settings.server}</span>
  {#if inLobby}
    <span class="mono">{session.settings.endpoint}</span>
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

<div class="m-group keys">
  <span class="m-label">{t.sidebar.controls}</span>
  <div class="grid">
    {#each t.controls as [key, what] (key)}<kbd>{key}</kbd><span>{what}</span>{/each}
  </div>
</div>

<style>
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 44px;
    font-size: 15px;
  }
  .switch {
    appearance: none;
    position: relative;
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
    border-radius: 6px;
    background: var(--m-raised);
    font: 600 11px var(--m-mono);
    white-space: nowrap;
  }
  /* the keyboard list only matters with a keyboard */
  @media (pointer: coarse) {
    .keys {
      display: none;
    }
  }
</style>
