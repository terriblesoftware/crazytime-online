<script lang="ts">
  import { THEMES, session } from "$app/session.svelte";
  import { LOOK_PREVIEW_URL } from "$theme/art/brand";
  import { lookChooser } from "$ui/lookChooser.svelte";
  import type { LobbyModel } from "$model/model";
  import { t } from "$i18n/en";
  import Icon from "$ui/minimal/Icon.svelte";

  /**
   * This device's settings (the Device tab, and the start screen's settings sheet): the volumes,
   * the colours as small pictures, the look (always through the chooser popup, which shows both
   * looks side by side), animations, the server, the keyboard.
   */
  let { lobby }: { lobby: LobbyModel | null } = $props();
  let server = $state(session.settings.endpoint);
  let badServer = $state(false);
  const M = t.min;
  const VOLUMES = [
    ["masterVolume", M.master],
    ["musicVolume", M.music],
    ["sfxVolume", M.sfx],
  ] as const;
  // (the controls list leaves out clicking your pile: in this look a seat is not a control)
  const KEYS = t.controls.filter(([key]) => key !== "CLICK PILE");
</script>

<div class="client">
  <h3 class="m-label">{M.sound}</h3>
  <div class="m-box sound">
    {#each VOLUMES as [key, label] (key)}
      <label class="slider" style:--v={session.settings[key]}>
        <span>{label}</span><b>{Math.round(session.settings[key] * 100)}</b>
        <span class="track" aria-hidden="true"><i></i><i></i></span>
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
  </div>

  <h3 class="m-label">{M.colours}</h3>
  <div class="colours" role="radiogroup" aria-label={M.colours}>
    {#each THEMES as theme (theme)}
      <button
        role="radio"
        aria-checked={session.settings.theme === theme}
        onclick={() => {
          session.saveSettings({ theme });
        }}
      >
        <span class="mini {theme}"><i></i><i></i></span>{M.themes[theme]}
      </button>
    {/each}
  </div>

  <h3 class="m-label">{M.look}</h3>
  <div class="m-box">
    <button class="m-row look" aria-label={M.switchLook} onclick={() => lookChooser.ask()}>
      <img src={LOOK_PREVIEW_URL.minimal} alt="" />
      <span class="grow">{M.looks.minimal}</span>
      <span class="change">{M.switchLook}<Icon name="chevron" size={18} stroke={2.4} /></span>
    </button>
    <label class="m-row">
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
  </div>

  <h3 class="m-label">{M.server}</h3>
  {#if lobby}
    <div class="m-box"><span class="m-row address">{session.settings.endpoint}</span></div>
    <p class="m-note">{t.settings.serverLocked}</p>
  {:else}
    <form
      class="server"
      onsubmit={(e) => {
        e.preventDefault();
        badServer = !session.setServer(server);
        if (!badServer) server = session.settings.endpoint;
      }}
    >
      <input class="m-field address" bind:value={server} aria-label={t.settings.server} spellcheck="false" />
      <button class="m-btn" type="submit">{M.apply}</button>
    </form>
    {#if badServer}<p class="m-note" role="status">{t.start.badServer}</p>{/if}
  {/if}

  <div class="keys">
    <h3 class="m-label">{M.keyboard}</h3>
    <dl class="m-box">
      {#each KEYS as [key, what] (key)}<dt><kbd>{key}</kbd></dt>
        <dd>{what}</dd>{/each}
    </dl>
  </div>
</div>

<style>
  .client {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  h3 {
    margin: 12px 4px 0;
  }
  h3:first-child {
    margin-top: 0;
  }
  .sound {
    display: grid;
    gap: 10px;
    padding: 14px;
  }
  .slider {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 5px 8px;
    font: 500 16px/1.2 var(--m-font);
  }
  .slider b {
    font-variant-numeric: tabular-nums;
    color: var(--m-muted);
  }
  /* like the volume on Android: the filled part, a thin tall bar with a gap on either side, and
     the empty part with a dot at its end; at 0 nothing is filled. The input over it is only the bar */
  .track,
  .slider input {
    grid-area: 2 / 1 / 3 / -1;
    height: 40px;
  }
  .track {
    --bar-w: 4px;
    --gap: 5px;
    --at: calc((100% - var(--bar-w)) * var(--v));
    position: relative;
  }
  .track i {
    position: absolute;
    top: 6px;
    bottom: 6px;
    overflow: hidden;
  }
  .track i:first-child {
    left: 0;
    width: max(0px, var(--at) - var(--gap));
    border-radius: 10px 3px 3px 10px;
    background: var(--m-accent);
  }
  .track i:last-child {
    left: min(100%, var(--at) + var(--bar-w) + var(--gap));
    right: 0;
    border-radius: 3px 10px 10px 3px;
    background: var(--m-raised);
  }
  .track i:last-child::after {
    content: "";
    position: absolute;
    top: calc(50% - 2.5px);
    right: 11px;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--m-accent);
  }
  .slider input {
    position: relative;
    appearance: none;
    width: 100%;
    margin: 0;
    border-radius: 10px;
    background: none;
    cursor: grab;
  }
  .slider input:focus-visible,
  .colours button:focus-visible,
  .switch:focus-visible {
    outline: 2px solid var(--m-text);
    outline-offset: 2px;
  }
  .look:focus-visible {
    outline: 2px solid var(--m-accent);
    outline-offset: -2px;
  }
  .slider input::-webkit-slider-thumb {
    appearance: none;
    width: 4px;
    height: 40px;
    border-radius: 2px;
    background: var(--m-accent);
  }
  .slider input::-moz-range-thumb {
    width: 4px;
    height: 40px;
    border: 0;
    border-radius: 2px;
    background: var(--m-accent);
  }
  .slider input::-moz-range-track {
    background: none;
  }
  .colours {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
  }
  .colours button {
    display: grid;
    gap: 7px;
    padding: 6px 6px 9px;
    border: 0;
    border-radius: 16px;
    background: var(--box, var(--m-surface));
    color: inherit;
    font: 700 14px var(--m-font);
    cursor: pointer;
  }
  .colours [aria-checked="true"] {
    box-shadow: 0 0 0 3px var(--m-accent);
  }
  /* the table in each scheme's own colours */
  .mini {
    display: grid;
    place-items: center;
    height: 58px;
    border-radius: 11px;
    overflow: hidden;
  }
  .mini.dark {
    background: #161130;
  }
  .mini.light {
    background: #eee9fc;
  }
  .mini.system {
    background: linear-gradient(115deg, #161130 50%, #eee9fc 50.5%);
  }
  .mini i {
    grid-area: 1 / 1;
    border-radius: 50%;
  }
  .mini i:nth-child(1) {
    width: 42px;
    height: 42px;
    border: 4px solid #7a68e0;
    background: #a99bef;
  }
  .mini i:nth-child(2) {
    width: 3px;
    height: 14px;
    margin-bottom: 12px;
    border-radius: 2px;
    background: #1f1740;
  }
  .look {
    width: 100%;
    padding: 8px 14px 8px 8px;
    border: 0;
    background: none;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  .look img {
    width: 72px;
    aspect-ratio: 1.5;
    object-fit: cover;
    border-radius: 11px;
  }
  .grow {
    flex: 1;
    font-weight: 700;
  }
  .change {
    display: flex;
    align-items: center;
    gap: 4px;
    font-weight: 700;
    font-size: 15px;
    color: var(--m-accent);
  }
  .change :global(svg) {
    rotate: -90deg;
  }
  .switch {
    appearance: none;
    position: relative;
    flex: none;
    width: 54px;
    height: 32px;
    margin: 0;
    border-radius: 16px;
    background: var(--m-raised);
    cursor: pointer;
    transition: background 150ms;
  }
  .switch::after {
    content: "";
    position: absolute;
    top: 4px;
    left: 4px;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: var(--m-muted);
    transition:
      translate 150ms,
      background 150ms;
  }
  .switch:checked {
    background: var(--m-accent);
  }
  .switch:checked::after {
    translate: 22px 0;
    background: var(--m-on-accent);
  }
  .address {
    min-width: 0;
    font-size: 14px;
    overflow-wrap: anywhere;
  }
  .server {
    display: flex;
    gap: 8px;
  }
  .server input {
    flex: 1;
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 9px 12px;
    align-items: baseline;
    margin: 8px 0 0;
    padding: 14px;
    font-size: 14px;
    line-height: 1.35;
  }
  dd {
    margin: 0;
  }
  kbd {
    padding: 2px 7px;
    border: 0;
    border-radius: 6px;
    background: var(--m-raised);
    box-shadow: none;
    color: var(--m-text);
    font: 700 12px var(--m-font);
    white-space: nowrap;
  }
  /* no keyboard, no list of its keys */
  @media (hover: none) and (pointer: coarse) {
    .keys {
      display: none;
    }
  }
</style>
