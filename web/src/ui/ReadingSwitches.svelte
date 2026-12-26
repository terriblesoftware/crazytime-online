<script lang="ts">
  import { session } from "$app/session.svelte";
  import { t } from "$i18n/en";
  import { READING_SWITCHES } from "$ui/reading.svelte";

  /** the switches that make the classic look easier to read, on a recessed plate in the client tab */
</script>

<div class="plate">
  {#each READING_SWITCHES as key (key)}
    <button
      role="switch"
      aria-checked={session.settings[key]}
      title={t.settings.reading[key].hint}
      onclick={() => {
        session.saveSettings({ [key]: !session.settings[key] });
        session.sfx("click");
      }}
    >
      {t.settings.reading[key].name}<i aria-hidden="true"></i>
    </button>
  {/each}
</div>

<style>
  .plate {
    display: grid;
    padding: 4px 0;
    background: #15101f;
    border: 2px solid #07050c;
    box-shadow:
      inset 2px 2px 0 #000,
      0 2px 0 #3a3150;
  }
  button {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 8px;
    padding: 5px 10px;
    border: 0;
    background: none;
    font: 15px/1.2 var(--font-body);
    text-align: left;
  }
  button:focus-visible {
    outline-offset: -2px;
  }
  i {
    position: relative;
    width: 40px;
    height: 18px;
    background: #05040a;
    border: 2px solid #07050c;
    box-shadow:
      inset 0 2px 0 #000,
      0 1px 0 #3a3150;
  }
  i::after {
    content: "";
    position: absolute;
    inset: 0 18px 0 0;
    background: #5d5675;
    box-shadow:
      inset 0 2px 0 #8e87a6,
      inset 0 -2px 0 #2a2433;
    transition: transform 80ms linear;
  }
  [aria-checked="true"] i::after {
    transform: translateX(18px);
    background: #6dc3d8;
    box-shadow:
      inset 0 2px 0 #c9f5ff,
      inset 0 -2px 0 var(--star-deep);
  }
</style>
