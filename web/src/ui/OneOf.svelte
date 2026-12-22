<script lang="ts">
  /**
   * A label that changes with the state, always taking the room of the longest one it can be, so
   * nothing around it moves: `text` shows, `room` lists the others.
   */
  let { text, room }: { text: string; room: readonly string[] } = $props();
</script>

<span class="one-of">
  <span>{text}</span>
  {#each room as other (other)}<span class="room" aria-hidden="true">{other}</span>{/each}
</span>

<style>
  .one-of {
    display: inline-grid;
    justify-items: center;
    align-items: center;
  }
  .one-of > span {
    grid-area: 1 / 1;
    white-space: nowrap;
  }
  .room {
    visibility: hidden;
  }
</style>
