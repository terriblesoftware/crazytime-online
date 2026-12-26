<script lang="ts">
  import { BACKDROPS, session, type Backdrop } from "$app/session.svelte";
  import { lookChooser } from "$ui/lookChooser.svelte";
  import { t } from "$i18n/en";
  import Lever from "$ui/Lever.svelte";
  import { reading } from "$ui/reading.svelte";
  import SlideSwitch from "$ui/SlideSwitch.svelte";

  /**
   * Performance controls, on the start screen's corner panel and in the sidebar: the background on
   * a slide switch (3D space or moving painted art; locked without animations, when it is a still
   * picture) and animations on a rocker switch, and a key to switch the look (this pixel-art one or the flat minimal one,
   * D89), which asks again. Switching looks happens in place; the game carries on.
   */

  function pickBackdrop(backdrop: Backdrop) {
    session.saveSettings({ backdrop });
    session.sfx("click");
  }
  function flipAnimations() {
    session.saveSettings({ animations: !session.settings.animations });
    session.sfx("click");
  }
</script>

<div class="toggles">
  <div class="backdrop">
    <SlideSwitch
      value={session.settings.backdrop}
      options={BACKDROPS}
      marks={t.settings.backdropMarks}
      names={t.settings.backdropNames}
      pick={pickBackdrop}
      label={t.settings.backdrop}
      cell={reading.bigText ? 28 : 22}
      locked={session.settings.animations ? undefined : t.settings.backdropLocked}
    />
    <span class="name">{t.settings.backdrop}</span>
  </div>
  <Lever
    on={session.settings.animations}
    label={t.settings.animations}
    hint={t.settings.animationsHint}
    toggle={flipAnimations}
  />
  <!-- the button says what it does: no name under it -->
  <div class="backdrop switch-look">
    <button class="pbtn small look" onclick={() => lookChooser.ask()}>{t.settings.switchLook}</button>
  </div>
</div>

<style>
  .toggles {
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    gap: 10px;
    align-items: end;
    justify-items: center;
  }
  .switch-look {
    align-self: center;
  }
  .backdrop {
    display: grid;
    justify-items: center;
    gap: 8px;
    padding-bottom: 1px;
  }
  .look {
    font-size: 8px;
    line-height: 1.3;
    padding: 4px 6px;
  }
  .name {
    font: 8px var(--font-pix);
    color: #cfc6e4;
    letter-spacing: 0.06em;
  }
  :global(:root.big-text) .toggles {
    gap: 6px;
  }
  :global(:root.big-text) .name {
    font-size: 11px;
    letter-spacing: 0;
  }
  :global(:root.big-text) .look {
    padding-inline: 4px;
    font-size: 10px;
  }
</style>
