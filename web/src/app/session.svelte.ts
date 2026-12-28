import { SvelteMap } from "svelte/reactivity";
import type { BotLevel } from "$protocol/generated/BotLevel";
import type { BotSkill } from "$protocol/generated/BotSkill";
import type { ClientMessage } from "$protocol/generated/ClientMessage";
import type { InputPlayerAction } from "$protocol/generated/InputPlayerAction";
import type { Card } from "$protocol/generated/Card";
import type { ServerMessage } from "$protocol/generated/ServerMessage";
import { formatCount } from "$protocol/counts";
import { tag } from "$protocol/tagged";
import { Connection, type ConnectionStatus } from "$net/connection";
import { activityAt, fallbackName, initialModel, playerName, type Model } from "$model/model";
import { interruption, type Interruption } from "$model/interruption";
import { reduce } from "$model/reduce";
import { cuesFor, type Cue } from "$director/cues";
import { mistakesOf, type ReportedError } from "$director/presentation";
import { AudioEngine, type Sfx } from "$audio/audio";
import { checkLobbyCode } from "$lib/lobbyCode";
import { cleanEndpoint } from "$lib/endpoint";
import { cleanName } from "$lib/playerName";
import { t } from "$i18n/en";

/** the moving backgrounds, the heavier first */
export const BACKDROPS = ["space", "painted"] as const;
export type Backdrop = (typeof BACKDROPS)[number];

/** the two looks (D89): the skeuomorphic one, and the flat one that phones start in */
export const LOOKS = ["classic", "minimal"] as const;
export type Look = (typeof LOOKS)[number];

/** the minimal look's colours: the system's choice, or always dark (the default) or light */
export const THEMES = ["system", "dark", "light"] as const;
export type Theme = (typeof THEMES)[number];

/** a phone: touched, with a small screen, whichever way it is held (a stylus does not change that) */
export const ON_PHONE =
  Math.min(screen.width, screen.height) < 600 && matchMedia("(any-pointer: coarse)").matches;

/** phones start in the minimal look, without being asked (ui/lookChooser): it is made for them */
const defaultLook = (): Look => (ON_PHONE ? "minimal" : "classic");

export interface ClientSettings {
  endpoint: string;
  /** scales music and sound effects together (0..1) */
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  /** the name to restore when joining a lobby */
  name: string | null;
  /** performance: the background, the full 3D space or the lighter painting (without animations: a picture) */
  backdrop: Backdrop;
  /** performance: play UI and table animations (false = jump straight to the end, on a still background) */
  animations: boolean;
  /** which UI: switched in place, the game carries on (session and connection live outside it) */
  look: Look;
  /** the minimal look's colours (the classic look is always dark) */
  theme: Theme;
  /** the player has picked a look (the first start asks) */
  lookChosen: boolean;
  /** advanced: a bot's accuracy and speed are set apart (off: one level sets both) */
  botsApart: boolean;
  /** easier to read (the classic look only, ui/reading): bigger words on cards, panels and the table */
  bigText: boolean;
  /** the sidebar drawn larger; the table gives it the room */
  largePanels: boolean;
  /** ordinary letters instead of pixel ones */
  plainLetters: boolean;
  strongContrast: boolean;
}

export interface LogEntry {
  readonly id: number;
  /** seconds since the round started; null for separators */
  readonly at: number | null;
  readonly text: string;
  readonly kind: "say" | "hit" | "error" | "round";
  /** for a reported mistake: the server's explanation, shown as a traceback */
  readonly trace?: ReportedError;
  /** the end of a round you can report an anomaly in (RoundModel.key) */
  readonly round?: string;
}

const SETTINGS_KEY = "chaoz.settings";
/** the log keeps this many entries */
const LOG_LIMIT = 400;

/**
 * Where the game server is, from the build's VITE_SERVER_URL: a URL (http(s) or ws(s)), or "/"
 * for the server this page came from (when the server serves the client itself). Unset: the
 * page's own host on port 1212 (the development setup).
 */
function defaultEndpoint(): string {
  const configured = (import.meta.env["VITE_SERVER_URL"] as string | undefined)?.trim();
  if (configured === "/") return location.origin;
  return configured || `${location.protocol}//${location.hostname}:1212`;
}

function loadSettings(): ClientSettings {
  const defaults: ClientSettings = {
    endpoint: defaultEndpoint(),
    masterVolume: 1,
    // (there is no music yet)
    musicVolume: 0,
    sfxVolume: 0.5,
    name: null,
    backdrop: "space",
    animations: !matchMedia("(prefers-reduced-motion: reduce)").matches,
    look: defaultLook(),
    theme: "dark",
    lookChosen: false,
    botsApart: false,
    bigText: false,
    largePanels: false,
    plainLetters: false,
    strongContrast: false,
  };
  try {
    const stored = localStorage.getItem(SETTINGS_KEY);
    if (!stored) return defaults;
    const saved = JSON.parse(stored) as Omit<Partial<ClientSettings>, "backdrop"> & {
      backdrop?: Backdrop | "still";
    };
    // the still picture was a choice of its own once: now it is what animations off shows, and the
    // painting is the lightest choice
    if (saved.backdrop === "still") saved.backdrop = "painted";
    if (saved.backdrop !== undefined && !BACKDROPS.includes(saved.backdrop)) delete saved.backdrop;
    if (saved.look !== undefined && !LOOKS.includes(saved.look)) delete saved.look;
    if (saved.theme !== undefined && !THEMES.includes(saved.theme)) delete saved.theme;
    // whatever else was stored must have the default's type (hand-edited or older storage);
    // keys no longer in the settings are dropped
    const valid: Partial<Record<keyof ClientSettings, unknown>> = {};
    for (const key of Object.keys(defaults) as (keyof ClientSettings)[]) {
      const value: unknown = saved[key];
      const fallback: unknown = defaults[key];
      if (value === undefined) continue;
      const sameType =
        typeof value === typeof fallback || (key === "name" && (value === null || typeof value === "string"));
      if (sameType && (typeof value !== "number" || Number.isFinite(value))) valid[key] = value;
    }
    return { ...defaults, ...(valid as Partial<ClientSettings>) };
  } catch {
    return defaults;
  }
}

/** how long the server may take to set up the lobby the tutorial ends in */
const HANDOVER_MS = 6000;

/** sounds of the interface itself, not of the game (silent in the minimal look) */
const INTERFACE_SOUNDS: ReadonlySet<Sfx> = new Set(["click", "beep", "deny"]);

const CUE_SOUNDS: Partial<Record<Cue["kind"], Sfx>> = {
  reveal: "flip",
  hit: "hit",
  report: "buzzer",
  "rule-added": "sting",
  "declare-win": "slap",
};

/** The composition root: connection → reducer → model, plus cues for the table and sounds. */
export class Session {
  model: Model = $state.raw(initialModel);
  status: ConnectionStatus = $state.raw({ kind: "idle" });
  settings: ClientSettings = $state(loadSettings());
  /** the match log, newest last (replaced as a whole: entries never change) */
  log: readonly LogEntry[] = $state.raw([]);
  /** rounds you reported an anomaly in (RoundModel.key) */
  reported: readonly string[] = $state.raw([]);
  /** the server stopped while you were in a lobby */
  interrupted: Interruption | null = $state.raw(null);
  /** set when you host or join: the lobby you enter next is greeted with the arrival cutscene */
  arriving = $state(false);

  readonly audio = new AudioEngine();
  #connection: Connection | null = null;
  // plain Set on purpose: listeners are wiring, not UI state
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  #cueListeners = new Set<(cue: Cue) => void>();
  #logId = 0;
  /** the lobby an invite link asked for, until it is joined */
  #pendingInvite: string | null = $state.raw(null);
  #holdInvite = false;
  /** an invite to another lobby than the one you are in: the server is asked whether it is there */
  #askedAfter: string | null = null;
  /** it is: do you want to leave this one for it? */
  invitedElsewhere: string | null = $state.raw(null);
  /** the tutorial (ui/tutorial) stands in for the server: it is told what is sent */
  #script: ((message: ClientMessage) => void) | null = $state.raw(null);
  /** what the server says while the tutorial's lobby is made a real one */
  #handover: ((message: ServerMessage) => void) | null = null;

  constructor() {
    this.#applyVolumes();
    this.#applyMotion();
    this.#applyLook();
    const invite = checkLobbyCode(location.hash.replace(/^#/, ""));
    if (invite.ok) this.#pendingInvite = invite.code;
    // an invite link pasted into a tab that is already open only changes the hash
    addEventListener("hashchange", () => {
      const next = checkLobbyCode(location.hash.replace(/^#/, ""));
      if (!next.ok) return;
      if (this.scripted || this.#holdInvite) this.#pendingInvite = next.code;
      else if (this.model.lobby) this.#askAfter(next.code);
      else if (this.status.kind === "open") this.join(next.code);
    });
    // the network is back, or the page is looked at again (perhaps after a sleep): is the line alive?
    addEventListener("online", () => this.#connection?.wake());
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) this.#connection?.wake();
    });
  }

  connect(): void {
    this.#connection?.stop();
    const connection = new Connection(this.settings.endpoint, {
      message: (message) => {
        // (the script goes on whatever the server says)
        if (this.#script) this.#handover?.(message);
        else this.#receive(message);
      },
      status: (status) => {
        this.status = status;
        if (status.kind === "open") this.#afterOpen();
        else this.#botEdits.clear();
      },
    });
    this.#connection = connection;
    connection.start();
  }

  /** hosting and joining work: connected, or the tutorial plays the server */
  get ready(): boolean {
    return this.scripted || this.status.kind === "open";
  }
  /** you came by an invite link and are not in that lobby yet */
  get invited(): boolean {
    return this.#pendingInvite !== null;
  }
  /** an invite waits (for the first visit's questions and the tutorial) until it is let go */
  holdInvite(on: boolean): void {
    this.#holdInvite = on;
    if (!on && this.status.kind === "open") this.#followInvite();
  }

  // ---- the tutorial: prepared messages take the path of real ones, and nothing is sent

  get scripted(): boolean {
    return this.#script !== null;
  }
  startScript(sent: (message: ClientMessage) => void): void {
    this.#script = sent;
  }
  playScript(message: ServerMessage): void {
    if (this.#script) this.#receive(message);
  }
  /** back on the start screen: the server knows of none of it */
  endScript(): void {
    this.#script = null;
    this.#handover = null;
    this.arriving = false;
    this.audio.stopMusic();
    this.log = [];
    this.model = { ...initialModel, lastError: this.model.lastError };
  }
  /**
   * The script's lobby becomes a real one: hosts it, sends what sets it up, and only then shows
   * it, all at once. False if the server cannot be reached (the script goes on).
   */
  handOver(setup: readonly ClientMessage[]): Promise<boolean> {
    const connection = this.#connection;
    if (!connection || this.status.kind !== "open") return Promise.resolve(false);
    return new Promise((resolve) => {
      let hosted = false;
      const finish = (real: boolean) => {
        clearTimeout(timer);
        this.#handover = null;
        if (!real && hosted) connection.send("LeaveLobby");
        resolve(real);
      };
      const timer = setTimeout(() => {
        finish(false);
      }, HANDOVER_MS);
      this.#handover = (message) => {
        const { type } = tag(message);
        if (type === "Error" && !hosted) finish(false);
        if (type !== "ConnectedToLobby") return;
        if (!hosted) {
          hosted = true;
          for (const each of setup) connection.send(each);
          // answered after all of that, with the whole lobby
          connection.send("FetchLobbyInfo");
          return;
        }
        this.#script = null;
        this.#receive(message);
        finish(true);
      };
      connection.send("HostLobby");
    });
  }

  serverNow(): number {
    return this.#connection?.serverNow() ?? Date.now();
  }

  saveSettings(patch: Partial<ClientSettings>): void {
    Object.assign(this.settings, patch);
    this.#applyVolumes();
    this.#applyMotion();
    this.#applyLook();
    try {
      // the server address only when the player chose one: the build's default may change with
      // a redeployment, and a stored copy of it would keep pointing at the old place
      const { endpoint, ...rest } = this.settings;
      const stored = endpoint === defaultEndpoint() ? rest : this.settings;
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(stored));
    } catch {
      // not persisted in private mode
    }
    if (patch.endpoint !== undefined && !this.model.lobby) this.connect();
  }

  /** plays on another server (blank: this page's own); false if that is not an address */
  setServer(address: string): boolean {
    const endpoint = address.trim() === "" ? defaultEndpoint() : cleanEndpoint(address, location.protocol);
    if (endpoint === null) {
      this.sfx("deny");
      return false;
    }
    this.saveSettings({ endpoint });
    return true;
  }

  /** the master knob scales both volumes */
  #applyVolumes(): void {
    const { masterVolume, musicVolume, sfxVolume } = this.settings;
    this.audio.setVolumes(musicVolume * masterVolume, sfxVolume * masterVolume);
  }

  /** "animations off" is a page-wide CSS switch (global.css) */
  #applyMotion(): void {
    document.documentElement.classList.toggle("still", !this.settings.animations);
  }

  /** page-wide styles hang off these classes: the minimal look's (theme/minimal.css), and what makes
      the classic one easier to read (theme/global.css and each component) */
  #applyLook(): void {
    const { look, bigText, plainLetters, strongContrast } = this.settings;
    const { classList } = document.documentElement;
    classList.toggle("min", look === "minimal");
    classList.toggle("big-text", look === "classic" && bigText);
    classList.toggle("plain-letters", look === "classic" && plainLetters);
    classList.toggle("strong-contrast", look === "classic" && strongContrast);
    document.documentElement.dataset["theme"] = this.settings.theme;
  }

  onCue(listener: (cue: Cue) => void): () => void {
    this.#cueListeners.add(listener);
    return () => this.#cueListeners.delete(listener);
  }

  send(message: ClientMessage): void {
    this.audio.unlock();
    if (this.#script) this.#script(message);
    else this.#connection?.send(message);
  }

  act(action: InputPlayerAction): void {
    this.send({ PerformAction: action });
  }

  host(): void {
    this.arriving = true;
    this.send("HostLobby");
  }

  join(code: string): void {
    this.arriving = true;
    this.send({ JoinLobby: code });
  }

  /** a bot of one level in everything, or with its accuracy and speed set apart */
  addBot(skill: BotLevel | BotSkill): void {
    this.send({ AddBot: typeof skill === "object" ? skill : { accuracy: skill, speed: skill } });
  }

  // Only the sliders preview an edit. The lobby model still follows the server.
  // Each SetBotSkill gets one ordered reply, even for rapid edits back to the same level.
  #botEdits = new SvelteMap<number, { skill: BotSkill; outstanding: number }>();

  botSkill(player: number, confirmed: BotSkill): BotSkill {
    return this.#botEdits.get(player)?.skill ?? confirmed;
  }

  setBotSkill(player: number, skill: BotSkill): void {
    if (!this.scripted && this.status.kind === "open") {
      const outstanding = (this.#botEdits.get(player)?.outstanding ?? 0) + 1;
      this.#botEdits.set(player, { skill, outstanding });
    }
    this.send({ SetBotSkill: [player, skill] });
  }

  /** asks for a new name; false (and nothing sent) if the server would refuse it anyway */
  rename(name: string): boolean {
    const clean = cleanName(name);
    if (clean === null) return false;
    this.saveSettings({ name: clean });
    this.send({ SetName: clean });
    return true;
  }

  /**
   * A sound. The minimal look has no interface sounds (clicks, key beeps, refusals): they belong to
   * the classic look's machines; the game's own sounds (cards, hits, the buzzer…) play in both.
   */
  sfx(name: Sfx): void {
    if (this.settings.look === "minimal" && INTERFACE_SOUNDS.has(name)) return;
    this.audio.play(name);
  }

  #afterOpen(): void {
    // reconnected: the server sends a session it still knows its lobby; one it has forgotten (it
    // restarted, or we were away too long) hears nothing, so ask, and be told we are not in one
    if (this.model.lobby && !this.#script) this.send("FetchLobbyInfo");
    this.#followInvite();
  }

  /** a session that is still seated gets its snapshot right away; otherwise follow an invite link */
  #followInvite(): void {
    const invite = this.#pendingInvite;
    if (!invite || this.#holdInvite) return;
    setTimeout(() => {
      if (!this.model.lobby && this.#pendingInvite === invite && !this.#holdInvite && !this.scripted) {
        this.#pendingInvite = null;
        this.join(invite);
      }
    }, 400);
  }

  /**
   * An invite to another lobby while you are in one: asks the server to join it, which it refuses, but
   * how tells whether that lobby is there. Only then is leaving this one worth a question.
   */
  #askAfter(code: string): void {
    this.invitedElsewhere = null;
    if (code === this.model.lobby?.code) return;
    this.#askedAfter = code;
    this.send({ JoinLobby: code });
  }
  /** its answer; true if that is all there is to it */
  #answeredAfter(message: ServerMessage): boolean {
    const msg = tag(message);
    if (this.#askedAfter === null || msg.type !== "Error") return false;
    const there = msg.value === "AlreadyInLobby";
    if (!there && msg.value !== "LobbyDoesNotExist") return false;
    if (there) this.invitedElsewhere = this.#askedAfter;
    else this.#ownAddress();
    this.#askedAfter = null;
    return there;
  }
  /** the page's address is the invite to the lobby you are in */
  #ownAddress(): void {
    const code = this.model.lobby?.code;
    if (code && location.hash !== `#${code}`) history.replaceState(null, "", `#${code}`);
  }
  /** leaves this lobby for the one you were invited to */
  acceptInvite(): void {
    if (this.invitedElsewhere === null) return;
    this.send("LeaveLobby");
  }
  declineInvite(): void {
    this.invitedElsewhere = null;
    this.#ownAddress();
  }

  #receive(message: ServerMessage): void {
    if (this.#answeredAfter(message)) return;
    const prev = this.model;
    const next = reduce(prev, message);
    this.model = next;
    this.interrupted = interruption(this.interrupted, message, prev.lobby);
    this.#bookkeeping(prev, message, next);
    for (const cue of cuesFor(prev, message, next)) {
      const sound = CUE_SOUNDS[cue.kind];
      if (sound) this.audio.play(sound);
      for (const listener of this.#cueListeners) listener(cue);
    }
  }

  #bookkeeping(prev: Model, message: ServerMessage, next: Model): void {
    const msg = tag(message);
    if (prev.lobby && !next.lobby) {
      history.replaceState(null, "", location.pathname);
      this.audio.stopMusic();
      this.log = [];
      this.#askedAfter = null;
      // out of this lobby, however it came: on to the one you were asked about
      if (this.invitedElsewhere !== null) {
        this.#pendingInvite = this.invitedElsewhere;
        this.invitedElsewhere = null;
        this.#followInvite();
      }
    }
    const lobby = next.lobby ?? prev.lobby;
    const round = next.lobby?.game.match?.round;
    const name = (id: number) => (lobby ? playerName(lobby, id) : fallbackName(id));
    switch (msg.type) {
      case "ConnectedToLobby": {
        this.#botEdits.clear();
        // the table is there from the start: music plays as soon as you sit down
        this.audio.startMusic();
        // the tutorial's lobby has no code, and an invite link stays for after it
        if (this.scripted) break;
        // came by an invite, but still seated in another lobby (a new tab, a reload)
        if (this.#pendingInvite !== null && !this.#holdInvite) this.#askAfter(this.#pendingInvite);
        this.#pendingInvite = null;
        this.#ownAddress();
        // restore a remembered name in place of the default one
        const me = msg.value.players.find((p) => p.id === msg.value.you);
        const wanted = this.settings.name;
        if (me && wanted && me.name !== wanted && /^Player #\d+$/.test(me.name))
          this.send({ SetName: wanted });
        break;
      }
      case "RoundStarted":
        this.#addLog(null, t.log.newRound, "round");
        break;
      case "ActionPerformed": {
        const at = round ? (activityAt(round) - round.startedAt) / 1000 : null;
        const who = name(msg.value.player_id);
        const action = tag(msg.value.type);
        switch (action.type) {
          case "Move": {
            const move = tag(action.value);
            const card = (c: Card) => t.log.card(t.clockName(c.clock), formatCount(c.time));
            const text =
              move.type === "CountAndLayCard"
                ? t.log.saidAndLaid(who, formatCount(move.value.count), card(move.value.card))
                : move.type === "LayCard"
                  ? t.log.laid(who, card(move.value))
                  : t.log.said(who, formatCount(move.value));
            this.#addLog(at, text, "say");
            break;
          }
          case "Hit":
            this.#addLog(at, t.log.hit(who, t.hands[action.value]), "hit");
            break;
          case "ReportError":
            this.#addLog(at, t.log.reported(who), "error");
            break;
          case "DeclareWin":
            this.#addLog(at, t.log.declared(who), "say");
            break;
        }
        break;
      }
      case "RoundEnded": {
        const end = tag(msg.value);
        this.#addLog(
          null,
          end.type === "PlayerWonMatch" ? t.verdict.wins(name(end.value)) : t.verdict[end.type],
          "round",
          lobby?.takesReports ? { round: prev.lobby?.game.match?.round?.key } : {},
        );
        // every mistake stays in the log with its explanation, also those nobody reported
        for (const trace of mistakesOf(msg.value)) this.#addLog(null, "", "error", { trace });
        break;
      }
      case "MatchEnded":
        if (typeof msg.value === "object") this.audio.play("win");
        break;
      case "SpectatingChanged": {
        const who = name(msg.value.player_id);
        this.#addLog(null, msg.value.spectating ? t.log.watching(who) : t.log.playing(who), "round");
        break;
      }
      case "PlayerJoined":
        this.audio.play("chime");
        break;
      case "BotSkillChanged": {
        const id = msg.value.player_id;
        const edit = this.#botEdits.get(id);
        if (edit && --edit.outstanding === 0) this.#botEdits.delete(id);
        break;
      }
      case "PlayerLeft":
        this.#botEdits.delete(msg.value.player_id);
        break;
      case "Error":
        this.#botEdits.clear();
        // a join or host that was refused: a lobby entered later is not the one asked for
        this.arriving = false;
        this.sfx("deny");
        break;
      case "HostChanged":
      case "LeftLobby":
        this.#botEdits.clear();
        break;
      case "Pong":
      case "ServerClosed":
      case "ServerRestarting":
      case "LobbySettingsUpdated":
      case "PlayerRenamed":
      case "PlayerOffline":
      case "PlayerBackOnline":
      case "PlayerSkinChanged":
      case "ActiveGameSettingsUpdated":
      case "RuleAdded":
      case "RuleRemoved":
      case "RulesReplaced":
      case "AutoStartPausedChanged":
      case "MatchScheduled":
      case "MatchNotStarted":
      case "MatchStarted":
      case "PlayerGotRidOfCardsToPool":
      case "PlayerPickedUpRevealedCards":
      case "RoundScheduled":
        break;
    }
  }

  /** tells whoever looks after the server's rules that something about a round seemed odd */
  reportAnomaly(round: string, note: string): void {
    if (this.reported.includes(round)) return;
    this.reported = [...this.reported, round];
    this.send({ ReportAnomaly: { started_at: round, note } });
  }

  #addLog(
    at: number | null,
    text: string,
    kind: LogEntry["kind"],
    more: { trace?: ReportedError; round?: string | undefined } = {},
  ): void {
    // turned off by the host: nothing is kept, so turning it on again does not tell what was missed
    if (this.model.lobby?.settings.match_log === false) return;
    const entry: LogEntry = {
      id: ++this.#logId,
      at,
      text,
      kind,
      ...(more.trace ? { trace: more.trace } : {}),
      ...(more.round ? { round: more.round } : {}),
    };
    this.log = [...this.log.slice(-(LOG_LIMIT - 1)), entry];
  }
}

export const session = new Session();

if (import.meta.env.DEV) {
  // dev-only handle for browser automation and debugging
  (globalThis as unknown as { __session: Session }).__session = session;
}
