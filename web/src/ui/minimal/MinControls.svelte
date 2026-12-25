<script lang="ts">
  import { session } from "$app/session.svelte";
  import type { HitType } from "$protocol/generated/HitType";
  import { readTypedDigits } from "$protocol/counts";
  import type { ClockState } from "$input/clock";
  import type { Snippet } from "svelte";
  import { onBump } from "$ui/bump.svelte";
  import { extraArtUrl } from "$theme/art/scans";
  import { t } from "$i18n/en";
  import HandSign from "$ui/minimal/HandSign.svelte";
  import Icon from "$ui/minimal/Icon.svelte";

  /**
   * The minimal look's controls (D89), like a calculator: the display on top (the last call, the
   * typed time, delete, "the name of this rule"), the hits, two rows of digits, and say / lay / both
   * (D105). On a phone the error key stands with the hits; on a wide screen the error button is on
   * its own (bottom left of the table), so `layout` = "panel" leaves it out. Always there; before
   * you are dealt in (`disabled`) the keys are flat outlines and the display shows `waiting`.
   */
  let {
    layout,
    clock,
    shake,
    disabled,
    lastCall,
    waiting,
    digit,
    backspace,
    phrase,
    say,
    lay,
    sayLay,
    hit,
    report,
    won,
    keyHints = true,
  }: {
    layout: "phone" | "panel";
    clock: ClockState;
    shake: number;
    disabled: boolean;
    lastCall: { name: string; said: string } | null;
    /** in the display while there is nothing to type */
    waiting: Snippet;
    digit: (d: string) => void;
    backspace: () => void;
    phrase: () => void;
    say: () => void;
    lay: () => void;
    sayLay: () => void;
    hit: (type: HitType) => void;
    report: () => void;
    /** out of cards: the win key, in place of the digits */
    won: (() => void) | undefined;
    /** the keyboard letters on the hit keys (not on cramped or touch screens) */
    keyHints?: boolean;
  } = $props();

  const cardBack = extraArtUrl("back");
  const M = t.min;
  const HITS: readonly { type: HitType; key: string }[] = [
    { type: "Double", key: "A" },
    { type: "Single", key: "S" },
    { type: "UpsideDown", key: "D" },
  ];

  const spoken = $derived(clock.on && clock.phrase);
  const typed = $derived(clock.on && !clock.phrase ? readTypedDigits(clock.digits) : null);

  let display: HTMLElement | undefined = $state();
  onBump(
    () => shake,
    () =>
      session.settings.animations &&
      display?.animate(
        [{ transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "none" }],
        { duration: 160 },
      ),
  );
</script>

<div class="controls {layout}" data-tutorial="controls" class:idle={disabled}>
  <div class="display" data-tutorial="screen" bind:this={display}>
    {#if disabled}
      {@render waiting()}
    {:else}
      <div class="read">
        <span class="call">
          {#if lastCall}{M.lastCall(lastCall.name)} <b>{lastCall.said}</b>{:else}{M.noCall}{/if}
        </span>
        <output class="time" class:said={spoken} class:bad={typed?.kind === "invalid"} aria-live="polite">
          {#if spoken}{M.ruleName}{:else if typed && typed.kind !== "empty"}{typed.text}{:else}<span
              class="empty"
              class:on={clock.on}
            >
              00:00
            </span>{/if}
        </output>
      </div>
      <button class="del" data-tutorial="delete" aria-label={M.backspace} onclick={backspace}>
        <Icon name="backspace" />
      </button>
      <button class="phrase" class:on={spoken} aria-pressed={spoken} title={M.ruleNameHint} onclick={phrase}>
        {M.ruleName}
      </button>
    {/if}
  </div>

  <div class="hits">
    {#each HITS as { type, key } (type)}
      <button
        class="hit"
        data-tutorial="hit-{type}"
        {disabled}
        aria-label={M.hitNames[type]}
        onclick={() => hit(type)}
      >
        <span class="sign"><HandSign hit={type} /></span>
        <span class="name">{M.hits[type]}</span>
        {#if layout === "panel" && keyHints}<kbd>{key}</kbd>{/if}
      </button>
    {/each}
    {#if layout === "phone"}
      <button class="hit err" data-tutorial="error" {disabled} aria-label={t.game.error} onclick={report}>
        <span class="sign"><Icon name="alert" size={30} stroke={3.4} /></span><span class="name">
          {M.error}
        </span>
      </button>
    {/if}
  </div>

  {#if won}
    <!-- out of cards: one long key in place of the digits, as in the classic look -->
    <button class="key wonkey" data-tutorial="win" onclick={won}>
      <Icon name="trophy" size={26} />{M.iWon}
    </button>
  {:else}
    <div class="digits">
      {#each ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"] as d (d)}
        <button class="key" data-tutorial="digit-{d}" {disabled} onclick={() => digit(d)}>{d}</button>
      {/each}
    </div>
  {/if}
  <div class="actions">
    <button class="key" {disabled} aria-label={M.say} title={M.say} onclick={say}>
      <Icon name="megaphone" size={25} />
    </button>
    <button class="key" {disabled} aria-label={M.lay} title={M.lay} onclick={lay}>
      <img src={cardBack} alt="" />
    </button>
    <button
      class="key primary"
      data-tutorial="say-lay"
      {disabled}
      aria-label={M.sayLay}
      title={M.sayLay}
      onclick={sayLay}
    >
      <Icon name="megaphone" size={25} stroke={2.2} /><Icon name="plus" size={13} stroke={3.4} /><img
        src={cardBack}
        alt=""
      />
    </button>
  </div>
</div>

<style>
  /* every size times --k: the wide screens' panel shrinks as a whole on low windows (MinGame) */
  .controls {
    --gap: calc(7px * var(--k, 1));
    --r: calc(14px * var(--k, 1));
    display: flex;
    flex-direction: column;
    gap: var(--gap);
  }
  .panel {
    padding: calc(12px * var(--k, 1));
    border-radius: calc(22px * var(--k, 1));
    background: var(--m-surface);
  }
  button {
    border: 0;
    padding: 0;
    color: var(--m-text);
    font-family: var(--m-font);
    cursor: pointer;
    transition: translate 60ms;
  }
  button:active:not(:disabled) {
    translate: 0 2px;
  }
  button:focus-visible {
    outline: 2px solid var(--m-accent);
    outline-offset: 2px;
  }
  .display {
    display: flex;
    align-items: center;
    gap: var(--gap);
    height: calc(72px * var(--k, 1));
    padding: var(--gap) var(--gap) var(--gap) calc(14px * var(--k, 1));
    border-radius: var(--r);
    background: var(--m-surface);
    box-shadow: inset 0 0 0 1.5px var(--m-line);
  }
  .panel .display {
    background: var(--m-bg);
    box-shadow: none;
  }
  .read {
    flex: 1;
    min-width: 0;
  }
  .call {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: 500 calc(13px * var(--k, 1)) / 1.3 var(--m-font);
    color: var(--m-muted);
  }
  .call b {
    color: var(--m-text);
  }
  .time {
    display: flex;
    align-items: center;
    height: calc(38px * var(--k, 1));
    font: 800 calc(37px * var(--k, 1)) / 1 var(--m-font);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    color: var(--m-text);
  }
  .time.said {
    font-size: calc(15px * var(--k, 1));
    white-space: normal;
  }
  .time.bad {
    color: var(--m-danger);
  }
  .empty {
    color: color-mix(in srgb, var(--m-muted) 38%, transparent);
  }
  /* the clock is on: a cursor where the first digit goes */
  .empty.on {
    background: linear-gradient(var(--m-accent) 0 0) 0.06em 100% / 0.52em 3px no-repeat;
    animation: blink 1.1s steps(2, jump-none) infinite;
  }
  @keyframes blink {
    to {
      background-size: 0 3px;
    }
  }
  .del,
  .phrase {
    align-self: stretch;
    border-radius: 10px;
    background: none;
  }
  .del {
    flex: none;
    display: grid;
    place-items: center;
    width: calc(46px * var(--k, 1));
  }
  .phrase {
    flex: none;
    width: calc(92px * var(--k, 1));
    background: var(--m-raised);
    font: 600 calc(12.5px * var(--k, 1)) / 1.25 var(--m-font);
  }
  .del:global(.barred),
  .phrase:global(.barred) {
    opacity: 0.45;
  }
  .phrase.on {
    background: var(--m-accent);
    color: var(--m-on-accent);
  }
  .hits {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: var(--gap);
  }
  .hit {
    position: relative;
    height: calc(72px * var(--k, 1));
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: calc(5px * var(--k, 1));
    border-radius: var(--r);
    background: var(--m-raised);
  }
  .sign {
    display: grid;
    place-items: center;
    height: calc(34px * var(--k, 1));
  }
  .name {
    font: 700 calc(12px * var(--k, 1)) / 1.2 var(--m-font);
    white-space: nowrap;
  }
  .hit.err {
    background: var(--m-hard);
    color: #fff;
  }
  kbd {
    position: absolute;
    top: calc(5px * var(--k, 1));
    right: calc(7px * var(--k, 1));
    padding: 0;
    border: 0;
    background: none;
    box-shadow: none;
    font: 600 calc(11px * var(--k, 1)) var(--m-font);
    color: var(--m-muted);
  }
  @media (pointer: coarse) {
    kbd {
      display: none;
    }
  }
  .digits {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: var(--gap);
  }
  .actions {
    display: grid;
    grid-template-columns: 1fr 1fr 1.6fr;
    gap: var(--gap);
  }
  .key {
    height: calc(50px * var(--k, 1));
    display: flex;
    align-items: center;
    justify-content: center;
    gap: calc(7px * var(--k, 1));
    border-radius: var(--r);
    background: var(--m-raised);
    font: 700 calc(23px * var(--k, 1)) var(--m-font);
  }
  .panel .key {
    height: calc(44px * var(--k, 1));
    font-size: calc(20px * var(--k, 1));
  }
  .key img {
    width: calc(30px * var(--k, 1));
    height: calc(30px * var(--k, 1));
  }
  .key.primary {
    background: var(--m-accent);
    color: var(--m-on-accent);
  }
  .controls .wonkey {
    height: calc(107px * var(--k, 1));
    gap: 12px;
    background: var(--m-accent);
    color: var(--m-on-accent);
  }
  .controls.panel .wonkey {
    height: calc(95px * var(--k, 1));
  }
  /* waiting: flat outlines, still readable */
  .idle .hit,
  .idle .key,
  .controls .hit:global(.barred),
  .controls .key:global(.barred) {
    background: none;
    box-shadow: inset 0 0 0 1.5px var(--m-line);
    color: var(--m-muted);
    cursor: default;
  }
  .idle .key img,
  .key:global(.barred) img {
    filter: grayscale(1);
    opacity: 0.55;
  }
</style>
