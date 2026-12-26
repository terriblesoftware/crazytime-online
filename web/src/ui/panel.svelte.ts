import { session } from "$app/session.svelte";
import { isSpectating, mySeat, playerName, type LobbyModel } from "$model/model";
import type { BotLevel } from "$protocol/generated/BotLevel";
import type { BotSkill } from "$protocol/generated/BotSkill";
import type { HandSkin } from "$protocol/generated/HandSkin";
import type { LobbySettings } from "$protocol/generated/LobbySettings";
import type { RuleInfo } from "$protocol/generated/RuleInfo";
import type { PlayerId } from "$protocol/generated/PlayerId";
import { fromDraft, toDraft, type SettingsDraft } from "$ui/settingsDraft";

/**
 * What the sidebar is showing and holding, shared by both looks (classic sidebar, minimal menu),
 * so switching looks lands on the same tab with the same things picked. Also the one definition
 * of what each tab lists, in which order, that both looks draw.
 */

/** the bots' levels, easiest first (shown as 1-4 and ∞ in both looks) */
export const BOT_LEVELS: readonly BotLevel[] = ["Level1", "Level2", "Level3", "Level4", "Infinite"];
/** a bot's level as players see it: 1-4, or ∞ */
export const botLevel = (level: BotLevel): string =>
  level === "Infinite" ? "∞" : String(BOT_LEVELS.indexOf(level) + 1);
/** the two sides of how well a bot plays */
export const BOT_SKILLS = ["accuracy", "speed"] as const;
/** a bot's levels are shown one by one: the host sets them apart, or this bot's differ */
export const showApart = (skill: BotSkill): boolean =>
  session.settings.botsApart || skill.accuracy !== skill.speed;
/** how well a bot plays in words: one level, or both when they differ */
export const botWords = (
  skill: BotSkill,
  words: { even: (level: string) => string; apart: (accuracy: string, speed: string) => string },
): string =>
  skill.accuracy === skill.speed
    ? words.even(botLevel(skill.speed))
    : words.apart(botLevel(skill.accuracy), botLevel(skill.speed));

/** the two default rules stay; the host can remove the others (a server rule) */
export const isBuiltInRule = (rule: RuleInfo): boolean => rule.id <= 1;
/** rules were added to the two defaults (the host can reset them) */
export const hasAddedRules = (lobby: LobbyModel): boolean =>
  lobby.game.rules.some((rule) => !isBuiltInRule(rule));

export type HumanSkin = Exclude<HandSkin, "Robot">["Human"];
/** what you can pick for your hands (a robot's skin reads as the defaults) */
export function skinParts(skin: HandSkin | undefined): HumanSkin {
  return !skin || skin === "Robot" ? { tone: 1, accessory: null } : skin.Human;
}
/** picks some of it; the rest stays as it is */
export function setSkin(change: Partial<HumanSkin>): void {
  const lobby = session.model.lobby;
  const mine = skinParts(lobby?.players.find((p) => p.id === lobby.you)?.skin);
  session.send({ SetSkin: { Human: { ...mine, ...change } } });
}

/** the sidebar's tabs, in order */
export const TABS = ["match", "log", "lobby", "settings", "client"] as const;
export type Tab = (typeof TABS)[number];

class Panel {
  /** the tab picked by hand; until then the match tab during a match, else the lobby */
  chosen: Tab | null = $state(null);
  /** the classic sidebar folded away */
  collapsed = $state(false);
  /** the player picked in the lobby list (the host's keys act on them) */
  picked: PlayerId | null = $state(null);
  /** the rule being read (the classic reader and screen; the minimal look's opened rule) */
  rule: number | null = $state(null);
  /** the name dialog is open */
  renaming = $state(false);
  /** LEAVE LOBBY was pressed: are you sure? */
  leaving = $state(false);
  /** RESET RULES was pressed: are you sure? */
  resetting = $state(false);

  /** how well the next bot plays */
  newBot: BotSkill = $state.raw({ accuracy: "Level2", speed: "Level2" });

  /** one level sets both again, for the next bot too (bots already set apart stay as they are) */
  setBotsApart(on: boolean): void {
    session.saveSettings({ botsApart: on });
    if (!on) this.newBot = { accuracy: this.newBot.accuracy, speed: this.newBot.accuracy };
  }
  tab(lobby: LobbyModel): Tab {
    return this.chosen ?? (lobby.game.match ? "match" : "lobby");
  }
  pick(tab: Tab): void {
    this.chosen = tab;
    this.collapsed = false;
    this.resetting = false;
  }
  /** pick a player in the lobby list, or let go of them */
  toggle(player: PlayerId): void {
    this.picked = this.picked === player ? null : player;
  }
  /** the picked player, and what the host's keys can do with them */
  hostKeys(lobby: LobbyModel) {
    const player = lobby.players.find((p) => p.id === this.picked) ?? null;
    const other = player !== null && player.id !== lobby.you;
    return { player, canMakeHost: other && player.bot === null, canKick: other };
  }
  makeHost(): void {
    if (this.picked !== null) session.send({ TransferHost: this.picked });
  }
  kick(): void {
    if (this.picked !== null) session.send({ KickPlayer: this.picked });
    this.picked = null;
  }
  /**
   * leave the lobby (asked first). The question comes up right where the key was, so the second
   * click of a double click does not count as the answer.
   */
  leave(event: MouseEvent): void {
    if (event.detail === 2) return;
    session.send("LeaveLobby");
  }
  /** remove every added rule (asked first) */
  resetRules(): void {
    this.resetting = false;
    session.send("ResetRules");
  }
  /** takes a new name, if it can be one, and closes the name dialog */
  rename(name: string): void {
    if (session.rename(name)) this.renaming = false;
  }
}

export const panel = new Panel();

/**
 * Watching instead of playing (both looks: the button above LEAVE LOBBY, and its warning). A
 * player seated in the running match is asked first: they give up their seat (server: as if they
 * left). A spectator who plays again is dealt in from the next match.
 */
class Spectate {
  /** the warning is up */
  asking = $state(false);

  toggle(lobby: LobbyModel): void {
    if (isSpectating(lobby)) session.send({ SetSpectating: false });
    else if (mySeat(lobby)) this.asking = true;
    else session.send({ SetSpectating: true });
  }
  confirm(): void {
    this.asking = false;
    session.send({ SetSpectating: true });
  }
  cancel(): void {
    this.asking = false;
  }
}

export const spectate = new Spectate();

/** the longest note the server keeps (server: Report::MAX_NOTE) */
export const MAX_NOTE = 300;

/** Report anomaly (both looks: the flag at the end of a round in the log, and its popup). */
class Anomaly {
  /** the popup is up */
  asking = $state(false);
  /** the round it is about (RoundModel.key) */
  round: string | null = null;
  /** what seemed odd (kept when the popup is closed by accident) */
  note = $state("");

  ask(round: string): void {
    if (round !== this.round) this.note = "";
    this.round = round;
    this.asking = true;
  }
  cancel(): void {
    this.asking = false;
  }
  send(): void {
    if (this.round !== null) session.reportAnomaly(this.round, this.note);
    this.asking = false;
    this.round = null;
  }
}

export const anomaly = new Anomaly();

// another lobby starts afresh (a reconnect to the same one keeps what was picked)
let lastLobby: string | null = null;
session.onCue((cue) => {
  const code = session.model.lobby?.code ?? null;
  if (cue.kind === "snapshot" && code !== lastLobby) {
    lastLobby = code;
    panel.picked = null;
    panel.rule = null;
    panel.chosen = null;
    panel.renaming = false;
    panel.leaving = false;
    panel.resetting = false;
    spectate.cancel();
    anomaly.cancel();
  }
});

export type SeatRow = ReturnType<typeof seatRows>[number];

/** the match tab's list: the seat order, the same for everyone */
export function seatRows(lobby: LobbyModel) {
  return (lobby.game.match?.seats ?? []).map((seat, i) => {
    const player = lobby.players.find((p) => p.id === seat.id);
    return {
      n: i + 1,
      id: seat.id,
      name: playerName(lobby, seat.id),
      you: seat.id === lobby.you,
      bot: player?.bot ?? null,
      offline: player?.online === false,
      skin: player?.skin,
      /** cards still in their pile */
      cards: seat.hidden,
    };
  });
}

// ---- the lobby's settings form (its fields and the draft's conversions: ui/settingsDraft)

class Settings {
  /** the form's draft; follows the lobby's settings whenever they change on the server */
  draft: SettingsDraft = $state(
    toDraft({
      max_players: 10,
      n_cards_per_player: null,
      max_cards_picked_up_when_losing: "Unlimited",
      cards_removed_at_correct_error_report: 0,
      expected_error_reaction_time: 0,
      action_timeout_rate: 0,
      auto_start_round: null,
      auto_start_match: null,
      match_log: true,
    }),
  );
  #from: LobbySettings | null = null;

  /** call with the lobby's current settings (from a component's $effect) */
  follow(settings: LobbySettings): void {
    if (settings === this.#from) return;
    this.#from = settings;
    this.draft = toDraft(settings);
  }

  apply(): void {
    const current = this.#from;
    if (!current) return;
    session.send({ SetSettings: fromDraft(this.draft, current) });
    // done typing: the keyboard goes back to the game (Enter leaves the focus in the field)
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }
}

export const lobbySettings = new Settings();

if (import.meta.env.DEV) {
  // dev-only handle for browser automation and debugging
  (globalThis as unknown as { __panel: Panel }).__panel = panel;
}
