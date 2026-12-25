<script lang="ts">
  import { isHost, type LobbyModel } from "$model/model";
  import { t } from "$i18n/en";
  import { hasAddedRules, lobbySettings, panel } from "$ui/panel.svelte";
  import { exportRules, importRules } from "$ui/ruleFiles";
  import { toDraft, type SettingsDraft } from "$ui/settingsDraft";
  import { STEP_GROUPS, changes, step, stepValue, typed, type Step } from "$ui/minimal/steps";

  /**
   * The lobby settings in the minimal look: grouped, stepped with minus and plus (hold to run on),
   * or typed into the number itself. The draft is the classic form's own (ui/panel.svelte.ts), so a
   * half-made change survives switching looks. Apply and Undo appear once something differs.
   */
  let { lobby }: { lobby: LobbyModel } = $props();
  const M = t.min;
  const host = $derived(isHost(lobby));
  const draft = $derived(lobbySettings.draft);
  const from = $derived(toDraft(lobby.settings));
  const changed = $derived(changes(draft, from));

  const UNIT: Partial<Record<Step, string>> = {
    timeout: M.seconds,
    reaction: M.seconds,
    autoRound: M.seconds,
    autoMatch: M.seconds,
  };
  const none = (key: Step) => (key === "cards" ? M.wholeDeck : key === "pickup" ? M.unlimited : M.off);
  const set = (next: SettingsDraft | null) => {
    if (next) lobbySettings.draft = next;
    return next !== null;
  };

  // ---- holding a key runs on
  let timer = 0;
  function hold(key: Step, way: -1 | 1) {
    let wait = 420;
    const run = () => {
      if (!set(step(lobbySettings.draft, key, way))) return;
      wait = 70;
      timer = window.setTimeout(run, wait);
    };
    timer = window.setTimeout(run, wait);
  }
  const release = () => {
    clearTimeout(timer);
  };
  $effect(() => release);
</script>

{#snippet key(name: Step, way: -1 | 1)}
  <button
    type="button"
    class="step"
    class:plus={way > 0}
    aria-label={way > 0 ? M.more(M.settings[name]) : M.less(M.settings[name])}
    disabled={!host || step(draft, name, way) === null}
    onclick={() => {
      set(step(draft, name, way));
    }}
    onpointerdown={() => {
      hold(name, way);
    }}
    onpointerup={release}
    onpointerleave={release}
    onpointercancel={release}
  ></button>
{/snippet}

<form
  class="settings"
  onsubmit={(event) => {
    event.preventDefault();
    lobbySettings.apply();
  }}
>
  {#if !host}<p class="m-note">{t.sidebar.hostOnlySettings}</p>{/if}
  {#each STEP_GROUPS as [group, keys] (group)}
    <h3 class="m-label">{M.settingGroups[group]}</h3>
    <div class="m-box">
      {#each keys as name (name)}
        {@const value = stepValue(draft, name)}
        {@const unit = value === null ? undefined : UNIT[name]}
        <label class="m-row" class:changed={changed.includes(name)}>
          <span>{M.settings[name]}</span>
          <span class="stepper">
            {@render key(name, -1)}
            <span class="value">
              <input
                class:word={value === null}
                style:width={value === null ? "100%" : `${String(Math.max(1, String(value ?? "").length))}ch`}
                inputmode="decimal"
                autocomplete="off"
                disabled={!host}
                placeholder={none(name)}
                value={value ?? ""}
                onfocus={(e) => {
                  e.currentTarget.select();
                }}
                onchange={(e) => {
                  set(typed(draft, name, e.currentTarget.value));
                  // what it was taken as (a value out of range is moved into it)
                  e.currentTarget.value = String(stepValue(lobbySettings.draft, name) ?? "");
                }}
              />{#if unit}<small>{unit}</small>{/if}
            </span>
            {@render key(name, 1)}
          </span>
        </label>
      {/each}
      {#if group === "lobby"}
        <label class="m-row" class:changed={changed.includes("log")} title={t.settings.logHint}>
          <span>{M.settings.log}</span>
          <input
            class="m-switch"
            type="checkbox"
            role="switch"
            disabled={!host}
            checked={draft.log}
            onchange={(e) => {
              set({ ...draft, log: e.currentTarget.checked });
            }}
          />
        </label>
      {/if}
    </div>
  {/each}
  <h3 class="m-label">{M.settingGroups.rules}</h3>
  <div class="files">
    <button class="m-btn" type="button" disabled={!hasAddedRules(lobby)} onclick={() => exportRules(lobby)}>
      {M.exportRules}
    </button>
    {#if host}<button class="m-btn" type="button" onclick={importRules}>{M.importRules}</button>{/if}
  </div>
  {#if host}
    {#if panel.resetting}
      <div class="ask">
        <span>{M.resetAsk}</span>
        <button class="m-btn danger" type="button" onclick={() => panel.resetRules()}>{M.resetYes}</button>
        <button class="m-btn" type="button" onclick={() => (panel.resetting = false)}>{M.resetNo}</button>
      </div>
    {:else}
      <button
        class="m-btn danger"
        type="button"
        disabled={!hasAddedRules(lobby)}
        onclick={() => (panel.resetting = true)}
      >
        {M.resetRules}
      </button>
    {/if}
  {/if}
  {#if host}
    <!-- Enter in a field applies, also before the bar is up -->
    <div class="apply" class:up={changed.length > 0} inert={changed.length === 0}>
      <button class="m-btn" type="button" onclick={() => set(from)}>{M.undo}</button>
      <button class="m-btn primary" type="submit">{M.applyN(changed.length)}</button>
    </div>
  {/if}
</form>

<style>
  .files {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .ask {
    /* as tall as the key it replaces */
    display: flex;
    align-items: center;
    gap: 6px;
    height: 48px;
    padding-left: 4px;
  }
  .ask span {
    flex: 1;
    font-weight: 700;
    font-size: 14px;
    line-height: 1.25;
  }
  .ask .m-btn {
    padding: 0 13px;
  }
  .settings {
    container-type: inline-size;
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
  .m-row {
    padding-right: 8px;
    font-size: 15px;
  }
  .stepper {
    flex: none;
    display: flex;
    align-items: center;
  }
  .step {
    position: relative;
    width: 42px;
    height: 42px;
    border: 0;
    border-radius: 12px;
    background: var(--m-raised);
    color: var(--m-text);
    cursor: pointer;
    touch-action: manipulation;
  }
  .step::before,
  .plus::after {
    content: "";
    position: absolute;
    inset: 0;
    width: 16px;
    height: 3px;
    margin: auto;
    border-radius: 2px;
    background: currentColor;
  }
  .plus::after {
    rotate: 90deg;
  }
  .step:is(:disabled, :global(.barred)) {
    opacity: 0.35;
    cursor: default;
  }
  .step:focus-visible {
    outline: 2px solid var(--m-accent);
  }
  .value {
    display: flex;
    align-items: baseline;
    justify-content: center;
    width: 62px;
  }
  .value small {
    font: 600 13px var(--m-font);
    color: var(--m-muted);
  }
  .value input {
    min-width: 0;
    padding: 6px 0;
    border: 0;
    background: none;
    color: var(--m-text);
    font: 800 19px/1.2 var(--m-font);
    font-variant-numeric: tabular-nums;
    text-align: center;
  }
  .value input.word {
    font-size: 14px;
  }
  .value input::placeholder {
    color: inherit;
    opacity: 1;
  }
  .value input:focus {
    outline: none;
    box-shadow: 0 2px 0 var(--m-accent);
  }
  .changed .value input {
    color: var(--m-accent);
  }
  .apply {
    position: sticky;
    bottom: 0;
    /* its room is always there: the form is as long with changes as without */
    display: grid;
    visibility: hidden;
    grid-template-columns: auto 1fr;
    gap: 8px;
    margin-top: 6px;
    padding: 8px;
    border-radius: 20px;
    background: var(--m-surface);
    box-shadow: 0 6px 24px var(--m-shade);
  }
  .apply.up {
    visibility: visible;
  }
  /* the wide screens' column */
  @container (max-width: 310px) {
    .m-row {
      padding-left: 12px;
      font-size: 14px;
    }
    .step {
      width: 36px;
      height: 38px;
    }
    .value {
      width: 54px;
    }
    .value input {
      font-size: 17px;
    }
  }
</style>
