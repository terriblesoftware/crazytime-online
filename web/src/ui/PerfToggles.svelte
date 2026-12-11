<script lang="ts">
  import { BACKDROPS, LOOKS, session, type Backdrop, type Look } from "$app/session.svelte";
  import { t } from "$i18n/en";
  import Lever from "$ui/Lever.svelte";
  import SlideSwitch from "$ui/SlideSwitch.svelte";

  /**
   * Performance controls, on the start screen's corner panel and in the sidebar: the background on
   * a three-position slide switch (3D space, moving painted art, still picture) and animations on
   * a rocker switch, and which look (this pixel-art one or the flat minimal one, D89) on a
   * two-position slide switch. Switching looks happens in place; the game carries on.
   */
  function pickLook(look: Look) {
    session.sfx("click");
    session.saveSettings({ look });
  }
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
  <div class="backdrop" title={session.settings.animations ? undefined : t.settings.backdropLocked}>
    <SlideSwitch
      value={session.settings.backdrop}
      options={BACKDROPS}
      marks={t.settings.backdropMarks}
      names={t.settings.backdropNames}
      pick={pickBackdrop}
      label={t.settings.backdrop}
      cell={17}
    />
    <span class="name">{t.settings.backdrop}</span>
  </div>
  <Lever
    on={session.settings.animations}
    label={t.settings.animations}
    hint={t.settings.animationsHint}
    toggle={flipAnimations}
  />
  <div class="backdrop">
    <SlideSwitch
      value={session.settings.look}
      options={LOOKS}
      marks={t.settings.lookMarks}
      names={t.settings.lookNames}
      pick={pickLook}
      label={t.settings.look}
      cell={17}
    />
    <span class="name">{t.settings.look}</span>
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
  .backdrop {
    display: grid;
    justify-items: center;
    gap: 8px;
    padding-bottom: 1px;
  }
  .name {
    font: 8px var(--font-pix);
    color: #cfc6e4;
    letter-spacing: 0.06em;
  }
</style>
