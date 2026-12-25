<script lang="ts">
  import { untrack } from "svelte";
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
  import Question from "$ui/tutorial/Question.svelte";
  import Tutorial from "$ui/tutorial/Tutorial.svelte";
  import { tutorial } from "$ui/tutorial/tutorial.svelte";
  import { lookChooser } from "$ui/lookChooser.svelte";
  import { zoom } from "$ui/zoom.svelte";
  import { warmUp } from "$ui/warmUp";
  import { scrollbarRoom } from "$theme/scrollbars";

  session.connect();
  const bar = scrollbarRoom();

  $effect(() => {
    // on the start screen (again, after leaving a lobby too): what joining needs, ahead of time
    if (!lobby && !minimal) warmUp();
  });
  const lobby = $derived(session.model.lobby);
  // the look is switched in place: both UIs read the same session, so the game carries on
  const minimal = $derived(session.settings.look === "minimal");
  // entering a lobby you asked to join or host plays the arrival (not when reconnecting); with
  // animations off it is skipped: it is only decoration
  let arrival = $state(false);
  // it still hides the lobby (its last haze does not: the lobby can be used by then)
  let hidden = $state(false);
  // the arrival builds the game screen under it when it is ready to (it takes a moment, in which
  // nothing moves)
  let held = $state(false);
  // the abduction happens in the 3D space: with a lighter background only the bay door opens
  let abduct = $state(false);
  $effect(() => {
    tutorial.covered = hidden;
  });
  // before the DOM updates, so the lobby is never drawn without the cutscene over it
  // in the tutorial, whatever the step does not ask for is dead
  $effect(() => (tutorial.guards ? untrack(() => tutorial.bar()) : undefined));
  $effect.pre(() => {
    // the lobby is gone before you were in it: the next one starts anew
    if (!lobby) arrival = hidden = held = false;
    if (lobby && session.arriving) {
      session.arriving = false;
      // the minimal look has a flat background and no cutscene
      arrival = hidden = held = session.settings.animations && !minimal;
      abduct = session.settings.backdrop === "space";
      if (arrival && tutorial.onStage) tutorial.boarding = abduct ? "saucer" : "doors";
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
  {:else if !held}
    <!-- the table is the lobby: players sit down, watch, and play from here -->
    <Game {lobby} />
  {/if}
</div>
{#if arrival}
  <Arrival
    {abduct}
    build={() => (held = false)}
    open={() => (hidden = false)}
    done={() => (arrival = hidden = false)}
  />
{/if}
<!-- the popups over everything, scaled like the app (ui/zoom); they place themselves (fixed) -->
<div class="overlays" style:zoom={zoom.overlay}>
  {#if ON_PHONE && !minimal && !arrival}<PhoneNote />{/if}
  <!-- (the first visit's question comes before the choice of look) -->
  {#if tutorial.asking}<Question />
  {:else if lookChooser.open}<LookChooser />{/if}
  <!-- (its robot stays for a moment to leave, also at the start of the arrival) -->
  {#if (tutorial.telling || tutorial.onStage) && (!hidden || tutorial.boarding)}<Tutorial />{/if}
  <!-- the tutorial goes on without a server -->
  {#if !session.scripted}<NetBanner />{/if}
  <Toasts />
</div>

<style>
  .app {
    height: var(--app-h);
  }
</style>
