<script lang="ts">
  import { LOBBY_CODE_LENGTH } from "$lib/lobbyCode";
  import { t } from "$i18n/en";

  /** the lobby code, typed onto flap tiles: a real text field lies over them, unseen */
  let { value = $bindable(), bad, oninput }: { value: string; bad: boolean; oninput: () => void } = $props();
  let input: HTMLInputElement | undefined = $state();
  let focused = $state(false);
  const tiles = $derived(Array.from({ length: LOBBY_CODE_LENGTH }, (_, i) => value.charAt(i)));

  // the tiles have no cursor to move: typing always goes on at the end
  function atEnd() {
    if (input && input.selectionStart === input.selectionEnd)
      input.setSelectionRange(value.length, value.length);
  }
</script>

<div class="tiles" class:bad class:focused>
  {#each tiles as ch, i (i)}
    <span class:caret={focused && i === value.length}>
      {#if ch}{#key ch}<b>{ch}</b>{/key}{:else if value === "" && !focused}<i>
          {t.start.codePlaceholder[i]}
        </i>{/if}
    </span>
  {/each}
  <input
    bind:this={input}
    bind:value
    {oninput}
    onfocus={() => (focused = true)}
    onblur={() => (focused = false)}
    onselect={atEnd}
    onclick={atEnd}
    maxlength={LOBBY_CODE_LENGTH}
    placeholder={t.start.codePlaceholder}
    autocomplete="off"
    spellcheck="false"
    aria-label={t.start.code}
    aria-invalid={bad}
  />
</div>

<style>
  .tiles {
    position: relative;
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 3px;
    min-width: 0;
    height: 54px;
    padding: 4px;
    background: #0b0812;
    border: 3px solid #07050c;
    box-shadow:
      inset 0 3px 0 #000,
      0 3px 0 #3a3054;
  }
  .focused {
    box-shadow:
      inset 0 3px 0 #000,
      0 0 0 2px var(--accent);
  }
  .bad {
    border-color: var(--danger);
  }
  input {
    position: absolute;
    inset: 0;
    width: 100%;
    opacity: 0;
    cursor: text;
  }
  span {
    position: relative;
    background: linear-gradient(#2a2438 50%, #171221 50%);
  }
  b,
  i {
    display: grid;
    place-items: center;
    height: 100%;
    font: 36px/1 var(--font-term);
  }
  b {
    color: var(--star);
    background: linear-gradient(#2a2438 50%, #171221 50%);
    animation: drop 160ms steps(4);
  }
  i {
    color: #5d5380;
  }
  span::after {
    content: "";
    position: absolute;
    inset: calc(50% - 1px) 0 auto;
    height: 1px;
    background: #050307;
  }
  .caret::before {
    content: "";
    position: absolute;
    inset: auto 22% 5px;
    height: 3px;
    background: var(--accent);
    animation: blink 0.8s steps(1) infinite;
  }
  @keyframes blink {
    50% {
      opacity: 0;
    }
  }
  @keyframes drop {
    from {
      transform: scaleY(0);
      transform-origin: 50% 0;
    }
  }
</style>
