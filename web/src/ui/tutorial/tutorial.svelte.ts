import { ON_PHONE, session } from "$app/session.svelte";
import { ABSURD, PART_STARTS, lobbyAt, type Part, type StepId, type Timed } from "$director/tutorial/script";
import { TUTORIAL_OFF, stepOf, tutorialStep, type TutorialEvent } from "$director/tutorial/steps";
import type { ClientMessage } from "$protocol/generated/ClientMessage";
import { t } from "$i18n/en";
import { arriving } from "$ui/arrivals.svelte";
import { hatch } from "$ui/hatch/hatch.svelte";
import { lookChooser } from "$ui/lookChooser.svelte";
import { notices } from "$ui/notices";
import { isBuiltInRule, panel, skinParts } from "$ui/panel.svelte";
import { play } from "$ui/play.svelte";
import { closeRuleReveal } from "$ui/ruleReveal";
import { AGAIN, THEMES, guideFor, type Guide } from "$ui/tutorial/guides";

const MEMORY_KEY = "chaoz.tutorial";
/** a new rule that has not come up by then is not coming */
const MISSING_MS = 1500;
/** a click this soon in a step still belongs to the one before it (the second of a double click) */
const NEW_MS = 300;
const PARTS: readonly Part[] = ["start", "match", "rules"];

interface Memory {
  /** you know the game: finished it, skipped it, or have played before */
  readonly done: boolean;
  /** the page was left in the middle of it, in this part */
  readonly part: Part | null;
}
function readMemory(): Memory {
  try {
    const saved = JSON.parse(localStorage.getItem(MEMORY_KEY) ?? "{}") as Partial<
      Record<keyof Memory, unknown>
    >;
    return { done: saved.done === true, part: PARTS.find((part) => part === saved.part) ?? null };
  } catch {
    return { done: false, part: null };
  }
}

export type Stage =
  | { readonly kind: "none" }
  /** the first visit's questions, and the one after a reload */
  | { readonly kind: "played" }
  | { readonly kind: "invited" }
  | { readonly kind: "resume"; readonly part: Part }
  /** the theme popup is up, and the robot says a word about both */
  | { readonly kind: "theme" }
  /** the steps ($director/tutorial) */
  | { readonly kind: "steps" }
  /** the lobby is made a real one */
  | { readonly kind: "handover" }
  /** skipped: where to find it again */
  | { readonly kind: "skipped" };

const NONE: Stage = { kind: "none" };

/**
 * The tutorial (D116), in both looks: plays the server's part from a script, shows what to do next,
 * and lets nothing else through. The steps are pure ($director/tutorial); this runs them. Told by a
 * robot (ui/tutorial/Tutorial.svelte); its questions before that are Question.svelte.
 */
class Tutorial {
  stage: Stage = $state.raw(NONE);
  #state = $state.raw(TUTORIAL_OFF);
  /** bumps when you did something else than was asked */
  shake = $state(0);
  /** started from the home screen by someone who has been here before */
  again = $state(false);
  /** the robot is on the screen: it takes a moment to leave */
  onStage = $state(false);
  /**
   * you are off to a lobby while the robot is there (Arrival.svelte): it leaves before you do, up
   * into the saucer that comes for you, or back into its ceiling before the doors open
   */
  boarding: "saucer" | "doors" | null = $state(null);
  /** how fast the robot is (tests cannot wait for all it does) */
  pace = 1;
  /** where you pressed something that does not work: maybe the robot (Tutorial.svelte) */
  touched: ((event: MouseEvent) => void) | null = null;
  /** the words can be read: before that, no key goes on (Tutorial.svelte) */
  shown = false;
  /** the step whose new rule you have seen */
  #sawRule: StepId | null = $state.raw(null);
  /** since when a new rule is to be shown and is not there */
  #missing: number | null = null;
  /** when the step began */
  #newAt = -NEW_MS;
  #newest: StepId | null = null;
  /** the arrival covers the screen: its clicks and keys are its own (they skip it) */
  covered = $state(false);
  #memory = readMemory();
  /** what is still to come of the answer that plays */
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // browser automation is not asked (it would block every test); a test opens it with ?first-visit
    const ask = !navigator.webdriver || new URLSearchParams(location.search).has("first-visit");
    const { lookChosen, name } = session.settings;
    if (this.#memory.part) this.stage = { kind: "resume", part: this.#memory.part };
    else if (ask && !this.#memory.done && !lookChosen && name === null) this.stage = { kind: "played" };
    if (this.stage.kind !== "none") session.holdInvite(true);
    this.#guard();
  }

  /** the step that waits for you; null while something plays, or outside the steps */
  get step(): StepId | null {
    return this.stage.kind === "steps" && this.#state.kind === "waiting" ? this.#state.step : null;
  }
  /** a question comes before anything else (but not over a game you already sit in) */
  get asking(): boolean {
    if (session.model.lobby) return false;
    const { kind } = this.stage;
    return kind === "played" || kind === "invited" || kind === "resume";
  }
  /** the robot is there, and says something now or soon */
  get telling(): boolean {
    const { kind } = this.stage;
    return kind === "theme" || kind === "steps" || kind === "skipped";
  }
  /** the step's own button, if reading it is all there is to do */
  get next(): string | null {
    if (this.stage.kind === "skipped") return t.tutorial.ok;
    const step = this.step;
    if (step === null) return null;
    if (this.#revealing) return t.tutorial.next;
    if (stepOf(step).wait.kind !== "next") return null;
    if (step !== "end") return t.tutorial.next;
    return session.invited ? t.tutorial.join : t.tutorial.done;
  }
  /** a new rule is being shown, and only the step's button puts it away */
  get #revealing(): boolean {
    const { step } = this;
    const wait = step === null ? null : stepOf(step).wait;
    return wait?.kind === "see" && wait.what === "revealed" && this.#sawRule !== step;
  }
  /** the step's new rule has been read, and is on its way into the list: there is no more to say */
  get passing(): boolean {
    return this.step !== null && this.#sawRule === this.step;
  }
  get guide(): Guide | null {
    if (this.stage.kind === "skipped") return AGAIN;
    if (this.stage.kind === "theme") return THEMES;
    if (this.step === null) return null;
    return guideFor(this.step, {
      look: session.settings.look,
      tall: innerHeight > innerWidth,
      clock: play.clock,
      green: hatch.picked("criteria") !== null,
      red: hatch.picked("effect") !== null,
      rule: panel.rule,
    });
  }

  // ---------------------------------------------------------------- in and out

  /** the first visit's answers */
  hasPlayed(): void {
    this.#leave();
  }
  isNew(): void {
    if (session.invited) this.stage = { kind: "invited" };
    else this.start();
  }

  start(part: Part = "start"): void {
    if (session.model.lobby) return;
    session.holdInvite(true);
    const first = !this.#memory.done;
    this.#remember({ part });
    if (part === "start") {
      // (a first phone has a step of its own, and whoever picks a theme now is greeted there)
      this.again = ON_PHONE ? !first : session.settings.lookChosen;
      if (this.again || ON_PHONE) this.#begin(this.again ? "host" : "phone");
      else {
        this.stage = { kind: "theme" };
        lookChooser.askInTutorial(() => {
          this.#begin("host");
        });
      }
      return;
    }
    const { step, first: messages } = PART_STARTS[part];
    this.#begin(step, () => {
      session.playScript({ ConnectedToLobby: lobbyAt(part, session.settings.name) });
      return messages;
    });
  }

  #begin(step: StepId, enter: () => readonly Timed[] = () => []): void {
    session.startScript((message) => {
      this.#sent(message);
    });
    // as in a fresh lobby, whatever was open in the last one
    panel.chosen = panel.rule = null;
    panel.collapsed = panel.leaving = false;
    hatch.reset();
    this.#newest = null;
    this.#sawRule = null;
    this.#missing = null;
    this.stage = { kind: "steps" };
    this.#do({ type: "begin", step, first: enter() });
  }

  /** the small way out, at every step */
  skip(): void {
    const { kind } = this.stage;
    if (kind === "resume" || kind === "steps") {
      this.#stop();
      this.#remember({ done: true, part: null });
      this.stage = { kind: "skipped" };
    } else {
      lookChooser.leaveTutorial();
      this.#leave();
    }
  }

  /** the step's button */
  goOn(): void {
    if (this.stage.kind === "skipped") this.#leave();
    else if (this.#revealing) {
      this.#sawRule = this.step;
      closeRuleReveal();
    } else if (this.step === "end") void this.finish();
    else if (this.next !== null) this.#do({ type: "next" });
  }

  /** the lobby becomes a real one, with the bots and the rules you made; or you join your friends */
  async finish(): Promise<void> {
    this.#remember({ done: true, part: null });
    const lobby = session.model.lobby;
    if (session.invited || !lobby) {
      this.#leave();
      return;
    }
    this.stage = { kind: "handover" };
    const me = lobby.players.find((player) => player.id === lobby.you);
    const real = await session.handOver([
      ...(session.settings.name === null ? [] : [{ SetName: session.settings.name }]),
      { SetSkin: { Human: skinParts(me?.skin) } },
      ...lobby.players.flatMap((player) => (player.bot ? [{ AddBot: player.bot }] : [])),
      {
        SetRules: lobby.game.rules
          .filter((rule) => !isBuiltInRule(rule))
          .map((rule) => ({ criteria: rule.criteria.english, rule: rule.rule.english })),
      },
    ]);
    if (!real) notices.say(t.tutorial.noServer);
    this.#leave();
  }

  /** over: the game is all yours */
  #leave(): void {
    this.#stop();
    this.#remember({ done: true, part: null });
    this.stage = NONE;
    session.holdInvite(false);
  }
  #stop(): void {
    clearTimeout(this.#timer);
    this.#state = TUTORIAL_OFF;
    hatch.open = false;
    if (session.scripted) session.endScript();
  }

  #remember(change: Partial<Memory>): void {
    this.#memory = { ...this.#memory, ...change };
    try {
      localStorage.setItem(MEMORY_KEY, JSON.stringify(this.#memory));
    } catch {
      // private mode: asked again next time
    }
  }

  // ---------------------------------------------------------------- the steps

  #do(event: TutorialEvent): void {
    this.#step(event);
    // (one that comes back, for the second bot, is not new: its next click counts at once)
    if (this.step === null || this.step === this.#newest) return;
    this.#newest = this.step;
    this.#newAt = performance.now();
  }
  #step(event: TutorialEvent): void {
    const { state, play: answer, refused } = tutorialStep(this.#state, event);
    this.#state = state;
    if (refused) {
      this.shake++;
      session.sfx("deny");
    }
    if (state.kind === "waiting") {
      const { part } = stepOf(state.step);
      if (part !== this.#memory.part) this.#remember({ part });
    }
    if (state.kind === "playing" && answer.length > 0) this.#play(answer);
  }
  #sent(message: ClientMessage): void {
    const { model, settings } = session;
    const { lobby } = model;
    this.#do({
      type: "sent",
      message,
      rules: lobby?.game.rules ?? [],
      name: settings.name,
      players: lobby?.players.length ?? 0,
    });
  }

  /** the prepared messages, one after the other, as if they came from the server */
  #play([first, ...rest]: readonly Timed[]): void {
    if (!first) {
      this.#do({ type: "played" });
      return;
    }
    const send = () => {
      try {
        session.playScript(first.message(new Date(session.serverNow()).toISOString()));
      } finally {
        // (whatever goes wrong on the screen, the story goes on)
        this.#play(rest);
      }
    };
    if (first.after === 0) send();
    else this.#timer = setTimeout(send, first.after);
  }

  /** steps that wait for something on the screen; called on every frame */
  watch(): void {
    const { step } = this;
    if (step === null) return;
    const { wait } = stepOf(step);
    if (wait.kind !== "see") return;
    const lobby = session.model.lobby;
    // nothing to show after all: on without it, rather than waiting forever
    if (!this.#revealing || play.reveals.length > 0) this.#missing = null;
    else if (performance.now() - (this.#missing ??= performance.now()) > MISSING_MS) this.#sawRule = step;
    const seen = {
      revealed: !this.#revealing && play.reveals.length === 0 && arriving.size === 0,
      reading: panel.rule === ABSURD.id,
      "hatch-open": hatch.open,
      "hatch-shut": !hatch.open,
      "settings-open": lobby !== null && panel.tab(lobby) === "settings",
    }[wait.what];
    if (seen) this.#do({ type: "seen", what: wait.what });
  }

  // ---------------------------------------------------------------- nothing else works

  /** only what the step asks for works now */
  get guards(): boolean {
    const { kind } = this.stage;
    return kind === "steps" || kind === "handover" || kind === "skipped";
  }
  /**
   * Everything that does not work now acts and looks like it (class `barred`: theme/global.css), or it
   * would still go down when it is pressed. Until it is called off, before every picture.
   */
  bar(): () => void {
    const look = () => {
      const open = this.#open();
      for (const element of document.querySelectorAll(PRESSABLE)) {
        const dead = !this.works(element, open) && !open.some((one) => element.contains(one));
        // (only what changes is written: this is every frame)
        if (element.classList.contains("barred") !== dead) element.classList.toggle("barred", dead);
      }
    };
    look();
    let frame = requestAnimationFrame(function again() {
      look();
      frame = requestAnimationFrame(again);
    });
    return () => {
      cancelAnimationFrame(frame);
      for (const element of document.querySelectorAll(".barred")) element.classList.remove("barred");
    };
  }

  #guard(): void {
    const stop = (event: Event) => {
      event.stopImmediatePropagation();
      if (event.cancelable) event.preventDefault();
    };
    const guarding = () => !this.covered && this.guards;
    // before every other listener: this one was there first, on the way in
    for (const type of ["pointerdown", "mousedown", "touchstart", "click", "dblclick"])
      addEventListener(
        type,
        (event) => {
          if (!guarding()) return;
          // (a slow computer: the first of two clicks may have done it since the last frame)
          this.watch();
          const said = event.target instanceof Element && event.target.closest("[data-tutorial-box]");
          const early = !said && this.step !== null && performance.now() - this.#newAt < NEW_MS;
          if (!early && this.works(event.target)) return;
          stop(event);
          if (!early && event.type === "click" && event instanceof MouseEvent) this.touched?.(event);
        },
        { capture: true, passive: false },
      );
    addEventListener(
      "keydown",
      (event) => {
        // the browser's own keys, and moving the focus (only what works can be pressed)
        if (!guarding() || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.key === "Tab" || /^F\d+$/.test(event.key)) return;
        const press = event.key === "Enter" || event.key === " ";
        const focus = event.target instanceof Element ? event.target.closest("button, [role=button]") : null;
        if (press && focus?.closest("[data-tutorial-box]")) return;
        if (this.guide?.keys?.(event)) return;
        if (press && focus && this.works(focus)) return;
        stop(event);
        if (press && !event.repeat && this.shown && this.next !== null) this.goOn();
      },
      true,
    );
  }
  /** what works now, with everything in it */
  #open(): readonly Element[] {
    const { guide } = this;
    if (!guide) return [];
    // what is pointed at, and not what led there: a double click on that would close it again.
    // (It is a sight, not a key, where reading is all there is to do)
    const at = this.next === null ? find(guide.at) : null;
    return [...(at ? [at] : []), ...document.querySelectorAll(marks(guide.also ?? []))];
  }
  /** it can be pressed now */
  works(target: EventTarget | null, open = this.#open()): boolean {
    if (!(target instanceof Element)) return false;
    if (target.closest("[data-tutorial-box]")) return true;
    if (target.closest(marks(this.guide?.not ?? []))) return false;
    return open.some((one) => one.contains(target));
  }
}

/** what goes down, or lights up, under the pointer (a pile that is only read by it is not one) */
const PRESSABLE =
  "button:not([data-reads]), a, input, select, textarea, label, [role=button], [role=slider], [role=switch], [role=option]";

/** a selector for things by their marks (one that matches nothing, for none) */
export const marks = (names: readonly string[]): string =>
  names.map((name) => `[data-tutorial="${name}"]`).join(",") || ":not(*)";

/** the first of these that is on the screen */
export function find(names: readonly string[]): Element | null {
  for (const name of names)
    for (const element of document.querySelectorAll(marks([name])))
      if (
        element.getClientRects().length > 0 &&
        element.checkVisibility({ visibilityProperty: true, opacityProperty: true })
      )
        return element;
  return null;
}

export const tutorial = new Tutorial();

if (import.meta.env.DEV) {
  // dev-only handle for browser automation and debugging
  (globalThis as unknown as { __tutorial: unknown }).__tutorial = {
    finishNow: () => tutorial.finish(),
    /** where it is now */
    get step() {
      return tutorial.step;
    },
    works: (target: Element) => tutorial.works(target),
    pace: (times: number) => (tutorial.pace = times),
  };
}
