<script lang="ts">
  import { session } from "$app/session.svelte";
  import Game from "$ui/Game.svelte";
  import Lobby from "$ui/Lobby.svelte";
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
  {:else if !lobby.game}
    <Lobby {lobby} />
  {:else}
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
