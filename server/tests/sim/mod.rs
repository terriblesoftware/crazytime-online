//! Deterministic discrete-event simulator for a single lobby.
//!
//! Time only moves when the next timer fires, so whole matches run in milliseconds and every run
//! with the same seed is identical. After every event the card-conservation invariant is checked.

#![allow(dead_code)]

use chrono::{DateTime, TimeZone, Utc};
use crazytime_server::{
    ServerMessage, SessionId,
    card::TOTAL_CARDS,
    game::round::InputPlayerAction,
    games::Entry,
    lobby::{
        ConnectionTx, HostMessage, Lobby, LobbyConfig, LobbyEvent, LobbyMessage, LobbyStatus,
        PlayerId,
    },
    timers::{TimerCommand, TimerKey},
};
use std::collections::HashMap;
use tokio::sync::{
    mpsc::{self, UnboundedReceiver, UnboundedSender},
    oneshot,
};

pub struct Client {
    pub session: SessionId,
    rx: UnboundedReceiver<ServerMessage>,
    pub log: Vec<ServerMessage>,
}

pub struct Sim {
    pub lobby: Lobby,
    pub now: DateTime<Utc>,
    pending: Vec<(DateTime<Utc>, u64, TimerKey, u64)>,
    seq: u64,
    pub clients: HashMap<&'static str, Client>,
    pub status: LobbyStatus,
    pub events: u64,
}

impl Sim {
    /// a lobby whose host (client "host") is connected
    pub fn new(seed: u64) -> Self {
        Self::writing_games(seed, None)
    }

    /// the same, with every round written down
    pub fn writing_games(seed: u64, games: Option<UnboundedSender<Entry>>) -> Self {
        let host = SessionId::from_bytes([seed as u8; 32]);
        let lobby = Lobby::new(
            "TESTAB".parse_code(),
            host,
            LobbyConfig {
                bots: true,
                autopilot: true,
                seed: Some(seed),
                games,
            },
        );
        let mut sim = Self {
            lobby,
            now: Utc.with_ymd_and_hms(2026, 1, 1, 12, 0, 0).unwrap(),
            pending: Vec::new(),
            seq: 0,
            clients: HashMap::new(),
            status: LobbyStatus::Open,
            events: 0,
        };
        sim.connect_session("host", host);
        sim
    }

    fn connect_session(&mut self, name: &'static str, session: SessionId) {
        let connection_tx = self.new_client(name, session);
        self.handle(LobbyEvent::SessionConnected {
            session_id: session,
            connection_tx,
        });
    }

    fn new_client(&mut self, name: &'static str, session: SessionId) -> ConnectionTx {
        let (tx, rx) = mpsc::unbounded_channel();
        self.clients.insert(
            name,
            Client {
                session,
                rx,
                log: Vec::new(),
            },
        );
        tx
    }

    /// a new human joins
    pub fn join(&mut self, name: &'static str) {
        let mut bytes = [0u8; 32];
        for (i, b) in name.bytes().enumerate().take(32) {
            bytes[i] = b;
        }
        bytes[31] = 0xAA;
        self.connect_session(name, SessionId::from_bytes(bytes));
    }

    /// reconnect an existing client with a fresh channel
    pub fn reconnect(&mut self, name: &'static str) {
        let session = self.clients[name].session;
        let connection_tx = self.new_client(name, session);
        self.handle(LobbyEvent::SessionReconnected {
            session_id: session,
            connection_tx,
        });
    }

    pub fn disconnect(&mut self, name: &'static str) {
        let session = self.clients[name].session;
        self.handle(LobbyEvent::SessionOffline(session));
    }

    pub fn ping(&mut self, name: &str, ping: std::time::Duration) {
        let session_id = self.clients[name].session;
        self.handle(LobbyEvent::PingMeasured { session_id, ping });
    }

    /// how long until a bot acts, if one is about to
    pub fn pending_bot(&self) -> Option<std::time::Duration> {
        self.pending
            .iter()
            .filter(|(_, _, key, _)| matches!(key, TimerKey::Bot(_)))
            .map(|(due, ..)| (*due - self.now).to_std().unwrap_or_default())
            .min()
    }

    pub fn id(&self, name: &str) -> PlayerId {
        self.lobby
            .player_of(&self.clients[name].session)
            .expect("client is in the lobby")
    }

    pub fn send(&mut self, name: &'static str, message: LobbyMessage) {
        let session = self.clients[name].session;
        self.handle(LobbyEvent::Message {
            session_id: session,
            message,
        });
    }

    pub fn host(&mut self, message: HostMessage) {
        self.send("host", LobbyMessage::Host(message));
    }

    pub fn act(&mut self, name: &'static str, action: InputPlayerAction) {
        self.send(name, LobbyMessage::PerformAction(action));
    }

    fn handle(&mut self, event: LobbyEvent) {
        self.status = self.lobby.handle(self.now, event);
        self.events += 1;
        self.set_timers();
        self.lobby.drain_released_sessions();
        self.collect();
        self.check_invariants();
    }

    fn set_timers(&mut self) {
        for command in self.lobby.drain_timer_commands() {
            match command {
                TimerCommand::Set {
                    key,
                    delay,
                    generation,
                } => {
                    self.seq += 1;
                    self.pending.retain(|(_, _, k, _)| *k != key);
                    let due = crazytime_server::game::after(self.now, delay);
                    self.pending.push((due, self.seq, key, generation));
                }
                // superseded generations are ignored by the lobby itself
                TimerCommand::Cancel(key) => self.pending.retain(|(_, _, k, _)| *k != key),
            }
        }
    }

    /// The server is stopped and another one started, after what is kept has been through its file. Nobody
    /// is connected then.
    pub fn restart(&mut self, games: Option<UnboundedSender<Entry>>) {
        let (tx, mut rx) = oneshot::channel();
        self.handle(LobbyEvent::ServerStops(tx));
        assert_eq!(self.status, LobbyStatus::Closed);
        let kept = serde_json::to_string(&rx.try_recv().unwrap()).unwrap();
        self.now += chrono::Duration::seconds(5);
        self.pending.clear();
        self.status = LobbyStatus::Open;
        self.lobby = Lobby::reopened(
            self.now,
            serde_json::from_str(&kept).unwrap(),
            LobbyConfig {
                bots: true,
                autopilot: true,
                seed: Some(1),
                games,
            },
        );
        self.set_timers();
        self.check_invariants();
    }

    fn collect(&mut self) {
        for client in self.clients.values_mut() {
            while let Ok(message) = client.rx.try_recv() {
                client.log.push(message);
            }
        }
    }

    pub fn check_invariants(&self) {
        if let Some(current_match) = self.lobby.game().current_match.as_ref() {
            assert_eq!(
                current_match.total_cards(),
                TOTAL_CARDS,
                "cards were created or destroyed (event {})",
                self.events
            );
        }
    }

    /// fires the next due timer; false if none is pending
    pub fn step(&mut self) -> bool {
        let Some(index) = self
            .pending
            .iter()
            .enumerate()
            .min_by_key(|(_, (due, seq, _, _))| (*due, *seq))
            .map(|(i, _)| i)
        else {
            return false;
        };
        let (due, _, key, generation) = self.pending.swap_remove(index);
        self.now = self.now.max(due);
        self.handle(LobbyEvent::TimerFired { key, generation });
        true
    }

    /// fires the next pending timer with this key (skipping everything else)
    pub fn fire(&mut self, key: TimerKey) -> bool {
        let Some(index) = self.pending.iter().position(|(_, _, k, _)| *k == key) else {
            return false;
        };
        let (due, _, key, generation) = self.pending.swap_remove(index);
        self.now = self.now.max(due);
        self.handle(LobbyEvent::TimerFired { key, generation });
        true
    }

    pub fn has_timer(&self, key: TimerKey) -> bool {
        self.pending.iter().any(|(_, _, k, _)| *k == key)
    }

    pub fn run_until(&mut self, max_events: u64, mut done: impl FnMut(&Sim) -> bool) -> bool {
        let start = self.events;
        while !done(self) {
            if self.events - start > max_events || !self.step() {
                return false;
            }
        }
        true
    }

    pub fn log(&self, name: &str) -> &[ServerMessage] {
        &self.clients[name].log
    }

    pub fn clear_logs(&mut self) {
        for client in self.clients.values_mut() {
            client.log.clear();
        }
    }
}

trait ParseCode {
    fn parse_code(self) -> crazytime_server::lobby::LobbyCode;
}
impl ParseCode for &str {
    fn parse_code(self) -> crazytime_server::lobby::LobbyCode {
        serde_json::from_value(serde_json::Value::String(self.to_string())).unwrap()
    }
}
