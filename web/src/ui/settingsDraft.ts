import type { LobbySettings } from "$protocol/generated/LobbySettings";
import { t } from "$i18n/en";

/**
 * The lobby settings form, shared by both looks: its fields in order, and the conversion
 * between the server's settings and the form's draft (seconds in the form, milliseconds on the
 * wire). Pure, so it is unit-tested (settingsDraft.test.ts).
 */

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
  /** the Log tab */
  log: boolean;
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
  | { readonly key: "pickup"; readonly kind: "pickup"; readonly label: string }
  | { readonly key: "log"; readonly kind: "switch"; readonly label: string; readonly title: string };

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
  { key: "log", kind: "switch", label: S.log, title: S.logHint },
];

export function toDraft(s: LobbySettings): SettingsDraft {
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
    log: s.match_log,
  };
}

/**
 * The settings a draft asks for. A field that does not read as a number (typed letters, an
 * empty number box) keeps its current value; it never turns into "off" or "the whole deck".
 */
export function fromDraft(d: SettingsDraft, current: LobbySettings): LobbySettings {
  /** a number typed in a box, or null if it does not read as one */
  const read = (value: number | string | null): number | null => {
    const text = String(value ?? "")
      .trim()
      .replace(",", ".");
    const n = Number(text);
    return text !== "" && Number.isFinite(n) ? n : null;
  };
  const or = <T>(value: number | string | null, keep: T, convert: (n: number) => T): T => {
    const n = read(value);
    return n === null ? keep : convert(n);
  };
  /** blank means none (off, or the whole deck) */
  const optional = (text: string, keep: number | null, convert: (n: number) => number) =>
    text.trim() === "" ? null : or(text, keep, convert);
  const ms = (seconds: number) => Math.round(seconds * 1000);
  const pickup = current.max_cards_picked_up_when_losing;
  return {
    max_players: or(d.maxPlayers, current.max_players, Math.round),
    n_cards_per_player: optional(d.cards, current.n_cards_per_player, (n) => Math.max(1, Math.round(n))),
    max_cards_picked_up_when_losing: d.pickupUnlimited
      ? "Unlimited"
      : { Finite: or(d.pickup, pickup === "Unlimited" ? 5 : pickup.Finite, Math.round) },
    cards_removed_at_correct_error_report: or(
      d.reward,
      current.cards_removed_at_correct_error_report,
      Math.round,
    ),
    expected_error_reaction_time: or(d.reaction, current.expected_error_reaction_time, ms),
    action_timeout_rate: or(d.timeout, current.action_timeout_rate, ms),
    auto_start_round: optional(d.autoRound, current.auto_start_round, ms),
    auto_start_match: optional(d.autoMatch, current.auto_start_match, ms),
    match_log: d.log,
  };
}
