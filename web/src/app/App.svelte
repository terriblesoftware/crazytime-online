<script lang="ts">
  import { session } from "$app/session.svelte";
  import Game from "$ui/Game.svelte";
  import NetBanner from "$ui/NetBanner.svelte";
  import Start from "$ui/Start.svelte";
  import Toasts from "$ui/Toasts.svelte";
  import Arrival from "$ui/Arrival.svelte";

  session.connect();
  const lobby = $derived(session.model.lobby);
  // entering a lobby you asked to join or host plays the arrival (not when reconnecting); with
  // animations off it is skipped: it is only decoration
  let arrival = $state(false);
  // the abduction happens in the 3D space: with a lighter background only the bay door opens
  let abduct = $state(false);
  // before the DOM updates, so the lobby is never drawn without the cutscene over it
  $effect.pre(() => {
    if (lobby && session.arriving) {
      session.arriving = false;
      arrival = session.settings.animations;
      abduct = session.settings.backdrop === "space";
    }
  });
</script>

<svelte:window onpointerdown={() => session.audio.unlock()} onkeydown={() => session.audio.unlock()} />

<div class="app">
  {#if !lobby}
    <Start />
  {:else}
    <!-- the table is the lobby: players sit down, watch, and play from here -->
    <Game {lobby} />
  {/if}
</div>
{#if arrival}<Arrival {abduct} done={() => (arrival = false)} />{/if}
<NetBanner />
<Toasts />

<style>
  .app {
    height: 100%;
  }
</style>
