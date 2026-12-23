<script lang="ts">
  import { ON_PHONE, session } from "$app/session.svelte";
  import Game from "$ui/Game.svelte";
  import NetBanner from "$ui/NetBanner.svelte";
  import Start from "$ui/Start.svelte";
  import Toasts from "$ui/Toasts.svelte";
  import Arrival from "$ui/Arrival.svelte";
  import MinStart from "$ui/minimal/MinStart.svelte";
  import MinGame from "$ui/minimal/MinGame.svelte";
  import LookChooser from "$ui/LookChooser.svelte";
  import PhoneNote from "$ui/PhoneNote.svelte";
  import { lookChooser } from "$ui/lookChooser.svelte";
  import { zoom } from "$ui/zoom.svelte";
  import { warmTable } from "$app/table.svelte";
  import { bayDoor } from "$theme/art/bayDoor";
  import { scrollbarRoom } from "$theme/scrollbars";
  import { warmFonts } from "$theme/warmFonts";

  session.connect();
  const bar = scrollbarRoom();

  // while the start screen sits idle, do the slow first-time work of joining ahead (the table's
  // renderer, the bay door's shader), so the arrival starts without a stall
  const idle = (work: () => void) =>
    "requestIdleCallback" in window ? requestIdleCallback(work, { timeout: 4000 }) : setTimeout(work, 1500);
  $effect(() => {
    // on the start screen (again, after leaving a lobby too)
    if (lobby || minimal) return;
    idle(() => {
      void warmFonts();
      void warmTable();
      idle(() => bayDoor());
    });
  });
  const lobby = $derived(session.model.lobby);
  // the look is switched in place: both UIs read the same session, so the game carries on
  const minimal = $derived(session.settings.look === "minimal");
  // entering a lobby you asked to join or host plays the arrival (not when reconnecting); with
  // animations off it is skipped: it is only decoration
  let arrival = $state(false);
  // the abduction happens in the 3D space: with a lighter background only the bay door opens
  let abduct = $state(false);
  // before the DOM updates, so the lobby is never drawn without the cutscene over it
  $effect.pre(() => {
    if (lobby && session.arriving) {
      session.arriving = false;
      // the minimal look has a flat background and no cutscene
      arrival = session.settings.animations && !minimal;
      abduct = session.settings.backdrop === "space";
    }
  });
</script>

<svelte:window onpointerdown={() => session.audio.unlock()} onkeydown={() => session.audio.unlock()} />

<!-- scaled to fit the screen (ui/zoom): sized in its own pixels, so it fills the screen exactly.
     Not 100vh: on a phone that is the height without the browser's address bar, so the bottom of the
     app would be cut off while the bar shows. The measured height and the browser's own (dvh) should
     agree; the smaller counts if one lags behind, so the bottom is never out of reach. -->
<div
  class="app"
  style:zoom={zoom.value}
  style:--bar="{bar / zoom.value}px"
  style:width="{100 / zoom.value}vw"
  style:--app-h="min({zoom.height}px, {100 / zoom.value}dvh)"
>
  {#if minimal}
    {#if !lobby}
      <MinStart />
    {:else}
      <MinGame {lobby} />
    {/if}
  {:else if !lobby}
    <Start />
  {:else}
    <!-- the table is the lobby: players sit down, watch, and play from here -->
    <Game {lobby} />
  {/if}
</div>
{#if arrival}<Arrival {abduct} done={() => (arrival = false)} />{/if}
<!-- the popups over everything, scaled like the app (ui/zoom); they place themselves (fixed) -->
<div class="overlays" style:zoom={zoom.overlay}>
  {#if ON_PHONE && !minimal && !arrival}<PhoneNote />{/if}
  {#if lookChooser.open}<LookChooser />{/if}
  <NetBanner />
  <Toasts />
</div>

<style>
  .app {
    height: var(--app-h);
  }
</style>
