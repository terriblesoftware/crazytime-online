//! Routes websocket connections to lobbies.
//!
//! Every websocket gets a fresh `ConnectionId`. A session has at most one live connection: a newer
//! one (another tab, a reconnect racing the old socket's close) takes over and the old connection is
//! told `ConnectedElsewhere`. Events from connections that are no longer current are ignored, which
//! removes the reconnect races entirely.

use chrono::Utc;
use serde::Serialize;
use std::{
    collections::{HashMap, hash_map::Entry},
    path::PathBuf,
    time::Duration,
};

use tokio::{
    select,
    sync::{
        mpsc::{self, UnboundedReceiver, UnboundedSender},
        oneshot,
    },
    time::timeout,
};
use tokio_util::task::JoinMap;

use crate::{
    ClientMessage, ErrorMessage, ServerMessage, SessionId, games,
    keep::{self, KeptLobby},
    lobby::{
        ConnectionTx, HostMessage, Lobby, LobbyCode, LobbyConfig, LobbyEvent, LobbyMessage,
        LobbyReport, lobby_task,
    },
};

pub type ConnectionId = u64;

#[derive(Debug)]
pub enum LobbyCoordinatorMessage {
    SessionConnected {
        session_id: SessionId,
        connection_id: ConnectionId,
        connection_tx: ConnectionTx,
    },
    SessionDisconnected {
        session_id: SessionId,
        connection_id: ConnectionId,
    },
    ClientMessage {
        session_id: SessionId,
        connection_id: ConnectionId,
        message: ClientMessage,
    },
    /// how long a message takes to this client and back
    PingMeasured {
        session_id: SessionId,
        connection_id: ConnectionId,
        ping: Duration,
    },
    /// how things stand, for the admin's page
    Report(oneshot::Sender<CoordinatorReport>),
    ServerShutdown,
}

/// see [`crate::admin`]
#[derive(Debug, Serialize)]
pub struct CoordinatorReport {
    /// pages connected, in a lobby or not
    connections: usize,
    pub lobbies: Vec<LobbyReport>,
}

#[derive(Debug, Clone, Default)]
pub struct CoordinatorConfig {
    /// see [`LobbyConfig`]
    pub bots: bool,
    /// see [`LobbyConfig`]
    pub autopilot: bool,
    /// see [`LobbyConfig`]
    pub games: Option<UnboundedSender<games::Entry>>,
    /// the file the lobbies wait in while the server restarts, if they do
    pub kept: Option<PathBuf>,
}

impl CoordinatorConfig {
    fn lobby(&self) -> LobbyConfig {
        LobbyConfig {
            bots: self.bots,
            autopilot: self.autopilot,
            seed: None,
            games: self.games.clone(),
        }
    }
}

/// a lobby that takes longer than this to say something about itself is passed over
const ANSWER_WAIT: Duration = Duration::from_secs(1);

struct Connection {
    id: ConnectionId,
    tx: ConnectionTx,
}

pub async fn lobby_coordinator_task(
    mut lobby_coordinator_rx: UnboundedReceiver<LobbyCoordinatorMessage>,
    config: CoordinatorConfig,
) {
    let mut lobbies: JoinMap<LobbyCode, ()> = JoinMap::new();
    let mut lobby_senders: HashMap<LobbyCode, UnboundedSender<LobbyEvent>> = HashMap::new();
    let mut session_lobby: HashMap<SessionId, LobbyCode> = HashMap::new();
    let mut connections: HashMap<SessionId, Connection> = HashMap::new();
    let (released_tx, mut released_rx) = mpsc::unbounded_channel::<(SessionId, LobbyCode)>();

    let send_to_lobby = |senders: &HashMap<LobbyCode, UnboundedSender<LobbyEvent>>,
                         code: &LobbyCode,
                         event: LobbyEvent| {
        if let Some(sender) = senders.get(code) {
            sender.send(event).ok();
        }
    };

    // the lobbies of the server before this one: their players are on their way back
    let now = Utc::now();
    let kept = config.kept.as_ref().map(|file| keep::take(file, now));
    for kept in kept.unwrap_or_default() {
        let code = kept.code.clone();
        let people = kept.players.iter().filter(|player| player.bot.is_none());
        session_lobby.extend(people.map(|player| (player.session, code.clone())));
        let lobby = Lobby::reopened(now, kept, config.lobby());
        let (lobby_tx, lobby_rx) = mpsc::unbounded_channel();
        lobbies.spawn(
            code.clone(),
            lobby_task(lobby, lobby_rx, released_tx.clone()),
        );
        lobby_senders.insert(code, lobby_tx);
    }
    if !lobby_senders.is_empty() {
        tracing::info!(
            lobbies = lobby_senders.len(),
            "opened again after a restart"
        );
    }

    loop {
        select! {
            biased;

            // a session left a lobby (left, kicked, timed out, or the lobby was full). Before the
            // closed lobbies: whoever left one is not among those it left behind
            Some((session_id, code)) = released_rx.recv() => {
                if session_lobby.get(&session_id) == Some(&code) {
                    session_lobby.remove(&session_id);
                }
            }

            // a lobby closed. Whoever still counts as in it was not told: they joined just as it
            // closed, or it broke down with them in it
            Some((code, ended)) = lobbies.join_next(), if !lobbies.is_empty() => {
                lobby_senders.remove(&code);
                let news = match ended {
                    Ok(()) => ErrorMessage::LobbyDoesNotExist,
                    Err(error) => {
                        tracing::error!(%error, "a lobby broke down");
                        ErrorMessage::NotInLobby
                    }
                };
                session_lobby.retain(|session, lobby| {
                    if *lobby == code && let Some(connection) = connections.get(session) {
                        connection.tx.send(ServerMessage::Error(news.clone())).ok();
                    }
                    *lobby != code
                });
            }

            message = lobby_coordinator_rx.recv() => {
                let Some(message) = message else { break };
                match message {
                    LobbyCoordinatorMessage::SessionConnected { session_id, connection_id, connection_tx } => {
                        if let Some(previous) = connections.insert(session_id, Connection { id: connection_id, tx: connection_tx.clone() }) {
                            previous.tx.send(ServerMessage::Error(ErrorMessage::ConnectedElsewhere)).ok();
                        }
                        if let Some(code) = session_lobby.get(&session_id) {
                            send_to_lobby(&lobby_senders, code, LobbyEvent::SessionReconnected { session_id, connection_tx });
                        }
                    }
                    LobbyCoordinatorMessage::SessionDisconnected { session_id, connection_id } => {
                        if connections.get(&session_id).is_some_and(|current| current.id == connection_id) {
                            connections.remove(&session_id);
                            if let Some(code) = session_lobby.get(&session_id) {
                                send_to_lobby(&lobby_senders, code, LobbyEvent::SessionOffline(session_id));
                            }
                        }
                    }
                    LobbyCoordinatorMessage::ClientMessage { session_id, connection_id, message } => {
                        let Some(tx) = connections.get(&session_id).filter(|current| current.id == connection_id).map(|current| current.tx.clone()) else {
                            continue; // from a connection that has been replaced
                        };
                        let reply_error = |error| { tx.send(ServerMessage::Error(error)).ok(); };
                        match route(message) {
                            Route::Ping => { tx.send(ServerMessage::Pong).ok(); }
                            Route::Join(code) => {
                                match session_lobby.entry(session_id) {
                                    // (says which: a client asks before it offers to leave this one for that one)
                                    Entry::Occupied(_) => reply_error(if lobby_senders.contains_key(&code) {
                                        ErrorMessage::AlreadyInLobby
                                    } else {
                                        ErrorMessage::LobbyDoesNotExist
                                    }),
                                    Entry::Vacant(slot) => match lobby_senders.get(&code) {
                                        // (a lobby that is just closing no longer takes messages)
                                        Some(sender) if sender.send(LobbyEvent::SessionConnected { session_id, connection_tx: tx.clone() }).is_ok() => {
                                            slot.insert(code);
                                        }
                                        _ => reply_error(ErrorMessage::LobbyDoesNotExist),
                                    },
                                }
                            }
                            Route::Host => {
                                if session_lobby.contains_key(&session_id) {
                                    reply_error(ErrorMessage::AlreadyInLobby);
                                    continue;
                                }
                                let code = std::iter::repeat_with(LobbyCode::new)
                                    .find(|code| !lobby_senders.contains_key(code))
                                    .unwrap_or_default();
                                let lobby = Lobby::new(code.clone(), session_id, config.lobby());
                                let (lobby_tx, lobby_rx) = mpsc::unbounded_channel();
                                // queued before the task starts, so it is the lobby's first event
                                lobby_tx.send(LobbyEvent::SessionConnected { session_id, connection_tx: tx.clone() }).ok();
                                lobbies.spawn(code.clone(), lobby_task(lobby, lobby_rx, released_tx.clone()));
                                lobby_senders.insert(code.clone(), lobby_tx);
                                session_lobby.insert(session_id, code);
                            }
                            Route::Lobby(message) => match session_lobby.get(&session_id) {
                                Some(code) => send_to_lobby(&lobby_senders, code, LobbyEvent::Message { session_id, message }),
                                None => reply_error(ErrorMessage::NotInLobby),
                            },
                        }
                    }
                    LobbyCoordinatorMessage::PingMeasured { session_id, connection_id, ping } => {
                        if connections.get(&session_id).is_some_and(|current| current.id == connection_id)
                            && let Some(code) = session_lobby.get(&session_id)
                        {
                            send_to_lobby(&lobby_senders, code, LobbyEvent::PingMeasured { session_id, ping });
                        }
                    }
                    LobbyCoordinatorMessage::Report(report) => {
                        let asked = ask(lobby_senders.values(), LobbyEvent::Report);
                        let connections = connections.len();
                        // (nobody else waits for the answers)
                        tokio::spawn(async move {
                            report.send(CoordinatorReport { connections, lobbies: answers(asked).await }).ok();
                        });
                    }
                    LobbyCoordinatorMessage::ServerShutdown => {
                        let kept = match &config.kept {
                            Some(file) => keep_lobbies(file, lobby_senders.values()).await,
                            None => false,
                        };
                        let goodbye = if kept { ServerMessage::ServerRestarting } else { ServerMessage::ServerClosed };
                        for connection in connections.values() {
                            connection.tx.send(goodbye.clone()).ok();
                        }
                        break;
                    }
                }
            }
        }
    }
}

/// asks all lobbies the same, at once
fn ask<'a, T>(
    lobbies: impl Iterator<Item = &'a UnboundedSender<LobbyEvent>>,
    question: impl Fn(oneshot::Sender<T>) -> LobbyEvent,
) -> Vec<oneshot::Receiver<T>> {
    lobbies
        .map(|lobby| {
            let (tx, rx) = oneshot::channel();
            lobby.send(question(tx)).ok();
            rx
        })
        .collect()
}

/// what they say; those that do not answer are passed over
async fn answers<T>(asked: Vec<oneshot::Receiver<T>>) -> Vec<T> {
    let mut answers = Vec::new();
    for answer in asked {
        if let Ok(Ok(answer)) = timeout(ANSWER_WAIT, answer).await {
            answers.push(answer);
        }
    }
    answers
}

/// closes all lobbies and writes them down for the next server; false if that did not work
async fn keep_lobbies(
    file: &std::path::Path,
    lobbies: impl Iterator<Item = &UnboundedSender<LobbyEvent>>,
) -> bool {
    let kept: Vec<KeptLobby> = answers(ask(lobbies, LobbyEvent::ServerStops)).await;
    if kept.is_empty() {
        return true;
    }
    match keep::write(file, &kept, Utc::now()) {
        Ok(()) => {
            tracing::info!(lobbies = kept.len(), "kept for after the restart");
            true
        }
        Err(error) => {
            tracing::warn!(%error, file = %file.display(), "cannot keep the lobbies");
            false
        }
    }
}

enum Route {
    /// (answered by the connection itself; here only for completeness)
    Ping,
    Join(LobbyCode),
    Host,
    Lobby(LobbyMessage),
}

fn route(message: ClientMessage) -> Route {
    let host = |message| Route::Lobby(LobbyMessage::Host(message));
    match message {
        ClientMessage::Ping => Route::Ping,
        ClientMessage::JoinLobby(code) => Route::Join(code),
        ClientMessage::HostLobby => Route::Host,
        ClientMessage::LeaveLobby => Route::Lobby(LobbyMessage::LeaveLobby),
        ClientMessage::FetchLobbyInfo => Route::Lobby(LobbyMessage::FetchLobbyInfo),
        ClientMessage::SetName(name) => Route::Lobby(LobbyMessage::SetName(name)),
        ClientMessage::SetSkin(skin) => Route::Lobby(LobbyMessage::SetSkin(skin)),
        ClientMessage::ReportAnomaly { started_at, note } => {
            Route::Lobby(LobbyMessage::ReportAnomaly { started_at, note })
        }
        ClientMessage::SetSpectating(on) => Route::Lobby(LobbyMessage::SetSpectating(on)),
        ClientMessage::ResetRules => host(HostMessage::ResetRules),
        ClientMessage::SetRules(rules) => host(HostMessage::SetRules(rules)),
        ClientMessage::SetBotSkill(bot, skill) => host(HostMessage::SetBotSkill(bot, skill)),
        ClientMessage::SetAutopilot(level) => Route::Lobby(LobbyMessage::SetAutopilot(level)),
        ClientMessage::PerformAction(action) => Route::Lobby(LobbyMessage::PerformAction(action)),
        ClientMessage::StartMatch => host(HostMessage::StartMatch),
        ClientMessage::StartRound => host(HostMessage::StartRound),
        ClientMessage::TransferHost(player) => host(HostMessage::TransferHost(player)),
        ClientMessage::KickPlayer(player) => host(HostMessage::KickPlayer(player)),
        ClientMessage::SetSettings(settings) => host(HostMessage::SetSettings(settings)),
        ClientMessage::SetAutoStartPaused(paused) => host(HostMessage::SetAutoStartPaused(paused)),
        ClientMessage::CancelMatch => host(HostMessage::CancelMatch),
        ClientMessage::AddBot(skill) => host(HostMessage::AddBot(skill)),
        ClientMessage::AddNewRule => host(HostMessage::AddNewRule),
        ClientMessage::AddChosenRule { criteria, rule } => {
            host(HostMessage::AddChosenRule { criteria, rule })
        }
        ClientMessage::RemoveRule(id) => host(HostMessage::RemoveRule(id)),
    }
}
