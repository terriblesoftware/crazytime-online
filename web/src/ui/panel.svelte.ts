import { session } from "$app/session.svelte";
import type { LobbyModel } from "$model/model";
import type { BotDifficulty } from "$protocol/generated/BotDifficulty";
import type { HandSkin } from "$protocol/generated/HandSkin";
import type { LobbySettings } from "$protocol/generated/LobbySettings";
import type { RuleInfo } from "$protocol/generated/RuleInfo";
import type { PlayerId } from "$protocol/generated/PlayerId";
import { t } from "$i18n/en";

/**
 * What the sidebar is showing and holding, shared by both looks (classic sidebar, minimal menu),
 * so switching looks lands on the same tab with the same things picked. Also the one definition
 * of what each tab lists, in which order, that both looks draw.
 */

/** the bots' difficulties, easiest first (shown as levels 1-4 in both looks) */
export const BOT_LEVELS: readonly BotDifficulty[] = ["Rookie", "Casual", "Sharp", "Ace"];

/** the two default rules stay; the host can remove the others (a server rule) */
export const isBuiltInRule = (rule: RuleInfo): boolean => rule.id <= 1;

/** your hand's skin tone and sleeve (a robot's skin reads as the defaults) */
export function skinParts(skin: HandSkin | undefined): { tone: number; sleeve: number } {
  return !skin || skin === "Robot" ? { tone: 1, sleeve: 0 } : skin.Human;
}
export function setSkin(tone: number, sleeve: number): void {
  session.send({ SetSkin: { Human: { tone, sleeve } } });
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

  tab(lobby: LobbyModel): Tab {
    return this.chosen ?? (lobby.game?.match ? "match" : "lobby");
  }
  pick(tab: Tab): void {
    this.chosen = tab;
    this.collapsed = false;
  }
}

export const panel = new Panel();

// another lobby starts afresh (a reconnect to the same one keeps what was picked)
let lastLobby: string | null = null;
session.onCue((cue) => {
  const code = session.model.lobby?.code ?? null;
  if (cue.kind === "snapshot" && code !== lastLobby) {
    lastLobby = code;
    panel.picked = null;
    panel.rule = null;
    panel.chosen = null;
  }
});

/** the match tab's list: the seat order, the same for everyone */
export function seatRows(lobby: LobbyModel) {
  return (lobby.game?.match?.seats ?? []).map((seat, i) => {
    const player = lobby.players.find((p) => p.id === seat.id);
    return {
      n: i + 1,
      id: seat.id,
      name: player?.name ?? `Player #${seat.id + 1}`,
      you: seat.id === lobby.you,
      bot: player?.bot ?? null,
      offline: player?.online === false,
      skin: player?.skin,
    };
  });
}

// ---- the lobby's settings form: one draft (seconds in the form, milliseconds on the wire)

export interface SettingsDraft {
  maxPlayers: number;
  /** empty = split the whole deck evenly */
  cards: string;
  pickupUnlimited: boolean;
  pickup: number;
  reward: number;
  reaction: number;
  timeout: number;
  autoRound: string;
  autoMatch: string;
}

/** the form's fields, in order; both looks draw these */
export type SettingsField =
  | {
      readonly key: "maxPlayers" | "reward" | "reaction" | "timeout";
      readonly kind: "number";
      readonly label: string;
      readonly min: number;
      readonly max?: number;
      readonly step?: number;
      readonly unit?: string;
    }
  | {
      readonly key: "cards" | "autoRound" | "autoMatch";
      readonly kind: "text";
      readonly label: string;
      readonly inputmode: "numeric" | "decimal";
      readonly placeholder?: string;
      readonly title?: string;
      readonly unit?: string;
    }
  | { readonly key: "pickup"; readonly kind: "pickup"; readonly label: string };

const S = t.settings;
export const SETTINGS_FIELDS: readonly SettingsField[] = [
  { key: "maxPlayers", kind: "number", label: S.maxPlayers, min: 3, max: 12 },
  {
    key: "cards",
    kind: "text",
    label: S.cardsPerPlayer,
    inputmode: "numeric",
    placeholder: S.wholeDeck,
    title: S.wholeDeckHint,
  },
  { key: "pickup", kind: "pickup", label: S.maxPickup },
  { key: "reward", kind: "number", label: S.reward, min: 0 },
  { key: "reaction", kind: "number", label: S.reaction, min: 0, max: 10, step: 0.1, unit: S.seconds },
  { key: "timeout", kind: "number", label: S.timeout, min: 1, max: 600, step: 0.5, unit: S.seconds },
  {
    key: "autoRound",
    kind: "text",
    label: S.autoRound,
    inputmode: "decimal",
    unit: `${S.seconds}, ${S.off}`,
  },
  {
    key: "autoMatch",
    kind: "text",
    label: S.autoMatch,
    inputmode: "decimal",
    unit: `${S.seconds}, ${S.off}`,
  },
];

function toDraft(s: LobbySettings): SettingsDraft {
  const pickup = s.max_cards_picked_up_when_losing;
  return {
    maxPlayers: s.max_players,
    cards: s.n_cards_per_player === null ? "" : String(s.n_cards_per_player),
    pickupUnlimited: pickup === "Unlimited",
    pickup: pickup === "Unlimited" ? 5 : pickup.Finite,
    reward: s.cards_removed_at_correct_error_report,
    reaction: s.expected_error_reaction_time / 1000,
    timeout: s.action_timeout_rate / 1000,
    autoRound: s.auto_start_round === null ? "" : String(s.auto_start_round / 1000),
    autoMatch: s.auto_start_match === null ? "" : String(s.auto_start_match / 1000),
  };
}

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
    const d = this.draft;
    const ms = (seconds: number) => Math.round(seconds * 1000);
    const optionalMs = (text: string) => (text.trim() === "" ? null : ms(Number(text)));
    session.send({
      SetSettings: {
        max_players: d.maxPlayers,
        n_cards_per_player: d.cards.trim() === "" ? null : Math.max(1, Math.round(Number(d.cards))),
        max_cards_picked_up_when_losing: d.pickupUnlimited ? "Unlimited" : { Finite: d.pickup },
        cards_removed_at_correct_error_report: d.reward,
        expected_error_reaction_time: ms(d.reaction),
        action_timeout_rate: ms(d.timeout),
        auto_start_round: optionalMs(d.autoRound),
        auto_start_match: optionalMs(d.autoMatch),
      },
    });
  }
}

export const lobbySettings = new Settings();

if (import.meta.env.DEV) {
  // dev-only handle for browser automation and debugging
  (globalThis as unknown as { __panel: Panel }).__panel = panel;
}
