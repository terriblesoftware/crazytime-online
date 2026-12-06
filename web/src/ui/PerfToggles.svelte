<script lang="ts">
  import { session, type ClientSettings } from "$app/session.svelte";
  import { t } from "$i18n/en";

  /** Performance switches (moving background, animations): the start screen corner and the sidebar. */
  type Flag = "liveBackdrop" | "animations";
  const FLAGS: readonly { key: Flag; label: string; hint: string }[] = [
    { key: "liveBackdrop", label: t.settings.liveBackdrop, hint: t.settings.liveBackdropHint },
    { key: "animations", label: t.settings.animations, hint: t.settings.animationsHint },
  ];

  /** the background only moves with animations on: off with them, its switch shows off (locked) */
  const locked = (key: Flag) => key === "liveBackdrop" && !session.settings.animations;
  const isOn = (key: Flag) => session.settings[key] && !locked(key);

  function flip(key: Flag) {
    if (locked(key)) return;
    const patch: Partial<ClientSettings> = { [key]: !session.settings[key] };
    session.saveSettings(patch);
    session.sfx("click");
  }
</script>

<div class="toggles">
  {#each FLAGS as flag (flag.key)}
    <button
      class="toggle"
      role="switch"
      aria-checked={isOn(flag.key)}
      aria-disabled={locked(flag.key)}
      class:locked={locked(flag.key)}
      title={locked(flag.key) ? t.settings.liveBackdropLocked : flag.hint}
      onclick={() => flip(flag.key)}
    >
      <span class="name">{flag.label}</span>
      <span class="rocker" class:on={isOn(flag.key)}>
        <span class="knob"></span>
        <span class="led"></span>
      </span>
      <span class="state">{isOn(flag.key) ? t.settings.on : t.settings.offSwitch}</span>
    </button>
  {/each}
</div>

<style>
  .toggles {
    display: grid;
    gap: 6px;
  }
  .toggle {
    display: grid;
    grid-template-columns: 1fr auto 3ch;
    gap: 8px;
    align-items: center;
    padding: 0;
    border: 0;
    background: none;
    color: var(--fg);
    font: 9px var(--font-pix);
    text-align: left;
    cursor: pointer;
  }
  .state {
    color: var(--muted);
  }
  .toggle.locked {
    opacity: 0.5;
    cursor: not-allowed;
  }
  /* a chunky pixel slide switch in a recessed slot, with a status LED */
  .rocker {
    position: relative;
    width: 34px;
    height: 16px;
    background: #07050c;
    box-shadow:
      inset 0 3px 0 #000,
      0 2px 0 rgb(255 255 255 / 12%);
  }
  .knob {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 14px;
    height: 12px;
    background: #8c8698;
    box-shadow:
      inset 2px 2px 0 #c9c3d4,
      inset -2px -2px 0 #4a4556;
    transition: left 120ms steps(3);
  }
  .on .knob {
    left: 18px;
  }
  .led {
    position: absolute;
    top: 6px;
    left: 22px;
    width: 4px;
    height: 4px;
    background: #3a1414;
  }
  .on .led {
    left: 8px;
    background: #6dff7a;
    box-shadow: 0 0 0 1px #1f6b26;
  }
</style>
