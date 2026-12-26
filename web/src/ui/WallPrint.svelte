<script lang="ts">
  import { t } from "$i18n/en";
  import { SOURCE } from "$lib/source";
  import { VERSION } from "$lib/version";
  import Engraved from "$ui/Engraved.svelte";

  /**
   * The version and the link to the source code, milled straight into the sidebar's wall: where there
   * is no room for the panel they are behind otherwise (ui/ServicePanel).
   */
</script>

<div class="print">
  <Engraved text={t.sidebar.bay.version(VERSION)} size={15} />
  <a href={SOURCE} target="_blank" rel="noopener noreferrer">
    <Engraved text={t.sidebar.bay.source} arrow size={15} />
  </a>
</div>

<style>
  .print {
    /* (with paint in the letters: they are to be read) */
    --floor: #b9add8;
    --shade: #07040d;
    --shine: #e9e1ff;
    --burr: #6a5f92;
    display: flex;
    justify-content: center;
    gap: 22px;
    margin-top: auto;
    padding: 18px 0 2px;
  }
  a {
    outline: none;
  }
  a:hover,
  a:focus-visible {
    --floor: var(--star);
  }
</style>
