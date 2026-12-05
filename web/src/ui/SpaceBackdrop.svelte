<script lang="ts">
  import { SPACE_ART_URL } from "$theme/art/space";

  /** the painted space backdrop (warped space-time, a gravity well, drifting melted clocks) */
</script>

<div class="space" style:background-image="url({SPACE_ART_URL})" aria-hidden="true"></div>

<style>
  .space {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background-size: cover;
    background-position: 40% 50%;
  }
  /* a soft vignette keeps panels readable over the brightest streaks */
  .space::after {
    content: "";
    position: absolute;
    inset: 0;
    background: radial-gradient(120% 100% at 50% 50%, transparent 55%, rgb(5 3 10 / 55%));
  }
</style>
