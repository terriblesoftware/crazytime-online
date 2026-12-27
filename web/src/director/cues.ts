import type { Card } from "$protocol/generated/Card";
import type { Count } from "$protocol/generated/Count";
import type { HitType } from "$protocol/generated/HitType";
import type { MatchTerminationType } from "$protocol/generated/MatchTerminationType";
import type { PlayerId } from "$protocol/generated/PlayerId";
import type { RoundTerminationType } from "$protocol/generated/RoundTerminationType";
import type { RuleInfo } from "$protocol/generated/RuleInfo";
import type { ServerMessage } from "$protocol/generated/ServerMessage";
import { tag } from "$protocol/tagged";
import type { Model } from "$model/model";

/**
 * A moment worth presenting. Cues never change game state: the model is already updated when
 * they are played, so a skipped or interrupted animation can never desynchronize anything.
 */
export type Cue =
  /** state was replaced wholesale (connect, reconnect, resync): cancel animations, jump to state */
  | { readonly kind: "snapshot" }
  | { readonly kind: "reveal"; readonly player: PlayerId; readonly card: Card; readonly said: Count | null }
  | { readonly kind: "say"; readonly player: PlayerId; readonly said: Count }
  | { readonly kind: "hit"; readonly player: PlayerId; readonly hit: HitType }
  | { readonly kind: "report"; readonly player: PlayerId }
  | { readonly kind: "declare-win"; readonly player: PlayerId }
  | {
      readonly kind: "round-end";
      readonly end: RoundTerminationType;
      /** how many cards each player had revealed, for the gather animation */
      readonly revealed: Readonly<Record<PlayerId, number>>;
      /** the visible top card of each revealed pile at the end */
      readonly tops: Readonly<Record<PlayerId, Card>>;
    }
  | { readonly kind: "pickup"; readonly player: PlayerId; readonly cards: number }
  | { readonly kind: "to-pool"; readonly player: PlayerId; readonly cards: number }
  | { readonly kind: "round-start"; readonly starter: PlayerId }
  | { readonly kind: "match-start" }
  | { readonly kind: "match-end"; readonly end: MatchTerminationType }
  | { readonly kind: "rule-added"; readonly rule: RuleInfo }
  | { readonly kind: "player-left"; readonly player: PlayerId };

export function cuesFor(prev: Model, message: ServerMessage, next: Model): Cue[] {
  const msg = tag(message);
  switch (msg.type) {
    case "ConnectedToLobby":
      return [{ kind: "snapshot" }];
    case "ActionPerformed": {
      const { player_id: player, type } = msg.value;
      const action = tag(type);
      switch (action.type) {
        case "Hit":
          return [{ kind: "hit", player, hit: action.value }];
        case "ReportError":
          return [{ kind: "report", player }];
        case "DeclareWin":
          return [{ kind: "declare-win", player }];
        case "Move": {
          const move = tag(action.value);
          switch (move.type) {
            case "CountAndLayCard":
              return [{ kind: "reveal", player, card: move.value.card, said: move.value.count }];
            case "LayCard":
              return [{ kind: "reveal", player, card: move.value, said: null }];
            case "Count":
              return [{ kind: "say", player, said: move.value }];
          }
        }
      }
      return [];
    }
    case "RoundEnded": {
      const round = prev.lobby?.game.match?.round;
      const revealed: Record<PlayerId, number> = {};
      const tops: Record<PlayerId, Card> = {};
      for (const [id, cards] of Object.entries(round?.revealed ?? {})) {
        revealed[Number(id)] = cards.length;
        const top = cards.at(-1);
        if (top) tops[Number(id)] = top;
      }
      return [{ kind: "round-end", end: msg.value, revealed, tops }];
    }
    case "PlayerPickedUpRevealedCards":
      return [{ kind: "pickup", player: msg.value.player_id, cards: msg.value.n_cards }];
    case "PlayerGotRidOfCardsToPool":
      return [{ kind: "to-pool", player: msg.value.player_id, cards: msg.value.n_cards }];
    case "RoundStarted":
      return [{ kind: "round-start", starter: msg.value.starting_player }];
    case "MatchStarted":
      return [{ kind: "match-start" }];
    case "MatchEnded":
      return [{ kind: "match-end", end: msg.value }];
    case "RuleAdded":
      // a rule already known (e.g. replayed) is not news
      return prev.lobby?.game.rules.some((rule) => rule.id === msg.value.id)
        ? []
        : [{ kind: "rule-added", rule: msg.value }];
    case "PlayerLeft":
      return next.lobby ? [{ kind: "player-left", player: msg.value.player_id }] : [];
    case "Pong":
    case "ServerClosed":
    case "ServerRestarting":
    case "LeftLobby":
    case "Error":
    case "LobbySettingsUpdated":
    case "PlayerJoined":
    case "PlayerRenamed":
    case "PlayerOffline":
    case "PlayerBackOnline":
    case "HostChanged":
    case "SpectatingChanged":
    case "PlayerSkinChanged":
    case "BotSkillChanged":
    case "ActiveGameSettingsUpdated":
    case "RuleRemoved":
    case "RulesReplaced":
    case "AutoStartPausedChanged":
    case "MatchScheduled":
    case "MatchNotStarted":
    case "RoundScheduled":
      return [];
    // something this page does not know
    default:
      return [];
  }
}
