<script lang="ts">
  import { t } from "$i18n/en";
  import MinAsk from "$ui/minimal/MinAsk.svelte";
  import { spectate } from "$ui/panel.svelte";

  /** "Watch instead?" (minimal look): giving up your seat in the running match (ui/panel.svelte.ts) */
</script>

<MinAsk
  title={t.sidebar.spectateTitle}
  text={t.sidebar.spectateWarning}
  no={t.sidebar.spectateNo}
  yes={t.sidebar.spectateYes}
  cancel={() => spectate.cancel()}
  confirm={() => spectate.confirm()}
/>
