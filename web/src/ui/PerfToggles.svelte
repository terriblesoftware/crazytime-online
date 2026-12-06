<script lang="ts">
  import { session, type ClientSettings } from "$app/session.svelte";
  import { t } from "$i18n/en";
  import Lever from "$ui/Lever.svelte";

  /** Performance switches (moving background, animations) as levers with LEDs: the start screen corner and the sidebar. */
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
    <Lever
      on={isOn(flag.key)}
      label={flag.label}
      hint={locked(flag.key) ? t.settings.liveBackdropLocked : flag.hint}
      locked={locked(flag.key)}
      toggle={() => {
        flip(flag.key);
      }}
    />
  {/each}
</div>

<style>
  /* two levers side by side on the panel */
  .toggles {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    justify-items: center;
  }
</style>
