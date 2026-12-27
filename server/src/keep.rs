//! Lobbies outlive a restart: a server that is stopped writes them down, and the next one opens them
//! again. Players come back to their seats by their session, as after any lost connection.
//!
//! The file holds the session ids, which are as good as passwords: only the server's user can read it,
//! and it is gone as soon as it has been read.

use crate::{
    SessionId,
    bots::BotSkill,
    card::Card,
    game::LobbySettings,
    lobby::{HandSkin, LobbyCode, PlayerId},
    rules::ChosenRule,
};
use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize, Serializer};
use std::{
    fs::{self, OpenOptions},
    io::{self, Write},
    path::Path,
};

/// after this long nobody waits for the server any more
const STALE: Duration = Duration::minutes(15);

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KeptLobby {
    pub code: LobbyCode,
    pub host: PlayerId,
    /// the id the next player to join gets
    pub next_id: usize,
    pub players: Vec<KeptPlayer>,
    pub settings: LobbySettings,
    pub rules: Vec<ChosenRule>,
    pub auto_start_paused: bool,
    /// a match was about to start by itself
    pub match_scheduled: bool,
    pub last_match_winner: Option<PlayerId>,
    pub matches_played: usize,
    pub current_match: Option<KeptMatch>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KeptPlayer {
    pub id: PlayerId,
    #[serde(serialize_with = "secret")]
    pub session: SessionId,
    pub name: String,
    pub skin: HandSkin,
    pub bot: Option<BotSkill>,
    pub spectating: bool,
}

/// a match between two rounds: the one being played is not kept, everyone has their cards back
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KeptMatch {
    /// in seat order, the top card last
    pub hands: Vec<(PlayerId, Vec<Card>)>,
    pub pool: Vec<Card>,
    pub next_starter: Option<PlayerId>,
}

fn secret<S: Serializer>(session: &SessionId, serializer: S) -> Result<S::Ok, S::Error> {
    serializer.collect_str(session)
}

#[derive(Serialize)]
struct Written<'a> {
    at: DateTime<Utc>,
    lobbies: &'a [KeptLobby],
}

/// (each lobby is read on its own: one that this version cannot read does not cost the others)
#[derive(Deserialize)]
struct Read {
    at: DateTime<Utc>,
    lobbies: Vec<serde_json::Value>,
}

pub fn write(file: &Path, lobbies: &[KeptLobby], now: DateTime<Utc>) -> io::Result<()> {
    if let Some(folder) = file.parent() {
        fs::create_dir_all(folder)?;
    }
    // (made anew, so that nobody else may read it)
    match fs::remove_file(file) {
        Err(error) if error.kind() != io::ErrorKind::NotFound => return Err(error),
        _ => {}
    }
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let json = serde_json::to_vec(&Written { at: now, lobbies })?;
    options.open(file)?.write_all(&json)
}

/// the lobbies the last server left, if it did; whatever happens, the file is gone then
pub fn take(file: &Path, now: DateTime<Utc>) -> Vec<KeptLobby> {
    let text = match fs::read(file) {
        Ok(text) => text,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Vec::new(),
        Err(error) => {
            tracing::warn!(%error, file = %file.display(), "cannot read the lobbies from before");
            return Vec::new();
        }
    };
    // (left there, every start would open them again)
    if let Err(error) = fs::remove_file(file) {
        tracing::warn!(%error, file = %file.display(), "cannot remove the lobbies from before");
        return Vec::new();
    }
    let kept: Read = match serde_json::from_slice(&text) {
        Ok(kept) => kept,
        Err(error) => {
            tracing::warn!(%error, "the lobbies from before are not readable");
            return Vec::new();
        }
    };
    if now - kept.at > STALE {
        tracing::info!(at = %kept.at, "the lobbies from before are too old");
        return Vec::new();
    }
    let lobbies = kept.lobbies.into_iter();
    lobbies
        .filter_map(|lobby| {
            serde_json::from_value(lobby)
                .inspect_err(|error| tracing::warn!(%error, "a lobby from before is not readable"))
                .ok()
        })
        .collect()
}
