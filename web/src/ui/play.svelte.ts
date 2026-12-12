import { session } from "$app/session.svelte";
import { fallbackName, isHost, mySeat, playerName, playing, type LobbyModel } from "$model/model";
import { CLOCK_OFF, clockStep, type ClockEvent, type ClockState } from "$input/clock";
import { commandForKey } from "$input/keymap";
import type { HitType } from "$protocol/generated/HitType";
import type { RuleInfo } from "$protocol/generated/RuleInfo";
import { formatCount } from "$protocol/counts";
import { tag } from "$protocol/tagged";
import { arriving } from "$ui/arrivals.svelte";
import { t } from "$i18n/en";

/**
 * The table's presentation state and input, shared by both looks (classic and minimal, D89), so
 * switching looks mid-round keeps the typed time, the verdict, queued rule reveals and so on.
 * Presentation only: it reads the model and the director's cues, sends what the player does, and
 * never decides turns, moves, verdicts or timeouts.
 */
/** how long the NEW ROUND banner stays up */
const BANNER_MS = 1100;
/** how long the ERROR! splash stays up */
const SPLASH_MS = 1100;

class Play {
  /** the count clock: off, or what has been typed */
  clock: ClockState = $state(CLOCK_OFF);
  /** bumps when an input is refused (the display shakes) */
  shake = $state(0);
  /** the "ERROR!" splash after a report */
  splash: { reporter: number; key: number } | null = $state(null);
  /** server time a round started (the NEW ROUND banner, up for BANNER_MS) */
  roundBanner = $state(0);
  /** the round's verdict is showing */
  showVerdict = $state(false);
  /** rules waiting for their reveal, first one showing */
  reveals: RuleInfo[] = $state([]);
  /** server time, updated every frame while a table is mounted */
  now = $state(Date.now());
  /** 0..1 over the last seconds before a timeout */
  urgency = $state(0);
  /** bumps on each tick-tack */
  pulse = $state(0);
  /** the hits on the stop card this round, in order (the classic table draws its own from cues) */
  hits: { readonly key: number; readonly player: number; readonly hit: HitType }[] = $state([]);
  /** the last time someone said (for the minimal look's display) */
  lastCall: { name: string; said: string } | null = $state(null);

  #lastTick = -1;
  /** keys for splashes and hits */
  #keys = 0;
  /** rounds started (a delayed verdict belongs to the round it was for) */
  #rounds = 0;
  #errorSeen = 0;
  #mounted = 0;
  #frame = 0;

  constructor() {
    session.onCue((cue) => {
      const lobby = session.model.lobby;
      const name = (id: number) => (lobby ? playerName(lobby, id) : fallbackName(id));
      switch (cue.kind) {
        case "report": {
          const splash = { reporter: cue.player, key: ++this.#keys };
          this.splash = splash;
          this.showVerdict = false;
          setTimeout(() => {
            if (this.splash === splash) this.splash = null;
          }, SPLASH_MS);
          break;
        }
        case "round-end": {
          const reported =
            typeof cue.end === "object" && ("ErrorReported" in cue.end || "FaultyErrorReport" in cue.end);
          this.clock = CLOCK_OFF;
          // after a report the ERROR! splash goes first; not if a new round has begun meanwhile
          const round = this.#rounds;
          setTimeout(
            () => {
              if (this.#rounds === round) this.showVerdict = true;
            },
            reported ? SPLASH_MS - 100 : 0,
          );
          break;
        }
        case "round-start":
          this.#rounds++;
          this.hits = [];
          this.showVerdict = false;
          this.splash = null;
          this.lastCall = null;
          this.roundBanner = session.serverNow();
          session.sfx("chime");
          break;
        case "match-start":
        case "snapshot":
          this.hits = [];
          this.showVerdict = false;
          this.splash = null;
          this.lastCall = null;
          break;
        case "rule-added":
          this.reveals = [...this.reveals, cue.rule];
          arriving.add(cue.rule.id);
          break;
        case "reveal":
          if (cue.said) this.lastCall = { name: name(cue.player), said: formatCount(cue.said) };
          break;
        case "say":
          this.lastCall = { name: name(cue.player), said: formatCount(cue.said) };
          break;
        case "hit":
          this.hits = [...this.hits, { key: ++this.#keys, player: cue.player, hit: cue.hit }];
          break;
        case "match-end":
          this.hits = [];
          break;
        case "declare-win":
        case "pickup":
        case "to-pool":
        case "player-left":
          break;
      }
    });
  }

  /** the NEW ROUND banner is up (only just after the start, also when a look is switched to) */
  get bannerUp(): boolean {
    return this.roundBanner > 0 && this.now - this.roundBanner < BANNER_MS;
  }

  get lobby(): LobbyModel | null {
    return session.model.lobby;
  }
  /** you play in a round that is on */
  get canAct(): boolean {
    const lobby = this.lobby;
    return lobby?.game.match?.round != null && mySeat(lobby) !== null;
  }
  /** out of cards in a round: the win key */
  get canWin(): boolean {
    const lobby = this.lobby;
    return lobby?.game.match?.round != null && mySeat(lobby)?.hidden === 0;
  }

  /**
   * A table view is on screen: run the frame loop (countdowns, the tick-tack) and the effects.
   * Returns the cleanup; call from a component's $effect.
   */
  attach(): () => void {
    if (this.#mounted++ === 0) {
      const loop = () => {
        this.#tickFrame();
        this.#frame = requestAnimationFrame(loop);
      };
      this.#frame = requestAnimationFrame(loop);
    }
    const stop = $effect.root(() => {
      // a lay the server refused for being too fast shakes the display, as a refused input does
      $effect(() => {
        const last = session.model.lastError;
        if (!last || last.seq === this.#errorSeen) return;
        this.#errorSeen = last.seq;
        if (tag(last.error).type === "LayingTooFast") this.shake++;
      });
      // the verdict hides itself after a while
      $effect(() => {
        if (!this.showVerdict) return;
        const timer = setTimeout(() => (this.showVerdict = false), 8000);
        return () => {
          clearTimeout(timer);
        };
      });
      // out of a round, nothing is typed
      $effect(() => {
        if (!this.canAct) this.clock = CLOCK_OFF;
      });
    });
    return () => {
      stop();
      if (--this.#mounted === 0) cancelAnimationFrame(this.#frame);
    };
  }

  #tickFrame(): void {
    const now = session.serverNow();
    // published ten times a second, not every frame: what reads it (countdowns in whole
    // seconds, the banner's second) would otherwise re-render on every frame
    if (Math.floor(now / 100) !== Math.floor(this.now / 100)) this.now = now;
    const game = this.lobby?.game;
    const round = game?.match?.round;
    const timeout = game?.settings.action_timeout_rate ?? 0;
    const since = session.activityAt;
    let next = 0;
    if (round && since !== null && timeout > 0) {
      const remaining = timeout - (now - since);
      if (remaining > 0 && remaining <= 4000) {
        next = 1 - remaining / 4000;
        const second = Math.ceil(remaining / 1000);
        if (second !== this.#lastTick) {
          this.#lastTick = second;
          session.sfx(second % 2 === 0 ? "tick" : "tack");
          this.pulse++;
        }
      } else this.#lastTick = -1;
    }
    if (Math.abs(next - this.urgency) > 0.01 || (next === 0 && this.urgency !== 0)) this.urgency = next;
  }

  /** seconds until an ISO server time, or null */
  secondsUntil(iso: string | null): number | null {
    return iso === null ? null : Math.max(0, Math.ceil((Date.parse(iso) - this.now) / 1000));
  }

  /**
   * Between rounds: what the table says and which of the host's buttons show (both looks).
   * `text` null: nothing to say (the host sees just the button).
   */
  roundState(lobby: LobbyModel) {
    const game = lobby.game;
    const host = isHost(lobby);
    const paused = game.autoStartPaused;
    const auto = game.settings.auto_start_round !== null;
    const next = this.secondsUntil(game.match?.nextRoundAt ?? null);
    return {
      text: paused
        ? t.game.paused
        : next !== null
          ? t.game.nextRoundIn(next)
          : host
            ? null
            : t.game.waitingForHost,
      /** the host can start the round now */
      start: host && (!auto || paused || next === null),
      /** the host can pause or resume the automatic starts */
      pause: host && auto,
      paused,
    };
  }

  /** Between matches: the box's title, its line, and the host's buttons (both looks). */
  matchState(lobby: LobbyModel) {
    const game = lobby.game;
    const host = isHost(lobby);
    const paused = game.autoStartPaused;
    const end = game.lastMatchEnd;
    const next = this.secondsUntil(game.nextMatchAt);
    // spectators do not play: they do not count towards the three a match needs
    const players = playing(lobby).length;
    const few = players < 3;
    return {
      title:
        end && typeof end === "object"
          ? t.verdict.wins(playerName(lobby, end.PlayerWonMatch))
          : end === "MatchCancelled"
            ? t.verdict.matchCancelled
            : t.game.waitingTitle,
      /** a match was won (the title is the winner) */
      won: end !== null && typeof end === "object",
      text: few
        ? t.game.tooFew(players)
        : paused
          ? t.game.paused
          : next !== null
            ? t.game.nextMatchIn(next)
            : t.game.waitingText,
      /** counting down to the next match */
      counting: !few && !paused && next !== null,
      host,
      canStart: host && !few,
      pause: host && game.settings.auto_start_match !== null,
      paused,
    };
  }

  // ---- input
  apply(event: ClockEvent): void {
    if (!this.canAct && event.type !== "off") return;
    const step = clockStep(this.clock, event);
    if (step.rejected) {
      this.shake++;
      session.sfx("deny");
    } else if (
      event.type === "digit" ||
      event.type === "phrase" ||
      event.type === "toggle-on" ||
      event.type === "backspace"
    ) {
      if (step.state !== this.clock) session.sfx("beep");
    }
    this.clock = step.state;
    if (step.action) session.act(step.action);
  }
  /** lay a card without a word, whatever is typed (typing is for saying) */
  layOnly(): void {
    if (!this.canAct) return;
    this.clock = CLOCK_OFF;
    session.act({ Move: "LayCard" });
  }
  hit(type: HitType): void {
    if (!this.canAct) return;
    // acting instead of saying abandons the half-typed time
    if (this.clock.on) this.apply({ type: "off" });
    session.act({ Hit: type });
  }
  report(): void {
    if (!this.canAct) return;
    if (this.clock.on) this.apply({ type: "off" });
    session.act("ReportError");
  }
  declareWin(): void {
    if (this.canWin) session.act("DeclareWin");
  }
  /** the rule reveal in front was dismissed */
  revealed(): void {
    this.reveals = this.reveals.slice(1);
  }

  /**
   * The game keys (docs/PLAN.md D41), the same in both looks. Returns what it did, so a look can
   * react (the classic look closes its hand menu, plays the error button's slam).
   */
  key(event: KeyboardEvent): "typed" | "hit" | "report" | "win" | null {
    const target = event.target as HTMLElement | null;
    if (
      target?.closest("input, select, textarea") ||
      this.reveals.length > 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return null;
    // the clock takes digits, N and its editing keys at any time; it switches on by itself
    let handled = true;
    if (/^[0-9]$/.test(event.key)) this.apply({ type: "digit", digit: event.key });
    else if (event.key.toLowerCase() === "n") this.apply({ type: "phrase" });
    else if (event.key === "Enter") this.apply({ type: "submit", lay: !event.shiftKey });
    else if (this.clock.on && event.key === "Backspace") this.apply({ type: "backspace" });
    else if (this.clock.on && event.key === "Escape") this.apply({ type: "off" });
    else handled = false;
    if (handled) {
      event.preventDefault();
      return "typed";
    }
    // other keys are game keys (hit, report, win), also mid-typing
    const command = commandForKey(event.key);
    if (!command || !this.canAct) return null;
    event.preventDefault();
    switch (command.type) {
      case "hit":
        this.hit(command.hit);
        return "hit";
      case "report":
        this.report();
        return "report";
      case "declare-win":
        this.declareWin();
        return "win";
    }
  }
}

export const play = new Play();

if (import.meta.env.DEV) {
  // dev-only handle for browser automation and debugging
  (globalThis as unknown as { __play: Play }).__play = play;
}
