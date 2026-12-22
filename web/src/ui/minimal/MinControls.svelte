<script lang="ts">
  import type { HitType } from "$protocol/generated/HitType";
  import { readTypedDigits } from "$protocol/counts";
  import type { ClockState } from "$input/clock";
  import { onBump } from "$ui/bump.svelte";
  import { extraArtUrl } from "$theme/art/scans";
  import { t } from "$i18n/en";
  import Icon from "$ui/minimal/Icon.svelte";

  /**
   * The minimal look's controls (D89): the hits (both hands, hit, upside down), the typed time,
   * two rows of digits and ⌫ / SAY / LAY / SAY & LAY. On a phone also ERR and WON beside the hits;
   * on a wide screen the error button sits apart (bottom left of the table), so `layout` = "panel"
   * leaves it out. Always visible; `disabled` before you are dealt in, so nothing pops up later.
   */
  let {
    layout,
    clock,
    shake,
    disabled,
    status,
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
    /** a short line beside the display (the last call, or why the controls are idle) */
    status: string;
    digit: (d: string) => void;
    backspace: () => void;
    phrase: () => void;
    say: () => void;
    lay: () => void;
    sayLay: () => void;
    hit: (type: HitType) => void;
    report: () => void;
    /** out of cards: the win key wakes up */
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

  const shown = $derived.by(() => {
    if (!clock.on) return { head: "", tail: "--:--", bad: false };
    if (clock.phrase) return { head: M.ruleName, tail: "", bad: false };
    const typed = readTypedDigits(clock.digits);
    if (typed.kind === "empty") return { head: "", tail: "__:__", bad: false };
    return { head: typed.text, tail: "", bad: typed.kind === "invalid" };
  });

  let display: HTMLElement | undefined = $state();
  onBump(
    () => shake,
    () =>
      display?.animate(
        [{ transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "none" }],
        { duration: 160 },
      ),
  );
</script>

<div class="controls {layout}" class:disabled title={disabled ? t.game.idleControl : undefined}>
  <div class="hits">
    {#each HITS as { type, key } (type)}
      <button class="hit" {disabled} aria-label={M.hitNames[type]} onclick={() => hit(type)}>
        {#if type === "Double"}
          <span class="two">
            <Icon name="hand" size={22} stroke={1.9} mirror /><Icon name="hand" size={22} stroke={1.9} />
          </span>
        {:else}
          <Icon name="hand" size={26} stroke={1.8} mirror={type === "UpsideDown"} />
        {/if}
        <span class="name">{M.hits[type]}</span>
        {#if layout === "panel" && keyHints}<kbd>{key}</kbd>{/if}
      </button>
    {/each}
    {#if layout === "phone"}
      <button class="hit err" {disabled} aria-label={t.game.error} onclick={report}>
        <Icon name="alert" size={22} stroke={2.2} /><span class="name">{M.err}</span>
      </button>
      <button
        class="hit win"
        class:ready={won !== undefined}
        disabled={disabled || !won}
        aria-label={M.iWon}
        onclick={() => won?.()}
      >
        <Icon name="trophy" size={22} /><span class="name">{M.won}</span>
      </button>
    {/if}
  </div>

  <div class="display" bind:this={display}>
    <span class="line">{status}</span>
    <output class="time" class:bad={shown.bad} class:said={clock.on && clock.phrase} aria-live="polite">
      {shown.head}<span class="dim">{shown.tail}</span>
    </output>
    <button
      class="phrase"
      class:on={clock.on && clock.phrase}
      {disabled}
      title={M.ruleNameHint}
      onclick={phrase}
    >
      {M.ruleName}
    </button>
  </div>

  {#if layout === "panel" && won}
    <!-- out of cards: one long key in place of the digits, as in the classic look -->
    <button class="key wonkey" onclick={won}><Icon name="trophy" size={22} />{t.game.iWon}</button>
  {:else}
    <div class="digits">
      {#each ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"] as d (d)}
        <button class="key" {disabled} onclick={() => digit(d)}>{d}</button>
      {/each}
    </div>
    <div class="actions">
      <button class="key" {disabled} aria-label={M.backspace} onclick={backspace}>
        <Icon name="backspace" />
      </button>
      <button class="key outline" {disabled} aria-label={M.say} title={M.say} onclick={say}>
        <Icon name="megaphone" size={24} />
      </button>
      <button class="key outline" {disabled} aria-label={M.lay} title={M.lay} onclick={lay}>
        <img src={cardBack} alt="" />
      </button>
      <button class="key primary" {disabled} aria-label={M.sayLay} title={M.sayLay} onclick={sayLay}>
        <Icon name="megaphone" size={22} stroke={2.2} /><Icon name="plus" size={13} stroke={3.4} /><img
          src={cardBack}
          alt=""
        />
      </button>
    </div>
  {/if}
</div>

<style>
  .controls {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .controls.disabled {
    opacity: 0.45;
  }
  button {
    font-family: var(--m-font);
    color: var(--m-text);
    border: 0;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  button:disabled {
    cursor: not-allowed;
  }
  button:active:not(:disabled) {
    transform: scale(0.96);
  }
  .hits {
    display: flex;
    gap: 8px;
  }
  .hit {
    position: relative;
    flex: 1;
    min-width: 0;
    height: 72px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    border-radius: 18px;
    background: var(--m-surface);
    box-shadow: inset 0 0 0 1.5px var(--m-line);
  }
  .two {
    display: flex;
  }
  .name {
    font: 700 10px var(--m-font);
    letter-spacing: 0.02em;
    white-space: nowrap;
  }
  @media (pointer: coarse) {
    kbd {
      display: none;
    }
  }
  kbd {
    padding: 0;
    border: 0;
    background: none;
    box-shadow: none;
    position: absolute;
    top: 5px;
    right: 7px;
    font: 700 9px var(--m-font);
    color: var(--m-muted);
  }
  .hit.err,
  .hit.win {
    flex: none;
    width: 50px;
  }
  .hit.err {
    color: var(--m-danger);
    box-shadow: inset 0 0 0 2px var(--m-danger);
  }
  .hit.win {
    color: var(--m-muted);
  }
  .hit.win:disabled {
    opacity: 0.45;
  }
  .hit.win.ready {
    color: var(--m-on-accent);
    background: var(--m-gold);
    box-shadow: none;
  }
  .display {
    height: 56px;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: 8px;
    padding: 0 8px 0 14px;
    border-radius: 16px;
    background: var(--m-surface);
    box-shadow: inset 0 0 0 1.5px var(--m-line);
  }
  .line {
    min-width: 0;
    font: 600 12px/1.2 var(--m-font);
    color: var(--m-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
  }
  .time {
    font: 700 30px var(--m-font);
    letter-spacing: 0.04em;
    white-space: nowrap;
  }
  .time.bad {
    color: var(--m-danger);
  }
  .dim {
    color: var(--m-muted);
  }
  /* the phrase chosen, in place of a time */
  .time.said {
    font-size: 14px;
    letter-spacing: 0;
    white-space: normal;
    text-align: center;
  }
  /* "the name of this rule": a small key, its words small (they only name it) */
  .phrase {
    justify-self: end;
    width: 72px;
    height: 36px;
    padding: 0 8px;
    border-radius: 12px;
    background: var(--m-raised);
    font: 600 8.5px/1.15 var(--m-font);
    color: var(--m-muted);
    text-align: center;
  }
  .phrase.on {
    background: var(--m-accent);
    color: var(--m-on-accent);
  }
  .digits {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 8px;
  }
  .actions {
    display: grid;
    grid-template-columns: 1fr 1.1fr 1.1fr 1.8fr;
    gap: 8px;
  }
  .key {
    height: 52px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    border-radius: 14px;
    background: var(--m-raised);
    font: 600 22px var(--m-font);
  }
  .key img {
    width: 30px;
    height: 30px;
    filter: drop-shadow(0 1px 2px rgb(0 0 0 / 35%));
  }
  .key.outline {
    background: transparent;
    box-shadow: inset 0 0 0 1.5px var(--m-accent);
    color: var(--m-accent);
  }
  .key.primary {
    background: var(--m-accent);
    color: var(--m-on-accent);
  }
  .wonkey {
    height: 112px;
    background: var(--m-gold);
    color: var(--m-on-accent);
    font: 800 18px var(--m-font);
    letter-spacing: 0.06em;
  }

  /* the wide screens' keypad: a compact panel under the table, scaled by --k (set by the game) */
  .panel {
    gap: calc(8px * var(--k, 1));
    padding: calc(14px * var(--k, 1));
    border-radius: calc(22px * var(--k, 1));
    background: var(--m-surface);
  }
  .panel .hits,
  .panel .digits,
  .panel .actions {
    gap: calc(6px * var(--k, 1));
  }
  .panel .hit {
    height: calc(56px * var(--k, 1));
    border-radius: calc(14px * var(--k, 1));
    background: var(--m-bg);
    gap: calc(3px * var(--k, 1));
  }
  .panel .name {
    font-size: calc(9px * var(--k, 1));
  }
  .panel .display {
    height: calc(46px * var(--k, 1));
    border-radius: calc(13px * var(--k, 1));
    background: var(--m-bg);
    box-shadow: none;
  }
  .panel .time {
    font-size: calc(26px * var(--k, 1));
  }
  .panel .line {
    font-size: calc(11px * var(--k, 1));
  }
  .panel .phrase {
    width: calc(64px * var(--k, 1));
    height: calc(30px * var(--k, 1));
    font-size: calc(7.5px * var(--k, 1));
  }
  .panel .time.said {
    font-size: calc(12px * var(--k, 1));
  }
  .panel .key {
    height: calc(40px * var(--k, 1));
    border-radius: calc(12px * var(--k, 1));
    font-size: calc(17px * var(--k, 1));
  }
  .panel .key img {
    width: calc(26px * var(--k, 1));
    height: calc(26px * var(--k, 1));
  }
  .panel .key :global(svg),
  .panel .hit :global(svg) {
    width: calc(20px * var(--k, 1));
    height: calc(20px * var(--k, 1));
  }
  .panel .wonkey {
    height: calc(86px * var(--k, 1));
    font-size: calc(16px * var(--k, 1));
  }
</style>
