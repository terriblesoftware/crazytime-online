//! A lobby is a deterministic state machine: `Lobby::handle(now, event)`.
//!
//! It never reads the clock, never spawns tasks and uses its own seeded RNG. Outgoing messages go
//! through [`LobbyBroadcaster`]; timers are requests in [`Timers`] that [`lobby_task`] (or a test
//! simulator) executes and feeds back as [`LobbyEvent::TimerFired`].

use crate::{
    ErrorMessage, ServerMessage, SessionId,
    bots::{self, BotLevel, BotPlan, BotPolicy, BotSkill, BotView},
    game::{
        GameInfo, GameState, LobbySettings, after,
        r#match::MatchState,
        round::{Expectation, InputPlayerAction},
    },
    games::{Entry, MatchEnd, Recorder, Report, Seat, fingerprint},
    keep::{KeptLobby, KeptMatch, KeptPlayer},
    rules::ChosenRule,
    timers::{TimerCommand, TimerKey, Timers},
};
use chrono::{DateTime, Utc};
use rand::{RngExt, SeedableRng, rngs::StdRng};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashMap},
    time::Duration,
};
use tokio::{
    select,
    sync::{
        mpsc::{UnboundedReceiver, UnboundedSender},
        oneshot,
    },
    time::sleep,
};
use tokio_util::task::JoinMap;
use ts_rs::TS;
use uuid::Uuid;

pub type ConnectionTx = UnboundedSender<ServerMessage>;

/// how long a disconnected player keeps their seat
pub const DISCONNECT_GRACE: Duration = Duration::from_secs(15);
/// how long everyone's seat is kept after a restart (a page in the background is slow to come back)
pub const RESTART_GRACE: Duration = Duration::from_secs(90);
/// and how long a running match waits at most for everyone to be back
pub const RESTART_WAIT: Duration = Duration::from_secs(20);
/// bots wait for the ping of the slowest player at the table, but no longer than this: one bad
/// connection does not make them sluggish for everyone
pub const MAX_BOT_LAG: Duration = Duration::from_millis(300);
pub const MAX_NAME_CHARS: usize = 20;

/// everything game logic needs from its surroundings for one event
pub struct Ctx<'a> {
    pub now: DateTime<Utc>,
    pub out: &'a LobbyBroadcaster,
    pub timers: &'a mut Timers,
    pub rng: &'a mut StdRng,
}

#[derive(Debug)]
pub enum LobbyEvent {
    /// a session joins the lobby (or its host connects for the first time)
    SessionConnected {
        session_id: SessionId,
        connection_tx: ConnectionTx,
    },
    /// a session that was here has a new connection. If its seat was given up meanwhile it is
    /// told so, not seated again: the coordinator is about to forget that it belongs here, and
    /// nobody could ever play or give up that new seat.
    SessionReconnected {
        session_id: SessionId,
        connection_tx: ConnectionTx,
    },
    /// the session's websocket dropped; it keeps its seat for `DISCONNECT_GRACE`
    SessionOffline(SessionId),
    /// how long a message takes to this session's client and back
    PingMeasured {
        session_id: SessionId,
        ping: Duration,
    },
    Message {
        session_id: SessionId,
        message: LobbyMessage,
    },
    TimerFired {
        key: TimerKey,
        generation: u64,
    },
    /// how things stand, for the admin's page
    Report(oneshot::Sender<LobbyReport>),
    /// the server stops: says what the next one needs to open this lobby again, and closes
    ServerStops(oneshot::Sender<KeptLobby>),
}

#[derive(Debug)]
pub enum LobbyMessage {
    LeaveLobby,
    FetchLobbyInfo,
    SetName(String),
    SetSkin(HandSkin),
    SetSpectating(bool),
    /// something about a round (known by when it started) seemed odd
    ReportAnomaly {
        started_at: DateTime<Utc>,
        note: String,
    },
    SetAutopilot(Option<BotLevel>),
    PerformAction(InputPlayerAction),
    Host(HostMessage),
}

#[derive(Debug)]
pub enum HostMessage {
    StartMatch,
    StartRound,
    AddNewRule,
    /// add a rule of this criteria and this effect (their English texts)
    AddChosenRule {
        criteria: String,
        rule: String,
    },
    RemoveRule(usize),
    /// remove every added rule (the two default rules stay)
    ResetRules,
    /// replace the added rules with these
    SetRules(Vec<ChosenRule>),
    TransferHost(PlayerId),
    KickPlayer(PlayerId),
    SetSettings(LobbySettings),
    SetAutoStartPaused(bool),
    CancelMatch,
    AddBot(BotSkill),
    /// change how well a bot plays
    SetBotSkill(PlayerId, BotSkill),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LobbyStatus {
    Open,
    /// no human players are left; the lobby task should end
    Closed,
}

#[derive(Debug, Clone, Default)]
pub struct LobbyConfig {
    /// allow `AddBot`
    pub bots: bool,
    /// allow `SetAutopilot` (dev servers only: with it anyone can have their seat played for them)
    pub autopilot: bool,
    /// fixed RNG seed for reproducible tests; random otherwise
    pub seed: Option<u64>,
    /// where every round played is written down, if it is
    pub games: Option<UnboundedSender<Entry>>,
}

#[derive(Debug)]
pub struct Lobby {
    code: LobbyCode,
    players: LobbyPlayers,
    broadcaster: LobbyBroadcaster,
    settings: LobbySettings,
    /// the table: settings, rules and the current match; lives as long as the lobby
    game: GameState,
    timers: Timers,
    rng: StdRng,
    bots_allowed: bool,
    autopilot_allowed: bool,
    /// sessions that stopped belonging to this lobby; the coordinator stops routing them here
    released_sessions: Vec<SessionId>,
    /// what each autopilot player intends to do when its think-timer fires, and when that is
    bot_plans: HashMap<PlayerId, (BotPlan, DateTime<Utc>)>,
    /// moves made this round when the bots last looked, to spot a fresh move
    bot_moves_seen: Option<usize>,
    /// opened again after a restart, and not everyone is back yet
    returning: bool,
}

impl Lobby {
    /// the host is seated immediately but counts as offline until their `SessionConnected`
    pub fn new(code: LobbyCode, host_session: SessionId, config: LobbyConfig) -> Self {
        let mut rng = config
            .seed
            .map_or_else(rand::make_rng::<StdRng>, StdRng::seed_from_u64);
        let settings = LobbySettings::default();
        let mut game = GameState::new(&settings, &mut rng);
        game.recorder = Recorder::new(config.games);
        Self {
            code,
            players: LobbyPlayers::new(host_session),
            broadcaster: LobbyBroadcaster::new(),
            settings,
            game,
            timers: Timers::default(),
            rng,
            bots_allowed: config.bots,
            autopilot_allowed: config.autopilot,
            released_sessions: Vec::new(),
            bot_plans: HashMap::new(),
            bot_moves_seen: None,
            returning: false,
        }
    }

    /// The lobby as the server before this one left it. Everybody has yet to come back; a match goes on
    /// when they have, or after a while without those who have not.
    pub fn reopened(now: DateTime<Utc>, kept: KeptLobby, config: LobbyConfig) -> Self {
        let mut lobby = Self::new(kept.code, SessionId::new(), config);
        lobby.returning = true;
        lobby.players = LobbyPlayers::reopened(kept.host, kept.next_id, kept.players);
        for (session, id) in &lobby.players.sessions {
            if lobby.players.is_human(id) {
                let key = TimerKey::Disconnect(*session);
                lobby.timers.set(key, RESTART_GRACE);
            }
        }
        // (what this version no longer knows or allows is left out)
        if kept.settings.validate().is_ok() {
            lobby.game.lobby_settings_updated(&kept.settings);
            lobby.settings = kept.settings;
        }
        for ChosenRule { criteria, rule } in &kept.rules {
            let added = lobby.game.rule_manager.add_chosen_rule(criteria, rule);
            if added.is_err() {
                tracing::warn!(criteria, rule, "a rule is no more, and was left out");
            }
        }
        lobby.game.auto_start_paused = kept.auto_start_paused;
        lobby.game.last_match_winner = kept.last_match_winner;
        lobby.game.matches_played = kept.matches_played;
        lobby.game.current_match = kept.current_match.and_then(|kept| {
            let resumed = MatchState::resume(kept.hands, kept.pool, kept.next_starter);
            let whole = resumed.total_cards() == crate::card::TOTAL_CARDS;
            let seated = resumed.players.get_player_vec();
            let known = seated.iter().all(|player| lobby.players.contains(player));
            (whole && known && seated.len() >= 3).then_some(resumed)
        });
        lobby.game.recorder.opened(now);
        if lobby.game.current_match.is_some() {
            lobby.write_match(now);
        }
        let (mut ctx, game, _) = lobby.ctx(now);
        game.go_on(&mut ctx, RESTART_WAIT, kept.match_scheduled);
        lobby
    }

    fn report(&self) -> LobbyReport {
        let game = &self.game;
        let people = self.players.players.values();
        let people = people.filter(|entry| entry.bot.is_none());
        let pings = self.players.pings().map(|(_, ping)| ping);
        LobbyReport {
            code: self.code.clone(),
            opened_at: game.recorder.opened_at(),
            people: people.clone().count(),
            people_online: people.filter(|entry| entry.online).count(),
            bots: self.players.autopilots().count(),
            rules: game.rule_manager.added().len(),
            matches_played: game.matches_played,
            in_match: game.current_match.is_some(),
            in_round: game.expectation().is_some(),
            last_move: game
                .last_lay
                .values()
                .chain(game.last_hit.values())
                .max()
                .copied(),
            slowest_ping_ms: pings
                .filter(|ping| !ping.is_zero())
                .max()
                .map(|ping| ping.as_millis()),
        }
    }

    /// what [`Lobby::reopened`] needs
    fn keep(&mut self, now: DateTime<Utc>) -> KeptLobby {
        let game = &mut self.game;
        let current_match = game.current_match.as_mut().map(|current_match| {
            let ended = MatchEnd::ServerStopped;
            current_match.undo_round();
            game.recorder
                .match_ended(now, ended, &current_match.players);
            KeptMatch {
                hands: current_match.players.hands(),
                pool: current_match.card_pool.cards(),
                next_starter: current_match.next_starter,
            }
        });
        KeptLobby {
            code: self.code.clone(),
            host: self.players.host,
            next_id: self.players.next_id,
            players: self.players.kept(),
            settings: self.settings.clone(),
            rules: game.rule_manager.added(),
            auto_start_paused: game.auto_start_paused,
            match_scheduled: game.next_match_at.is_some(),
            last_match_winner: game.last_match_winner,
            matches_played: game.matches_played,
            current_match,
        }
    }

    pub fn code(&self) -> &LobbyCode {
        &self.code
    }

    pub fn game(&self) -> &GameState {
        &self.game
    }

    pub fn host(&self) -> PlayerId {
        self.players.host
    }

    pub fn player_of(&self, session_id: &SessionId) -> Option<PlayerId> {
        self.players.by_session(session_id)
    }

    pub fn drain_timer_commands(&mut self) -> Vec<TimerCommand> {
        self.timers.drain_commands()
    }

    pub fn drain_released_sessions(&mut self) -> Vec<SessionId> {
        std::mem::take(&mut self.released_sessions)
    }

    /// let the server play for an existing player (dev/testing); `None` hands control back
    pub fn set_autopilot(&mut self, player: PlayerId, policy: Option<BotPolicy>) {
        self.players.set_autopilot(&player, policy);
    }

    pub fn handle(&mut self, now: DateTime<Utc>, event: LobbyEvent) -> LobbyStatus {
        // (nothing has happened at the table: the bots do not look at it again)
        let event = match event {
            LobbyEvent::PingMeasured { session_id, ping } => {
                self.players.set_ping(&session_id, ping);
                return LobbyStatus::Open;
            }
            LobbyEvent::Report(report) => {
                report.send(self.report()).ok();
                return LobbyStatus::Open;
            }
            event => event,
        };
        self.game.bots_playing = self.players.autopilots().next().is_some();
        self.game.recorder.opened(now);
        let status = match event {
            LobbyEvent::ServerStops(kept) => {
                kept.send(self.keep(now)).ok();
                LobbyStatus::Closed
            }
            LobbyEvent::SessionConnected {
                session_id,
                connection_tx,
            } => {
                self.session_connected(session_id, connection_tx);
                LobbyStatus::Open
            }
            LobbyEvent::SessionReconnected {
                session_id,
                connection_tx,
            } => {
                if self.players.by_session(&session_id).is_some() {
                    self.session_connected(session_id, connection_tx);
                } else {
                    connection_tx
                        .send(ServerMessage::Error(ErrorMessage::NotInLobby))
                        .ok();
                }
                LobbyStatus::Open
            }
            LobbyEvent::SessionOffline(session_id) => {
                self.session_offline(session_id);
                LobbyStatus::Open
            }
            LobbyEvent::PingMeasured { .. } | LobbyEvent::Report(_) => LobbyStatus::Open,
            LobbyEvent::Message {
                session_id,
                message,
            } => match self.players.by_session(&session_id) {
                Some(player_id) => self.handle_message(now, player_id, message),
                // the session already left (e.g. a message raced with a kick)
                None => LobbyStatus::Open,
            },
            LobbyEvent::TimerFired { key, generation } => {
                if self.timers.accept_fired(key, generation) {
                    self.handle_timer(now, key)
                } else {
                    LobbyStatus::Open
                }
            }
        };
        if status == LobbyStatus::Open {
            // everyone is back after a restart: on with it
            if self.returning && self.players.all_online() {
                self.returning = false;
                let (mut ctx, game, _) = self.ctx(now);
                game.schedule_round(&mut ctx);
            }
            self.drive_bots(now);
        }
        status
    }

    fn ctx(&mut self, now: DateTime<Utc>) -> (Ctx<'_>, &mut GameState, &LobbyPlayers) {
        (
            Ctx {
                now,
                out: &self.broadcaster,
                timers: &mut self.timers,
                rng: &mut self.rng,
            },
            &mut self.game,
            &self.players,
        )
    }

    fn reply_error(&self, player_id: &PlayerId, error: ErrorMessage) {
        self.broadcaster
            .send_to_player(player_id, ServerMessage::Error(error));
    }

    fn session_connected(&mut self, session_id: SessionId, connection_tx: ConnectionTx) {
        if let Some(player_id) = self.players.by_session(&session_id) {
            // reconnect (or the host's first connection)
            self.timers.cancel(TimerKey::Disconnect(session_id));
            self.broadcaster.add_player_tx(player_id, connection_tx);
            if self.players.set_online(&player_id, true) {
                self.broadcaster
                    .broadcast(ServerMessage::PlayerBackOnline(player_id));
            }
            self.send_snapshot(player_id);
            return;
        }
        if self.players.len() >= self.settings.max_players {
            connection_tx
                .send(ServerMessage::Error(ErrorMessage::LobbyFull))
                .ok();
            self.released_sessions.push(session_id);
            return;
        }
        let player_id = self.players.add(session_id, None);
        // existing players learn about the newcomer; the newcomer gets the full snapshot instead
        self.broadcaster
            .broadcast(ServerMessage::PlayerJoined(self.players.info(&player_id)));
        self.broadcaster.add_player_tx(player_id, connection_tx);
        self.send_snapshot(player_id);
    }

    fn session_offline(&mut self, session_id: SessionId) {
        let Some(player_id) = self.players.by_session(&session_id) else {
            return;
        };
        self.broadcaster.remove_player_tx(&player_id);
        self.players.set_online(&player_id, false);
        self.broadcaster
            .broadcast(ServerMessage::PlayerOffline(player_id));
        self.timers
            .set(TimerKey::Disconnect(session_id), DISCONNECT_GRACE);
    }

    fn remove_player(
        &mut self,
        now: DateTime<Utc>,
        player_id: PlayerId,
        reason: LeftLobbyReason,
    ) -> LobbyStatus {
        let Some(entry) = self.players.remove(&player_id) else {
            return LobbyStatus::Open;
        };
        self.broadcaster
            .send_to_player(&player_id, ServerMessage::LeftLobby(reason));
        self.broadcaster.remove_player_tx(&player_id);
        self.timers.cancel(TimerKey::Disconnect(entry.session));
        self.timers.cancel(TimerKey::Bot(player_id));
        self.bot_plans.remove(&player_id);
        self.released_sessions.push(entry.session);

        let Some(new_host) = self.players.oldest_human() else {
            return LobbyStatus::Closed;
        };
        self.broadcaster
            .broadcast(ServerMessage::PlayerLeft { player_id, reason });
        if self.players.host == player_id {
            self.players.host = new_host;
            self.broadcaster
                .broadcast(ServerMessage::HostChanged(new_host));
        }
        let (mut ctx, game, _) = self.ctx(now);
        game.handle_player_left(&mut ctx, &player_id);
        LobbyStatus::Open
    }

    fn handle_message(
        &mut self,
        now: DateTime<Utc>,
        player_id: PlayerId,
        message: LobbyMessage,
    ) -> LobbyStatus {
        match message {
            LobbyMessage::LeaveLobby => {
                return self.remove_player(now, player_id, LeftLobbyReason::Left);
            }
            LobbyMessage::FetchLobbyInfo => self.send_snapshot(player_id),
            LobbyMessage::SetSkin(skin) => match self.players.set_skin(&player_id, skin) {
                Ok(()) => self
                    .broadcaster
                    .broadcast(ServerMessage::PlayerSkinChanged { player_id, skin }),
                Err(error) => self.reply_error(&player_id, error),
            },
            LobbyMessage::SetName(name) => {
                if let Err(error) = self.players.rename(&player_id, &name) {
                    self.reply_error(&player_id, error);
                } else if let Some(name) = self.players.name(&player_id) {
                    self.broadcaster.broadcast(ServerMessage::PlayerRenamed {
                        player_id,
                        name: name.to_string(),
                    });
                }
            }
            LobbyMessage::ReportAnomaly { started_at, note } => {
                let report = Report::new(started_at, player_id, &note);
                self.game.recorder.report(report);
            }
            LobbyMessage::SetSpectating(spectating) => {
                if self.players.set_spectating(&player_id, spectating) {
                    self.broadcaster
                        .broadcast(ServerMessage::SpectatingChanged {
                            player_id,
                            spectating,
                        });
                    // a seat in the running match is given up, as if the player had left
                    if spectating {
                        let (mut ctx, game, _) = self.ctx(now);
                        game.handle_player_left(&mut ctx, &player_id);
                    }
                }
            }
            LobbyMessage::SetAutopilot(level) => {
                if self.autopilot_allowed {
                    self.set_autopilot(player_id, level.map(BotPolicy::even));
                    self.timers.cancel(TimerKey::Bot(player_id));
                    self.bot_plans.remove(&player_id);
                } else {
                    self.reply_error(&player_id, ErrorMessage::AutopilotDisabled);
                }
            }
            LobbyMessage::PerformAction(action) => {
                let (mut ctx, game, _) = self.ctx(now);
                game.handle_action(&mut ctx, player_id, action);
            }
            LobbyMessage::Host(host_message) => {
                if player_id != self.players.host {
                    self.reply_error(&player_id, ErrorMessage::InsufficientPermissions);
                } else if let Err(error) = self.handle_host_message(now, player_id, host_message) {
                    self.reply_error(&player_id, error);
                }
            }
        }
        LobbyStatus::Open
    }

    fn handle_host_message(
        &mut self,
        now: DateTime<Utc>,
        host: PlayerId,
        message: HostMessage,
    ) -> Result<(), ErrorMessage> {
        match message {
            HostMessage::StartMatch => {
                let (mut ctx, game, players) = self.ctx(now);
                game.start_match(&mut ctx, players.seat_order())?;
                self.write_match(now);
            }
            HostMessage::StartRound => {
                let (mut ctx, game, _) = self.ctx(now);
                game.start_round(&mut ctx)?;
            }
            HostMessage::AddNewRule => {
                let rule_info = self
                    .game
                    .rule_manager
                    .add_rule()
                    .map_err(|_| ErrorMessage::RulePoolExhausted)?;
                self.broadcaster
                    .broadcast(ServerMessage::RuleAdded(rule_info));
            }
            HostMessage::AddChosenRule { criteria, rule } => {
                let rule_info = self
                    .game
                    .rule_manager
                    .add_chosen_rule(&criteria, &rule)
                    .map_err(|_| ErrorMessage::RuleCardUnavailable)?;
                self.broadcaster
                    .broadcast(ServerMessage::RuleAdded(rule_info));
            }
            HostMessage::ResetRules => {
                let game = &mut self.game;
                let ids: Vec<usize> = game
                    .rule_manager
                    .active_rules_info()
                    .iter()
                    .map(|r| r.id)
                    .collect();
                for id in ids {
                    if game.rule_manager.remove_rule(&id) {
                        self.broadcaster.broadcast(ServerMessage::RuleRemoved(id));
                    }
                }
            }
            HostMessage::SetRules(rules) => {
                let manager = &mut self.game.rule_manager;
                manager
                    .set_added_rules(&rules)
                    .map_err(|_| ErrorMessage::RuleCardUnavailable)?;
                let all = manager.active_rules_info();
                self.broadcaster
                    .broadcast(ServerMessage::RulesReplaced(all));
            }
            HostMessage::RemoveRule(id) => {
                if !self.game.rule_manager.remove_rule(&id) {
                    return Err(ErrorMessage::UnknownRule);
                }
                self.broadcaster.broadcast(ServerMessage::RuleRemoved(id));
            }
            HostMessage::TransferHost(new_host) => {
                if new_host == host || !self.players.is_human(&new_host) {
                    return Err(ErrorMessage::UnknownPlayer);
                }
                self.players.host = new_host;
                self.broadcaster
                    .broadcast(ServerMessage::HostChanged(new_host));
            }
            HostMessage::KickPlayer(target) => {
                if target == host {
                    return Err(ErrorMessage::CannotKickSelf);
                }
                if !self.players.contains(&target) {
                    return Err(ErrorMessage::UnknownPlayer);
                }
                // the host stays, so the lobby cannot close here
                self.remove_player(now, target, LeftLobbyReason::KickedByHost);
            }
            HostMessage::SetSettings(settings) => {
                settings.validate().map_err(ErrorMessage::InvalidSettings)?;
                self.settings = settings.clone();
                self.broadcaster
                    .broadcast(ServerMessage::LobbySettingsUpdated(settings.clone()));
                if let Some(active) = self.game.lobby_settings_updated(&settings) {
                    self.broadcaster
                        .broadcast(ServerMessage::ActiveGameSettingsUpdated(active));
                }
            }
            HostMessage::SetAutoStartPaused(paused) => {
                let (mut ctx, game, _) = self.ctx(now);
                game.set_auto_start_paused(&mut ctx, paused);
            }
            HostMessage::CancelMatch => {
                let (mut ctx, game, _) = self.ctx(now);
                game.cancel_match(&mut ctx)?;
            }
            HostMessage::SetBotSkill(bot, skill) => {
                self.players.set_bot_skill(&bot, skill)?;
                self.broadcaster.broadcast(ServerMessage::BotSkillChanged {
                    player_id: bot,
                    skill,
                });
            }
            HostMessage::AddBot(skill) => {
                if !self.bots_allowed {
                    return Err(ErrorMessage::BotsDisabled);
                }
                if self.players.len() >= self.settings.max_players {
                    return Err(ErrorMessage::LobbyFull);
                }
                let session = SessionId::from_bytes(self.rng.random());
                let bot = self.players.add(session, Some(skill));
                self.broadcaster
                    .broadcast(ServerMessage::PlayerJoined(self.players.info(&bot)));
            }
        }
        Ok(())
    }

    fn handle_timer(&mut self, now: DateTime<Utc>, key: TimerKey) -> LobbyStatus {
        match key {
            TimerKey::Disconnect(session_id) => match self.players.by_session(&session_id) {
                Some(player_id) if !self.players.is_online(&player_id) => {
                    self.remove_player(now, player_id, LeftLobbyReason::Disconnected)
                }
                _ => LobbyStatus::Open,
            },
            TimerKey::Bot(player_id) => {
                self.bot_act(now, player_id);
                LobbyStatus::Open
            }
            TimerKey::ActionTimeout | TimerKey::AutoStartRound | TimerKey::AutoStartMatch => {
                let (mut ctx, game, players) = self.ctx(now);
                game.handle_timer(&mut ctx, key, players.seat_order());
                if key == TimerKey::AutoStartMatch && self.game.current_match.is_some() {
                    self.write_match(now);
                }
                LobbyStatus::Open
            }
        }
    }

    /// a match has just started: writes down who plays (its first round starts later)
    fn write_match(&mut self, now: DateTime<Utc>) {
        if self.game.recorder.is_on() {
            let seats = self.players.seats(self.game.recorder.lobby());
            self.game.recorder.match_started(now, seats);
        }
    }

    /// schedules a think-timer for every autopilot player that wants to act on the current table
    fn drive_bots(&mut self, now: DateTime<Utc>) {
        let game = &self.game;
        let Some(expectation) = game.expectation() else {
            self.bot_moves_seen = None;
            return;
        };
        let Some(current_match) = game.current_match.as_ref() else {
            return;
        };
        let moves = game.moves_this_round();
        let fresh_move = self.bot_moves_seen != Some(moves);
        self.bot_moves_seen = Some(moves);
        let autopilots: Vec<(PlayerId, BotPolicy)> = self
            .players
            .autopilots()
            .filter(|(id, _)| current_match.players.contains(id))
            .collect();
        let slowest_ping = self
            .players
            .pings()
            .filter(|(id, _)| current_match.players.contains(id))
            .map(|(_, ping)| ping.min(MAX_BOT_LAG))
            .max()
            .unwrap_or_default();
        for (bot, policy) in autopilots {
            // people see a card half their ping late, and their hand arrives half a ping late
            let lag = if policy.like_a_person() {
                slowest_ping
            } else {
                Duration::ZERO
            };
            let view = bot_view(game, &expectation, bot, fresh_move);
            if self.timers.is_active(TimerKey::Bot(bot)) {
                // still thinking: seeing others hit makes a waiting player hurry up
                if let Some((BotPlan::Respond, due)) = self.bot_plans.get(&bot)
                    && let Ok(remaining) = (*due - now).to_std()
                    && let Some(sooner) = bots::follow_sooner(
                        &view,
                        &policy,
                        remaining.saturating_sub(lag),
                        &mut self.rng,
                    )
                {
                    let sooner = sooner + lag;
                    self.bot_plans
                        .insert(bot, (BotPlan::Follow, after(now, sooner)));
                    self.timers.set(TimerKey::Bot(bot), sooner);
                }
                continue;
            }
            if let Some((delay, plan)) = bots::plan(&view, &policy, &mut self.rng) {
                let delay = delay + lag;
                self.bot_plans.insert(bot, (plan, after(now, delay)));
                self.timers.set(TimerKey::Bot(bot), delay);
            }
        }
    }

    fn bot_act(&mut self, now: DateTime<Utc>, bot: PlayerId) {
        let (Some(policy), Some((plan, _))) =
            (self.players.autopilot(&bot), self.bot_plans.remove(&bot))
        else {
            return;
        };
        let Some(expectation) = self.game.expectation() else {
            return;
        };
        let view = bot_view(&self.game, &expectation, bot, false);
        let Some(action) = bots::act(&view, &plan, &policy, &mut self.rng) else {
            return;
        };
        // laying again, or hitting again, sooner than the server allows: a little later then
        let wait = self.game.cooldown(&bot, &action, now);
        if wait > Duration::ZERO {
            self.bot_plans.insert(bot, (plan, after(now, wait)));
            self.timers.set(TimerKey::Bot(bot), wait);
            return;
        }
        let (mut ctx, game, _) = self.ctx(now);
        game.handle_action(&mut ctx, bot, action);
    }

    fn send_snapshot(&self, player_id: PlayerId) {
        self.broadcaster.send_to_player(
            &player_id,
            ServerMessage::ConnectedToLobby(Box::new(self.info(player_id))),
        );
    }

    fn info(&self, you: PlayerId) -> LobbyInfo {
        LobbyInfo {
            you,
            lobby_code: self.code.clone(),
            players: self.players.infos(),
            host: self.players.host,
            settings: self.settings.clone(),
            game: self.game.info(),
            takes_reports: self.game.recorder.is_on(),
        }
    }
}

/// what `bot` sees of the running round (call only while a round is on)
fn bot_view<'a>(
    game: &'a GameState,
    expectation: &'a Expectation,
    bot: PlayerId,
    fresh_move: bool,
) -> BotView<'a> {
    let players = game.current_match.as_ref().map(|m| &m.players);
    BotView {
        bot,
        expectation,
        hand_is_empty: players.is_none_or(|players| players.hand_len(&bot) == 0),
        active_rules: game.rule_manager.n_active_rules(),
        tempting: game.tempting_hits(),
        fresh_move,
        misbeliefs: game.misbeliefs(),
        last_said: game.last_said(),
        last_actor: game.last_actor(),
    }
}

/// Runs one lobby: feeds it events with the current time and executes its timer requests.
pub async fn lobby_task(
    mut lobby: Lobby,
    mut lobby_rx: UnboundedReceiver<LobbyEvent>,
    // tells the coordinator a session no longer belongs to this lobby
    released_tx: UnboundedSender<(SessionId, LobbyCode)>,
) {
    let mut timers: JoinMap<TimerKey, u64> = JoinMap::new();
    let mut status = LobbyStatus::Open;
    loop {
        // (first of all: a lobby opened again after a restart has timers from the start)
        for command in lobby.drain_timer_commands() {
            match command {
                TimerCommand::Set {
                    key,
                    delay,
                    generation,
                } => {
                    // replaces (and aborts) any running timer with the same key
                    timers.spawn(key, async move {
                        sleep(delay).await;
                        generation
                    });
                }
                TimerCommand::Cancel(key) => {
                    timers.abort(&key);
                }
            }
        }
        for session_id in lobby.drain_released_sessions() {
            released_tx.send((session_id, lobby.code().clone())).ok();
        }
        if status == LobbyStatus::Closed {
            break;
        }
        status = select! {
            Some((key, fired)) = timers.join_next(), if !timers.is_empty() => match fired {
                Ok(generation) => lobby.handle(Utc::now(), LobbyEvent::TimerFired { key, generation }),
                // aborted (superseded or cancelled)
                Err(_) => LobbyStatus::Open,
            },
            event = lobby_rx.recv() => match event {
                Some(event) => lobby.handle(Utc::now(), event),
                None => LobbyStatus::Closed,
            },
        };
    }
}

/// how a lobby stands, for the admin's page (no names: they are nobody else's business)
#[derive(Debug, Clone, Serialize)]
pub struct LobbyReport {
    code: LobbyCode,
    opened_at: Option<DateTime<Utc>>,
    people: usize,
    people_online: usize,
    bots: usize,
    /// added ones
    rules: usize,
    matches_played: usize,
    in_match: bool,
    in_round: bool,
    /// when a card was laid or a hand hit
    last_move: Option<DateTime<Utc>>,
    slowest_ping_ms: Option<u128>,
}

impl LobbyReport {
    pub fn opened_at(&self) -> Option<DateTime<Utc>> {
        self.opened_at
    }
}

/// the lobby snapshot, sent on (re)connect and on `FetchLobbyInfo`
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct LobbyInfo {
    you: PlayerId,
    lobby_code: LobbyCode,
    /// in join order; the first human is the longest-staying player
    players: Vec<LobbyPlayerInfo>,
    host: PlayerId,
    settings: LobbySettings,
    /// the table (always there): settings, rules and the current match
    game: GameInfo,
    /// rounds are written down, so players can report one that seems odd
    takes_reports: bool,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct LobbyPlayerInfo {
    id: PlayerId,
    name: String,
    online: bool,
    /// set for computer players
    bot: Option<BotSkill>,
    skin: HandSkin,
    /// watching: not dealt into matches
    spectating: bool,
}

/// skin tones a human can pick (the client has the palette)
pub const SKIN_TONES: u8 = 8;
/// the first few are natural ones
const NATURAL_TONES: u8 = 3;

/// how a player's hands look on the table; bots always have robot hands
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub enum HandSkin {
    Human {
        tone: u8,
        accessory: Option<HandAccessory>,
    },
    Robot,
}

/// something a human wears on both hands
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub enum HandAccessory {
    OvenMitt,
    BikerGlove,
    SkeletonGlove,
    MeltedWatch,
    Bandage,
    MoonGlove,
    HardShellGlove,
    CatPaw,
    GlassGlove,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[ts(export)]
pub enum LeftLobbyReason {
    Left,
    KickedByHost,
    Disconnected,
}

/// the public incremental id everyone in the lobby knows
#[derive(Debug, Clone, Copy, Eq, PartialEq, PartialOrd, Ord, Hash, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct PlayerId(usize);

impl std::fmt::Display for PlayerId {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "P{}", self.0)
    }
}

impl From<usize> for PlayerId {
    fn from(value: usize) -> Self {
        Self(value)
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Hash, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct LobbyCode(String);

impl LobbyCode {
    pub const ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    pub fn new() -> Self {
        let mut rng = rand::rng();
        Self(
            (0..6)
                .map(|_| Self::ALPHABET[rng.random_range(0..Self::ALPHABET.len())] as char)
                .collect(),
        )
    }
}

impl Default for LobbyCode {
    fn default() -> Self {
        Self::new()
    }
}

/// a bot's default name, "Bot #n" (any case, any spacing): only bots are called that, so a
/// person cannot pass for one
fn is_bot_name(name: &str) -> bool {
    let lower = name.to_lowercase();
    lower
        .strip_prefix("bot")
        .map(str::trim_start)
        .and_then(|rest| rest.strip_prefix('#'))
        .map(str::trim_start)
        .is_some_and(|number| !number.is_empty() && number.chars().all(|c| c.is_ascii_digit()))
}

/// connections of the online players
#[derive(Debug, Default)]
pub struct LobbyBroadcaster {
    player_tx: HashMap<PlayerId, ConnectionTx>,
}

impl LobbyBroadcaster {
    pub fn new() -> Self {
        Self::default()
    }

    /// no-op if the player is offline (or a bot)
    pub fn send_to_player(&self, player_id: &PlayerId, message: ServerMessage) {
        if let Some(tx) = self.player_tx.get(player_id) {
            tx.send(message).ok();
        }
    }

    /// sends to every online player
    pub fn broadcast(&self, message: ServerMessage) {
        for tx in self.player_tx.values() {
            tx.send(message.clone()).ok();
        }
    }

    pub fn remove_player_tx(&mut self, player_id: &PlayerId) {
        self.player_tx.remove(player_id);
    }

    pub fn add_player_tx(&mut self, player_id: PlayerId, connection_tx: ConnectionTx) {
        self.player_tx.insert(player_id, connection_tx);
    }
}

#[derive(Debug)]
struct LobbyPlayer {
    session: SessionId,
    name: String,
    skin: HandSkin,
    online: bool,
    /// the latest measured (zero until then, and for bots)
    ping: Duration,
    bot: Option<BotSkill>,
    /// watching: not dealt into matches (see `SetSpectating`)
    spectating: bool,
    /// set for bots, and for humans whose seat the server plays (dev/testing)
    autopilot: Option<BotPolicy>,
}

#[derive(Debug)]
pub struct LobbyPlayers {
    host: PlayerId,
    next_id: usize,
    /// ordered by id = join order
    players: BTreeMap<PlayerId, LobbyPlayer>,
    sessions: HashMap<SessionId, PlayerId>,
}

impl LobbyPlayers {
    fn new(host_session: SessionId) -> Self {
        let mut players = Self {
            host: PlayerId(0),
            next_id: 0,
            players: BTreeMap::new(),
            sessions: HashMap::new(),
        };
        let host = players.add(host_session, None);
        players.set_online(&host, false);
        players
    }

    /// as they were before a restart; the people among them have yet to come back
    fn reopened(host: PlayerId, next_id: usize, kept: Vec<KeptPlayer>) -> Self {
        let sessions = kept.iter().map(|player| (player.session, player.id));
        Self {
            host,
            next_id,
            sessions: sessions.collect(),
            players: kept
                .into_iter()
                .map(|player| {
                    let entry = LobbyPlayer {
                        session: player.session,
                        name: player.name,
                        skin: player.skin,
                        online: player.bot.is_some(),
                        ping: Duration::ZERO,
                        bot: player.bot,
                        spectating: player.spectating,
                        autopilot: player.bot.map(BotPolicy::new),
                    };
                    (player.id, entry)
                })
                .collect(),
        }
    }

    fn kept(&self) -> Vec<KeptPlayer> {
        self.players
            .iter()
            .map(|(id, entry)| KeptPlayer {
                id: *id,
                session: entry.session,
                name: entry.name.clone(),
                skin: entry.skin,
                bot: entry.bot,
                spectating: entry.spectating,
            })
            .collect()
    }

    fn all_online(&self) -> bool {
        self.players.values().all(|entry| entry.online)
    }

    pub fn len(&self) -> usize {
        self.players.len()
    }

    pub fn is_empty(&self) -> bool {
        self.players.is_empty()
    }

    /// adds a human (`bot == None`) or a bot; humans start online, they are connecting right now
    fn add(&mut self, session: SessionId, bot: Option<BotSkill>) -> PlayerId {
        let id = PlayerId(self.next_id);
        self.next_id += 1;
        let name = self.default_name(bot.is_some());
        self.players.insert(
            id,
            LobbyPlayer {
                session,
                name,
                skin: match bot {
                    Some(_) => HandSkin::Robot,
                    // newcomers get different ones, so hands are easier to tell apart
                    None => HandSkin::Human {
                        tone: ((id.0 + 1) % NATURAL_TONES as usize) as u8,
                        accessory: None,
                    },
                },
                online: true,
                ping: Duration::ZERO,
                bot,
                spectating: false,
                autopilot: bot.map(BotPolicy::new),
            },
        );
        self.sessions.insert(session, id);
        id
    }

    fn remove(&mut self, id: &PlayerId) -> Option<LobbyPlayer> {
        let entry = self.players.remove(id)?;
        self.sessions.remove(&entry.session);
        Some(entry)
    }

    /// "Player #n" for people and "Bot #n" for bots, each counted on its own: the lowest number
    /// of its kind nobody here has (so a leaver's number is used again)
    fn default_name(&self, bot: bool) -> String {
        let kind = if bot { "Bot" } else { "Player" };
        (1..)
            .map(|n| format!("{kind} #{n}"))
            .find(|name| !self.name_taken(name, None))
            .unwrap_or_default()
    }

    fn name_taken(&self, name: &str, except: Option<&PlayerId>) -> bool {
        let wanted = name.to_lowercase();
        self.players
            .iter()
            .any(|(id, entry)| Some(id) != except && entry.name.to_lowercase() == wanted)
    }

    fn rename(&mut self, id: &PlayerId, name: &str) -> Result<(), ErrorMessage> {
        let name = name.trim();
        let length = name.chars().count();
        if length == 0 || length > MAX_NAME_CHARS || name.chars().any(char::is_control) {
            return Err(ErrorMessage::InvalidName);
        }
        if is_bot_name(name) {
            return Err(ErrorMessage::NameReserved);
        }
        if self.name_taken(name, Some(id)) {
            return Err(ErrorMessage::NameTaken);
        }
        let entry = self
            .players
            .get_mut(id)
            .ok_or(ErrorMessage::UnknownPlayer)?;
        entry.name = name.to_string();
        Ok(())
    }

    fn set_bot_skill(&mut self, id: &PlayerId, skill: BotSkill) -> Result<(), ErrorMessage> {
        let entry = self
            .players
            .get_mut(id)
            .filter(|entry| entry.bot.is_some())
            .ok_or(ErrorMessage::UnknownPlayer)?;
        entry.bot = Some(skill);
        entry.autopilot = Some(BotPolicy::new(skill));
        Ok(())
    }

    /// humans pick a skin tone and an accessory; robot hands are for bots only
    fn set_skin(&mut self, id: &PlayerId, skin: HandSkin) -> Result<(), ErrorMessage> {
        let entry = self
            .players
            .get_mut(id)
            .ok_or(ErrorMessage::UnknownPlayer)?;
        match skin {
            HandSkin::Human { tone, .. } if entry.bot.is_none() && tone < SKIN_TONES => {
                entry.skin = skin;
                Ok(())
            }
            _ => Err(ErrorMessage::InvalidSkin),
        }
    }

    fn name(&self, id: &PlayerId) -> Option<&str> {
        self.players.get(id).map(|entry| entry.name.as_str())
    }

    pub fn by_session(&self, session: &SessionId) -> Option<PlayerId> {
        self.sessions.get(session).copied()
    }

    fn is_human(&self, id: &PlayerId) -> bool {
        self.players
            .get(id)
            .is_some_and(|entry| entry.bot.is_none())
    }

    fn contains(&self, id: &PlayerId) -> bool {
        self.players.contains_key(id)
    }

    /// returns true if it changed
    fn set_online(&mut self, id: &PlayerId, online: bool) -> bool {
        match self.players.get_mut(id) {
            Some(entry) if entry.online != online => {
                entry.online = online;
                true
            }
            _ => false,
        }
    }

    fn set_ping(&mut self, session: &SessionId, ping: Duration) {
        if let Some(id) = self.by_session(session)
            && let Some(entry) = self.players.get_mut(&id)
        {
            entry.ping = ping;
        }
    }

    /// everyone who is here, with their ping
    fn pings(&self) -> impl Iterator<Item = (PlayerId, Duration)> + '_ {
        self.players
            .iter()
            .filter(|(_, entry)| entry.online)
            .map(|(id, entry)| (*id, entry.ping))
    }

    fn set_autopilot(&mut self, id: &PlayerId, policy: Option<BotPolicy>) {
        if let Some(entry) = self.players.get_mut(id) {
            entry.autopilot = policy;
        }
    }

    fn is_online(&self, id: &PlayerId) -> bool {
        self.players.get(id).is_some_and(|entry| entry.online)
    }

    /// the longest-staying human, who becomes host when the host leaves
    fn oldest_human(&self) -> Option<PlayerId> {
        self.players
            .iter()
            .find(|(_, entry)| entry.bot.is_none())
            .map(|(id, _)| *id)
    }

    /// match seating: join order, without the spectators
    pub fn seat_order(&self) -> Vec<PlayerId> {
        self.players
            .iter()
            .filter(|(_, entry)| !entry.spectating)
            .map(|(id, _)| *id)
            .collect()
    }

    /// everyone in `seat_order`, for the log
    fn seats(&self, lobby: Uuid) -> Vec<Seat> {
        let playing = self.players.iter().filter(|(_, entry)| !entry.spectating);
        playing
            .map(|(id, entry)| Seat {
                player: *id,
                name: entry.name.clone(),
                skin: entry.skin,
                bot: entry.bot,
                fingerprint: (entry.bot.is_none()).then(|| fingerprint(&entry.session, lobby)),
            })
            .collect()
    }

    /// a human starts or stops watching; returns true if it changed
    fn set_spectating(&mut self, id: &PlayerId, spectating: bool) -> bool {
        match self.players.get_mut(id) {
            Some(entry) if entry.bot.is_none() && entry.spectating != spectating => {
                entry.spectating = spectating;
                true
            }
            _ => false,
        }
    }

    fn autopilots(&self) -> impl Iterator<Item = (PlayerId, BotPolicy)> + '_ {
        self.players
            .iter()
            .filter_map(|(id, entry)| entry.autopilot.map(|policy| (*id, policy)))
    }

    fn autopilot(&self, id: &PlayerId) -> Option<BotPolicy> {
        self.players.get(id).and_then(|entry| entry.autopilot)
    }

    fn info(&self, id: &PlayerId) -> LobbyPlayerInfo {
        let entry = self.players.get(id);
        LobbyPlayerInfo {
            id: *id,
            name: entry.map(|entry| entry.name.clone()).unwrap_or_default(),
            online: entry.is_some_and(|entry| entry.online),
            bot: entry.and_then(|entry| entry.bot),
            skin: entry.map_or(HandSkin::Robot, |entry| entry.skin),
            spectating: entry.is_some_and(|entry| entry.spectating),
        }
    }

    fn infos(&self) -> Vec<LobbyPlayerInfo> {
        self.players.keys().map(|id| self.info(id)).collect()
    }
}
