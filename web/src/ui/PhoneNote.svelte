<script lang="ts">
  import { t } from "$i18n/en";
  import { lookChooser } from "$ui/lookChooser.svelte";

  /**
   * The way back out of the classic look on a phone: that look is laid out for a big screen and
   * shrunk to fit, its own "switch theme" keys too small to read or hit. This one keeps its size.
   */
</script>

<button class="pbtn" onclick={() => lookChooser.ask()}>{t.settings.switchLook}</button>

<style>
  button {
    position: fixed;
    right: max(10px, env(safe-area-inset-right));
    bottom: max(10px, env(safe-area-inset-bottom));
    z-index: 75;
    min-height: 44px;
    padding: 8px 14px;
    font-size: 12px;
  }
</style>
