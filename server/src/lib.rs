use std::{
    fmt::{Debug, Display},
    str::FromStr,
};
use ts_rs::TS;

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::{
    bots::{BotLevel, BotSkill},
    game::{
        ActiveGameSettings, LobbySettings,
        r#match::{MatchInfo, MatchTerminationType},
        round::{InputPlayerAction, PlayerAction, RoundInfo, RoundTerminationType},
    },
    lobby::{HandSkin, LeftLobbyReason, LobbyCode, LobbyInfo, LobbyPlayerInfo, PlayerId},
    rules::{ChosenRule, RuleInfo},
};

pub mod admin;
pub mod bots;
pub mod card;
pub mod game;
pub mod games;
pub mod keep;
pub mod lobby;
pub mod rules;
pub mod session;
pub mod timers;
pub mod web;
pub mod wire;

/// Goes up by one when a page that does not know of a change could no longer be played with: something
/// it needs is gone, renamed or means something else. Not for additions it can do without (a skin, a
/// message about something new): a page passes over what it does not know. A page made for another
/// number says so instead of going on (`web/src/net/connection.ts`).
/// - 1: the first (servers before it did not tell)
pub const API_VERSION: u32 = 1;

/// every server -> client websocket frame. `api_version` is the server's `API_VERSION`;
/// `sequence_id` increases by one per frame on a connection; a gap means a lost frame and the client
/// should refetch the lobby snapshot. `server_time` lets clients estimate their clock offset for countdowns and the tick-tack feedback.
#[derive(Serialize, TS)]
#[ts(export)]
pub struct ServerPacket<'a> {
    pub api_version: u32,
    pub sequence_id: usize,
    pub server_time: DateTime<Utc>,
    pub message: &'a ServerMessage,
}

/// a message sent from the server to a client
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub enum ServerMessage {
    /// the server stops, and its lobbies are gone
    ServerClosed,
    /// the server stops, but has written its lobbies down: whoever comes back once it runs again is in
    /// theirs, on the same seat
    ServerRestarting,
    /// the answer to `Ping`
    Pong,

    // lobby
    /// full snapshot: sent when connecting/reconnecting to a lobby and in reply to `FetchLobbyInfo`
    ConnectedToLobby(Box<LobbyInfo>),
    /// you are no longer in the lobby (left, kicked, timed out while disconnected, or lobby full)
    LeftLobby(LeftLobbyReason),
    /// the lobby settings changed; also applies to the running game if `ActiveGameSettingsUpdated` follows
    LobbySettingsUpdated(LobbySettings),
    PlayerJoined(LobbyPlayerInfo),
    BotSkillChanged {
        player_id: PlayerId,
        skill: BotSkill,
    },
    PlayerSkinChanged {
        player_id: PlayerId,
        skin: HandSkin,
    },
    PlayerRenamed {
        player_id: PlayerId,
        name: String,
    },
    /// a player started or stopped watching. A spectator is not dealt into matches; one who was
    /// seated in the current match leaves it first, like a player leaving the lobby (their cards
    /// go to the pool, a running round is voided: `RoundEnded(Voided)` follows)
    SpectatingChanged {
        player_id: PlayerId,
        spectating: bool,
    },
    PlayerOffline(PlayerId),
    PlayerBackOnline(PlayerId),
    /// if the player was in the current match: their hand and revealed cards go to the pool and
    /// their seat disappears. A running round is then voided (`RoundEnded(Voided)`).
    PlayerLeft {
        player_id: PlayerId,
        reason: LeftLobbyReason,
    },
    HostChanged(PlayerId),

    // game
    /// a lobby settings change that also changed the running game
    ActiveGameSettingsUpdated(ActiveGameSettings),
    RuleAdded(RuleInfo),
    RuleRemoved(usize),
    /// the host brought in a whole set of rules: these are all there are now, the defaults included
    RulesReplaced(Vec<RuleInfo>),
    /// the host paused/resumed automatic starting of the next round/match
    AutoStartPausedChanged(bool),
    /// the next match starts automatically at this server time (cancelled by a pause)
    MatchScheduled {
        starts_at: DateTime<Utc>,
    },
    /// the time came, but the match could not start (too few players): the host has to start it
    MatchNotStarted,

    // match
    MatchStarted(MatchInfo),
    MatchEnded(MatchTerminationType),
    PlayerGotRidOfCardsToPool {
        player_id: PlayerId,
        n_cards: usize,
    },
    PlayerPickedUpRevealedCards {
        player_id: PlayerId,
        // deliberately a count and not the cards: which of the revealed cards end up with the
        // loser and which go to the pool is random and hidden. Sent once per loser.
        n_cards: usize,
    },
    /// the next round starts automatically at this server time (cancelled by a pause)
    RoundScheduled {
        starts_at: DateTime<Utc>,
    },

    // round
    RoundStarted(RoundInfo),
    RoundEnded(RoundTerminationType),
    ActionPerformed(PlayerAction),

    // response
    Error(ErrorMessage),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
pub enum ErrorMessage {
    InvalidClientMessage,
    /// this session was opened in another tab/connection; this connection is closed
    ConnectedElsewhere,

    NotInLobby,
    NotInMatch,
    NotInRound,
    /// you tried to lay a card but have none
    NoCards,
    AlreadyInLobby,
    AlreadyInMatch,
    AlreadyInRound,
    LobbyDoesNotExist,
    LobbyFull,
    /// you are not host and sent a host-only message
    InsufficientPermissions,
    /// names are 1-20 characters after trimming, without control characters
    InvalidName,
    /// another player in the lobby already has this name (case-insensitive)
    NameTaken,
    /// "Bot #n" names are for bots (people's default names are "Player #n")
    NameReserved,
    InvalidSettings(String),
    /// fewer than 3 players
    TooFewPlayers,
    /// there are more players than cards in the deck
    NotEnoughCards,
    /// every criteria/effect has already been used
    RulePoolExhausted,
    UnknownPlayer,
    UnknownRule,
    /// a card chosen for a new rule does not exist, or is in a rule in play (or in another one of
    /// the same set)
    RuleCardUnavailable,
    /// the host cannot kick themselves
    CannotKickSelf,
    /// this server does not allow bots (CRAZYTIME_BOTS=0)
    BotsDisabled,
    /// the autopilot is for development only (CRAZYTIME_DEV_AUTOPILOT=1)
    AutopilotDisabled,
    /// a card was laid less than `game::MIN_LAY_INTERVAL` after the player's previous one
    LayingTooFast,
    /// a hit came less than `game::MIN_HIT_INTERVAL` after the player's previous one
    HittingTooFast,
    /// that hand skin does not exist, or is reserved (robot hands are for bots)
    InvalidSkin,
}

/// a message sent from a client to the server
#[derive(Debug, Deserialize, TS)]
#[ts(export)]
pub enum ClientMessage {
    /// is anybody there? Answered with `Pong` at once. A web page cannot see the WebSocket's own
    /// pings, so without this it cannot tell a dead line from a quiet table.
    Ping,
    JoinLobby(LobbyCode),
    HostLobby,
    LeaveLobby,

    // lobby
    FetchLobbyInfo,
    /// 1-20 characters, unique in the lobby
    SetName(String),
    /// pick your hand skin (skin tone and accessory)
    SetSkin(HandSkin),
    /// watch instead of playing (`true`), or play again from the next match (`false`)
    SetSpectating(bool),
    /// something about a round (known by when it started) seemed odd: noted with the written round,
    /// for whoever looks after the rules
    ReportAnomaly {
        started_at: DateTime<Utc>,
        note: String,
    },
    StartMatch,
    StartRound,
    TransferHost(PlayerId),
    KickPlayer(PlayerId),
    SetSettings(LobbySettings),
    /// host: hold automatic round/match starts (e.g. to debrief) until resumed
    SetAutoStartPaused(bool),
    /// host: end the current match without a winner
    CancelMatch,
    /// host: add a computer player
    AddBot(BotSkill),
    /// dev servers only: let the server play your seat at this level (`null` to take over again)
    SetAutopilot(Option<BotLevel>),
    // game
    /// host: add a rule of a random criteria and effect
    AddNewRule,
    /// host: add a rule of this criteria and this effect (their English texts, from `RuleCards`)
    AddChosenRule {
        criteria: String,
        rule: String,
    },
    RemoveRule(usize),
    /// host: remove every added rule
    ResetRules,
    /// host: replace the added rules with these (kept in a file from an earlier game)
    SetRules(Vec<ChosenRule>),
    /// host: change how well a bot plays
    SetBotSkill(PlayerId, BotSkill),

    // round
    PerformAction(InputPlayerAction),
}

/// corresponds exactly to the session id of the user, used to authenticate
#[derive(Clone, Copy, Eq, PartialEq, Hash)]
pub struct SessionId([u8; 32]);

impl SessionId {
    pub fn new() -> Self {
        Self(rand::random())
    }

    pub fn from_bytes(bytes: [u8; 32]) -> Self {
        Self(bytes)
    }

    pub fn as_bytes(&self) -> &[u8; 32] {
        &self.0
    }
}

impl Default for SessionId {
    fn default() -> Self {
        Self::new()
    }
}

impl Debug for SessionId {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", URL_SAFE_NO_PAD.encode(self.0))
    }
}

impl Display for SessionId {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", URL_SAFE_NO_PAD.encode(self.0))
    }
}

impl FromStr for SessionId {
    type Err = String;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        let bytes = URL_SAFE_NO_PAD
            .decode(s)
            .map_err(|e| format!("invalid base64: {e}"))?;
        let arr: [u8; 32] = bytes.try_into().map_err(|v: Vec<u8>| {
            format!(
                "invalid session id length: expected 32 bytes, got {}",
                v.len()
            )
        })?;
        Ok(Self(arr))
    }
}

impl<'de> Deserialize<'de> for SessionId {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: serde::Deserializer<'de>,
    {
        let s = String::deserialize(deserializer)?;
        s.parse().map_err(serde::de::Error::custom)
    }
}

#[cfg(test)]
mod tests {
    /// writes the number for the web client (run by `just gen`, like the ts-rs bindings)
    #[test]
    fn export_bindings_api_version() {
        let source = format!(
            "// Generated by server/src/lib.rs (export_bindings_api_version). Do not edit.\n\
             /** the server's API this page is made for */\n\
             export const API_VERSION: number = {};\n",
            super::API_VERSION
        );
        let dir = std::env::var("TS_RS_EXPORT_DIR").unwrap_or_else(|_| "bindings".into());
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("apiVersion.ts"), source).unwrap();
    }
}
