import { session } from "$app/session.svelte";
import { activityAt, fallbackName, isHost, mySeat, playerName, playing, type LobbyModel } from "$model/model";
import { WINNER_FIRST_MS, WINNER_SAYS_MS } from "$director/presentation";
import { CLOCK_OFF, clockStep, type ClockEvent, type ClockState } from "$input/clock";
import { clockEventForKey, commandForKey } from "$input/keymap";
import { MIN_SEATS } from "$model/seats";
import type { HitType } from "$protocol/generated/HitType";
import type { RuleInfo } from "$protocol/generated/RuleInfo";
import { formatCount } from "$protocol/counts";
import { tag } from "$protocol/tagged";
import { arriving } from "$ui/arrivals.svelte";
import { hatch } from "$ui/hatch/hatch.svelte";
import { lookChooser } from "$ui/lookChooser.svelte";
import { t } from "$i18n/en";

/** how long the NEW ROUND banner stays up */
export const BANNER_MS = 1900;
/** how long the ERROR! splash stays up */
export const SPLASH_MS = 1100;

/** how long the winner is up (minimal look), once nothing covers them */
export const WINNER_MS = 15_000;

/** where keys belong to what has the focus, not to the game */
const TYPING =
  "input:not([type=range], [type=checkbox], [type=radio]), textarea, [role=dialog], [role=alertdialog]";

/**
 * The table's presentation state and input, shared by both looks (classic and minimal, D89), so
 * switching looks mid-round keeps the typed time, the verdict, queued rule reveals and so on.
 * Presentation only: it reads the model and the director's cues, sends what the player does, and
 * never decides turns, moves, verdicts or timeouts.
 */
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
  /** somebody just won the match (minimal look: the gold table and the final count) */
  showWinner = $state(false);
  /** the winner has only just been shown: nothing else comes over them yet */
  winnerFirst = $state(false);
  /** the winner is just saying so: the classic table is still as it was */
  winnerSays = $state(false);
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
  /** times the table was cleared (a delayed verdict belongs to the round it was for) */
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
          // (a report right at the start of a round: no NEW ROUND over it)
          this.roundBanner = 0;
          setTimeout(() => {
            // by its key: the state holds a proxy, never the object itself
            if (this.splash?.key === splash.key) this.splash = null;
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
          this.#clearTable();
          this.roundBanner = session.serverNow();
          session.sfx("chime");
          break;
        case "snapshot":
          // whatever was going on, here or in another lobby, is over
          this.reveals = [];
          arriving.clear();
          this.roundBanner = 0;
          this.#clearTable();
          break;
        case "match-start":
          this.#clearTable();
          break;
        case "rule-added":
          // the host picking cards (behind the hatch, or in the minimal look's rule maker) knows their rule: no show, it is just there
          if (hatch.open) break;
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
          this.#addHit(cue.player, cue.hit);
          break;
        case "match-end":
          this.hits = [];
          this.#showWinner(typeof cue.end === "object");
          break;
        case "declare-win":
        case "pickup":
        case "to-pool":
        case "player-left":
          break;
      }
    });
  }

  /** nothing of the last round is left on the table (a verdict still to come belongs to it) */
  #clearTable(): void {
    this.#rounds++;
    this.hits = [];
    this.showVerdict = false;
    this.#showWinner(false);
    this.splash = null;
    this.lastCall = null;
  }
  #showWinner(on: boolean): void {
    this.showWinner = this.winnerFirst = this.winnerSays = on;
    if (!on) return;
    // (their own timers: what comes next must not hang on the server's clock, or on a frame)
    const round = this.#rounds;
    const later = (ms: number, then: () => void) =>
      setTimeout(() => {
        if (this.#rounds === round) then();
      }, ms);
    later(WINNER_SAYS_MS, () => (this.winnerSays = false));
    later(WINNER_FIRST_MS, () => (this.winnerFirst = false));
  }

  /** a player who hits again (another way) moves their hand, in its place in the stack */
  #addHit(player: number, hit: HitType): void {
    const next = { key: ++this.#keys, player, hit };
    const at = this.hits.findIndex((h) => h.player === player);
    this.hits = at < 0 ? [...this.hits, next] : this.hits.with(at, next);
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
        // (asked for first: one frame that fails must not be the last)
        this.#frame = requestAnimationFrame(loop);
        this.#tickFrame();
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
      // so does the winner, once no new rule covers them
      $effect(() => {
        if (!this.showWinner || this.reveals.length > 0) return;
        const timer = setTimeout(() => (this.showWinner = false), WINNER_MS);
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
    // (the first move of a round takes as long as it likes)
    const since = round && round.actions.length > 0 ? activityAt(round) : null;
    let next = 0;
    if (since !== null && timeout > 0) {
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
    // the tutorial says itself how it goes on
    if (session.scripted)
      return { text: null, next: null, host: false, start: false, pause: false, paused: false };
    return {
      text: paused
        ? t.game.paused
        : next !== null
          ? t.game.nextRoundIn(next)
          : host
            ? null
            : t.game.waitingForHost,
      /** seconds until it starts by itself */
      next,
      /** the host has a key to start it, which works unless it is about to start by itself */
      host,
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
    // spectators do not play: they do not count towards the players a match needs
    const players = playing(lobby).length;
    const few = players < MIN_SEATS;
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
        ? t.game.tooFew(players, MIN_SEATS)
        : paused
          ? t.game.paused
          : next !== null
            ? t.game.nextMatchIn(next)
            : t.game.waitingText,
      winner: end !== null && typeof end === "object" ? playerName(lobby, end.PlayerWonMatch) : null,
      cancelled: end === "MatchCancelled",
      /** too few players: how many there are */
      few: few ? players : null,
      /** seconds until it starts by itself */
      next,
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
      !this.canAct ||
      // typing into a field, or a dialog has the keyboard (a slider or list just used does not)
      target?.closest(TYPING) ||
      lookChooser.open ||
      hatch.open ||
      this.reveals.length > 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return null;
    const typed = clockEventForKey(event, this.clock.on);
    const command = commandForKey(event.key);
    if (!typed && !command) return null;
    event.preventDefault();
    // a key held down acts once (but keeps deleting)
    if (event.repeat && typed?.type !== "backspace") return null;
    if (typed) {
      this.apply(typed);
      return "typed";
    }
    // the game keys (hit, report, win) work mid-typing too
    if (!command) return null;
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
