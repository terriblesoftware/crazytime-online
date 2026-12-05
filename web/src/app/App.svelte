<script lang="ts">
  import { session } from "$app/session.svelte";
  import Game from "$ui/Game.svelte";
  import NetBanner from "$ui/NetBanner.svelte";
  import Start from "$ui/Start.svelte";
  import Toasts from "$ui/Toasts.svelte";

  session.connect();
  const lobby = $derived(session.model.lobby);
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
<NetBanner />
<Toasts />

<style>
  .app {
    height: 100%;
  }
</style>
