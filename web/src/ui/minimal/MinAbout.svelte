<script lang="ts">
  import { t } from "$i18n/en";
  import { SOURCE } from "$lib/source";
  import { VERSION } from "$lib/version";

  /**
   * The version and a link to the source code, as a small quiet line (the classic look has them behind a
   * panel: ui/ServicePanel): last in the lobby tab, and in the start screen's settings, where there is
   * no lobby yet.
   */
</script>

<p>
  <span>{t.min.version(VERSION)}</span>
  <a href={SOURCE} target="_blank" rel="noopener noreferrer">{t.min.source}</a>
</p>

<style>
  p {
    display: flex;
    gap: 14px;
    margin: 0 4px;
    font: 500 12px/1.4 var(--m-font);
    color: var(--m-muted);
  }
  a {
    /* (easier to hit than it is tall) */
    margin: -8px;
    padding: 8px;
    color: inherit;
    text-underline-offset: 2px;
  }
  a:hover {
    color: var(--m-text);
  }
  a:focus-visible {
    outline: 2px solid var(--m-accent);
    outline-offset: -4px;
    border-radius: 8px;
  }
</style>
