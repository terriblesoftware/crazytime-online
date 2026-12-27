use std::collections::HashMap;
use ts_rs::TS;

use chrono::{DateTime, Duration, Utc};
use rand::Rng;
use replace_with::replace_with_or_abort;
use serde::{Deserialize, Serialize};

use crate::{
    ErrorMessage, ServerMessage,
    card::{Card, ClockType, Time},
    game::{
        r#match::{
            MatchInfo, MatchPlayers, MatchState, MatchTerminationType, NotEnoughCards, RoundOutcome,
        },
        round::{
            ActionChain, ActionChainMoves, Count, Course, ErrorContext, Expectation,
            ExpectedAction, HitType, InputPlayerAction, InputPlayerMove, Misbelief, MisbeliefKind,
            PlayerAction, PlayerActionType, PlayerMove, RevealedStacks, RoundState,
            RoundTerminationType, RuleActivation, RuleCause,
        },
    },
    games::{MatchEnd, Recorder, What},
    lobby::{Ctx, PlayerId},
    rules::{Activation, RuleCards, RuleEffect, RuleInfo, RuleManager},
    timers::TimerKey,
};

pub mod r#match;
pub mod round;

/// `now + delay`, saturating instead of panicking on absurd delays
pub fn after(now: DateTime<Utc>, delay: std::time::Duration) -> DateTime<Utc> {
    Duration::from_std(delay)
        .ok()
        .and_then(|delay| now.checked_add_signed(delay))
        .unwrap_or(DateTime::<Utc>::MAX_UTC)
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct LobbySettings {
    /// the max number of players for a lobby
    pub max_players: usize,

    /// the time a player is allowed to execute a correct action, if not another player had intervened with
    /// and error. For example if you make a correct move in your turn, but almost just slightly before
    /// you, some other player moved out of their turn or hit in the middle, and since you made your move
    /// after their error you will have made an even bigger error by moving after their error and not reporting
    /// it. same if it was a hit pile and they made the wrong hit type but you obviously didnt notice in time.
    /// This is not intended behavior, and therefore this duration exists for the judging algorithm to determine
    /// if you made an error in your "correct" move or not, based on how much time passed since the error occured.
    /// If your move would've been incorrect even if that other error didn't happen, this doesn't apply and you'll
    /// still be judged to have made the biggest error.
    #[serde(with = "crate::wire::time_delta_ms")]
    #[ts(type = "number")]
    pub expected_error_reaction_time: Duration,

    /// if you report an error correctly, how many cards will you get rid of from your pile
    pub cards_removed_at_correct_error_report: usize,

    /// how many of the revealed cards you will pick up if you lose the round
    pub max_cards_picked_up_when_losing: MaxCardsPickedUpWhenLosing,

    /// how many cards each player is dealt when a match starts (not a limit on how many they may
    /// hold later). The deck is always split evenly (everyone gets `deck / players`, the remainder
    /// stays in the table pool); a number deals that many instead, at most the even share. `None`
    /// deals the whole deck.
    pub n_cards_per_player: Option<usize>,

    /// how long an action should take before the player loses on timeout (the first one of a round
    /// may take as long as it likes)
    #[serde(with = "crate::wire::duration_ms")]
    #[ts(type = "number")]
    pub action_timeout_rate: std::time::Duration,

    /// the time after a match ends to auto start the next match
    #[serde(with = "crate::wire::duration_ms_opt")]
    #[ts(type = "number | null")]
    pub auto_start_match: Option<std::time::Duration>,

    /// the time after a round ends to auto start the next round
    #[serde(with = "crate::wire::duration_ms_opt")]
    #[ts(type = "number | null")]
    pub auto_start_round: Option<std::time::Duration>,

    /// whether the players' screens keep a log of everything said, laid and hit (off for playing
    /// competitively: nobody can look back). Play itself does not depend on it.
    #[serde(default = "on")]
    pub match_log: bool,
}

fn on() -> bool {
    true
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub enum MaxCardsPickedUpWhenLosing {
    Finite(usize),
    Unlimited,
}

impl Default for LobbySettings {
    fn default() -> Self {
        Self {
            max_players: 10,
            expected_error_reaction_time: Duration::seconds(2),
            cards_removed_at_correct_error_report: 0,
            max_cards_picked_up_when_losing: MaxCardsPickedUpWhenLosing::Finite(5),
            n_cards_per_player: None,
            action_timeout_rate: std::time::Duration::from_secs(10),
            // off by default: the host starts matches, so people can be invited first
            auto_start_match: None,
            auto_start_round: Some(std::time::Duration::from_secs(3)),
            match_log: true,
        }
    }
}

/// game settings within a game
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ActiveGameSettings {
    /// See [`LobbySettings.expected_error_reaction_time`]
    #[serde(with = "crate::wire::time_delta_ms")]
    #[ts(type = "number")]
    pub expected_error_reaction_time: Duration,
    /// See [`LobbySettings.cards_removed_at_correct_error_report`]
    pub cards_removed_at_correct_error_report: usize,
    /// See [`LobbySettings.max_cards_picked_up_when_losing`]
    pub max_cards_picked_up_when_losing: MaxCardsPickedUpWhenLosing,
    /// See [`LobbySettings.n_cards_per_player`]
    pub n_cards_per_player: Option<usize>,
    /// See [`LobbySettings.action_timeout_rate`]
    #[serde(with = "crate::wire::duration_ms")]
    #[ts(type = "number")]
    pub action_timeout_rate: std::time::Duration,
    /// See [`LobbySettings.auto_start_match`]
    #[serde(with = "crate::wire::duration_ms_opt")]
    #[ts(type = "number | null")]
    pub auto_start_match: Option<std::time::Duration>,
    /// See [`LobbySettings.auto_start_round`]
    #[serde(with = "crate::wire::duration_ms_opt")]
    #[ts(type = "number | null")]
    pub auto_start_round: Option<std::time::Duration>,
}

impl ActiveGameSettings {
    /// returns true if it was updated
    pub fn update(&mut self, new_settings: &LobbySettings) -> bool {
        let new_settings = Self::from(new_settings);
        let modified = *self != new_settings;
        *self = new_settings;
        modified
    }
}

impl From<&LobbySettings> for ActiveGameSettings {
    fn from(value: &LobbySettings) -> Self {
        Self {
            expected_error_reaction_time: value.expected_error_reaction_time,
            cards_removed_at_correct_error_report: value.cards_removed_at_correct_error_report,
            max_cards_picked_up_when_losing: value.max_cards_picked_up_when_losing,
            n_cards_per_player: value.n_cards_per_player,
            action_timeout_rate: value.action_timeout_rate,
            auto_start_match: value.auto_start_match,
            auto_start_round: value.auto_start_round,
        }
    }
}

impl LobbySettings {
    /// rejects settings that would break the game; the message is shown to the host
    pub fn validate(&self) -> Result<(), String> {
        const MAX_DURATION: std::time::Duration = std::time::Duration::from_secs(600);
        if !(3..=64).contains(&self.max_players) {
            return Err("max players must be between 3 and 64".into());
        }
        if self
            .n_cards_per_player
            .is_some_and(|n| !(1..=crate::card::TOTAL_CARDS).contains(&n))
        {
            return Err(format!(
                "cards per player must be between 1 and {}",
                crate::card::TOTAL_CARDS
            ));
        }
        if self.cards_removed_at_correct_error_report > crate::card::TOTAL_CARDS {
            return Err("cards removed after a correct report is too high".into());
        }
        if self.expected_error_reaction_time < Duration::zero()
            || self.expected_error_reaction_time > Duration::seconds(10)
        {
            return Err("error reaction time must be between 0 and 10 seconds".into());
        }
        if self.action_timeout_rate < std::time::Duration::from_secs(1)
            || self.action_timeout_rate > MAX_DURATION
        {
            return Err("action timeout must be between 1 second and 10 minutes".into());
        }
        if [self.auto_start_match, self.auto_start_round]
            .into_iter()
            .flatten()
            .any(|delay| delay > MAX_DURATION)
        {
            return Err("auto-start delays must be at most 10 minutes".into());
        }
        Ok(())
    }
}

/// a player may lay at most one card per this interval (stops spam and accidental double lays)
pub const MIN_LAY_INTERVAL: std::time::Duration = std::time::Duration::from_secs(1);
/// a player may hit at most once per this interval (stops accidental double hits)
pub const MIN_HIT_INTERVAL: std::time::Duration = std::time::Duration::from_secs(1);

#[derive(Debug)]
pub struct GameState {
    pub settings: ActiveGameSettings,
    /// when each player last laid a card (across rounds), for `MIN_LAY_INTERVAL`
    pub last_lay: HashMap<PlayerId, DateTime<Utc>>,
    /// when each player last hit (across rounds), for `MIN_HIT_INTERVAL`
    pub last_hit: HashMap<PlayerId, DateTime<Utc>>,
    pub current_match: Option<MatchState>,
    pub last_match_winner: Option<PlayerId>,
    pub matches_played: usize,
    pub rule_manager: RuleManager,
    /// the host holds automatic round/match starts while this is set
    pub auto_start_paused: bool,
    /// set while an automatic match start is pending
    pub next_match_at: Option<DateTime<Utc>>,
    /// someone at the table is played by the server (a bot or an autopilot): work out what a
    /// confused player might believe after each move (a cost only bots need)
    pub bots_playing: bool,
    /// writes every round down
    pub recorder: Recorder,
}

impl GameState {
    pub fn new(settings: &LobbySettings, rng: &mut impl Rng) -> Self {
        Self {
            settings: ActiveGameSettings::from(settings),
            last_lay: HashMap::new(),
            last_hit: HashMap::new(),
            current_match: None,
            last_match_winner: None,
            matches_played: 0,
            rule_manager: RuleManager::new(rng),
            auto_start_paused: false,
            next_match_at: None,
            bots_playing: false,
            recorder: Recorder::default(),
        }
    }

    pub fn info(&self) -> GameInfo {
        GameInfo {
            settings: self.settings.clone(),
            current_match: self.current_match.as_ref().map(MatchState::info),
            last_match_winner: self.last_match_winner,
            active_rules: self.rule_manager.active_rules_info(),
            rule_cards: self.rule_manager.cards().clone(),
            auto_start_paused: self.auto_start_paused,
            next_match_at: self.next_match_at,
        }
    }

    /// deals a new match to `seat_order` (lobby order) and schedules its first round
    pub fn start_match(
        &mut self,
        ctx: &mut Ctx,
        seat_order: Vec<PlayerId>,
    ) -> Result<(), ErrorMessage> {
        if self.current_match.is_some() {
            return Err(ErrorMessage::AlreadyInMatch);
        }
        if seat_order.len() < 3 {
            return Err(ErrorMessage::TooFewPlayers);
        }
        let mut new_match =
            MatchState::new(seat_order, self.settings.n_cards_per_player, &mut *ctx.rng)
                .map_err(|NotEnoughCards| ErrorMessage::NotEnoughCards)?;
        // the previous match winner starts; otherwise a random player
        new_match.next_starter = self.last_match_winner;
        ctx.timers.cancel(TimerKey::AutoStartMatch);
        self.next_match_at = None;
        ctx.out
            .broadcast(ServerMessage::MatchStarted(new_match.info()));
        self.current_match = Some(new_match);
        self.schedule_round(ctx);
        Ok(())
    }

    pub fn start_round(&mut self, ctx: &mut Ctx) -> Result<(), ErrorMessage> {
        let Some(current_match) = self.current_match.as_mut() else {
            return Err(ErrorMessage::NotInMatch);
        };
        if current_match.current_round.is_some() {
            return Err(ErrorMessage::AlreadyInRound);
        }
        let Some(starter) = current_match.take_starter(&mut *ctx.rng) else {
            return Err(ErrorMessage::TooFewPlayers);
        };
        ctx.timers.cancel(TimerKey::AutoStartRound);
        current_match.next_round_at = None;
        self.recorder.start(
            ctx.now,
            starter,
            current_match,
            self.last_match_winner,
            &self.settings,
            &self.rule_manager,
        );
        let round = RoundState::new(starter, ctx.now);
        ctx.out.broadcast(ServerMessage::RoundStarted(round.info()));
        // (nobody is timed yet: the clock starts with the first action)
        current_match.current_round = Some(round);
        Ok(())
    }

    pub fn cancel_match(&mut self, ctx: &mut Ctx) -> Result<(), ErrorMessage> {
        let Some(cancelled) = self.current_match.take() else {
            return Err(ErrorMessage::NotInMatch);
        };
        self.recorder
            .match_ended(ctx.now, MatchEnd::Cancelled, &cancelled.players);
        for key in [TimerKey::ActionTimeout, TimerKey::AutoStartRound] {
            ctx.timers.cancel(key);
        }
        ctx.out.broadcast(ServerMessage::MatchEnded(
            MatchTerminationType::MatchCancelled,
        ));
        Ok(())
    }

    pub fn set_auto_start_paused(&mut self, ctx: &mut Ctx, paused: bool) {
        if self.auto_start_paused == paused {
            return;
        }
        self.auto_start_paused = paused;
        ctx.out
            .broadcast(ServerMessage::AutoStartPausedChanged(paused));
        if paused {
            ctx.timers.cancel(TimerKey::AutoStartRound);
            ctx.timers.cancel(TimerKey::AutoStartMatch);
            self.next_match_at = None;
            if let Some(current_match) = self.current_match.as_mut() {
                current_match.next_round_at = None;
            }
        } else if self.current_match.is_some() {
            self.schedule_round(ctx);
        } else {
            self.schedule_match(ctx);
        }
    }

    /// starts the auto-start-round countdown, if enabled and not paused
    pub fn schedule_round(&mut self, ctx: &mut Ctx) {
        if let Some(delay) = self.settings.auto_start_round {
            self.schedule_round_in(ctx, delay);
        }
    }

    fn schedule_round_in(&mut self, ctx: &mut Ctx, delay: std::time::Duration) {
        let Some(current_match) = self.current_match.as_mut() else {
            return;
        };
        if self.auto_start_paused || current_match.current_round.is_some() {
            return;
        }
        let starts_at = after(ctx.now, delay);
        current_match.next_round_at = Some(starts_at);
        ctx.timers.set(TimerKey::AutoStartRound, delay);
        ctx.out
            .broadcast(ServerMessage::RoundScheduled { starts_at });
    }

    /// after a restart: what starts by itself does so `within` this time, however many are back by then
    pub fn go_on(&mut self, ctx: &mut Ctx, within: std::time::Duration, match_scheduled: bool) {
        if self.settings.auto_start_round.is_some() {
            self.schedule_round_in(ctx, within);
        }
        if match_scheduled {
            self.schedule_match(ctx);
        }
    }

    /// starts the auto-start-match countdown, if enabled and not paused
    fn schedule_match(&mut self, ctx: &mut Ctx) {
        let Some(delay) = self.settings.auto_start_match else {
            return;
        };
        if self.auto_start_paused || self.current_match.is_some() {
            return;
        }
        let starts_at = after(ctx.now, delay);
        self.next_match_at = Some(starts_at);
        ctx.timers.set(TimerKey::AutoStartMatch, delay);
        ctx.out
            .broadcast(ServerMessage::MatchScheduled { starts_at });
    }

    /// `seat_order` is used if the timer starts a new match
    pub fn handle_timer(&mut self, ctx: &mut Ctx, key: TimerKey, seat_order: Vec<PlayerId>) {
        match key {
            TimerKey::ActionTimeout => {
                let Some(current_match) = self.current_match.as_ref() else {
                    return;
                };
                let Some(round) = current_match.current_round.as_ref() else {
                    return;
                };
                let expected = round.action_chain.expectation(&current_match.players);
                let losers = match &expected {
                    Expectation::Move { players, .. } | Expectation::Hit { players, .. } => {
                        players.clone()
                    }
                    // nobody reported the error: everyone was wrong
                    Expectation::Report => current_match.players.get_player_vec().clone(),
                };
                let expected = expected.into();
                let unreported = round.action_chain.errors().to_vec();
                self.recorder
                    .event(ctx.now, What::TimeUp, &self.settings, &self.rule_manager);
                self.finish_round(
                    ctx,
                    RoundTerminationType::Timeout {
                        losers,
                        expected,
                        unreported,
                    },
                );
            }
            TimerKey::AutoStartRound => {
                if let Some(current_match) = self.current_match.as_mut() {
                    current_match.next_round_at = None;
                }
                self.start_round(ctx).ok();
            }
            TimerKey::AutoStartMatch => {
                self.next_match_at = None;
                if let Err(error) = self.start_match(ctx, seat_order) {
                    tracing::debug!(?error, "automatic match start skipped");
                    ctx.out.broadcast(ServerMessage::MatchNotStarted);
                }
            }
            TimerKey::Disconnect(_) | TimerKey::Bot(_) => {}
        }
    }

    fn finish_round(&mut self, ctx: &mut Ctx, termination: RoundTerminationType) {
        ctx.timers.cancel(TimerKey::ActionTimeout);
        let Some(current_match) = self.current_match.as_mut() else {
            return;
        };
        let outcome =
            current_match.end_round(termination.clone(), ctx.out, &self.settings, &mut *ctx.rng);
        let players = &current_match.players;
        match outcome {
            RoundOutcome::MatchContinues { starts_next } => {
                self.recorder.end(&termination, players, starts_next);
                self.schedule_round(ctx);
            }
            RoundOutcome::MatchWon(winner) => {
                self.recorder.end(&termination, players, vec![winner]);
                self.recorder
                    .match_ended(ctx.now, MatchEnd::Won(winner), players);
                self.current_match = None;
                self.last_match_winner = Some(winner);
                self.matches_played += 1;
                ctx.out.broadcast(ServerMessage::MatchEnded(
                    MatchTerminationType::PlayerWonMatch(winner),
                ));
                if let Ok(rule_info) = self.rule_manager.add_rule() {
                    ctx.out.broadcast(ServerMessage::RuleAdded(rule_info));
                }
                self.schedule_match(ctx);
            }
        }
    }

    /// a lobby player left: void their round, drop their seat, cancel the match below 3 players
    pub fn handle_player_left(&mut self, ctx: &mut Ctx, player: &PlayerId) {
        let Some(current_match) = self.current_match.as_mut() else {
            return;
        };
        if !current_match.players.contains(player) {
            return;
        }
        let round_was_running = current_match.current_round.is_some();
        let left = What::Left(*player);
        self.recorder
            .event(ctx.now, left, &self.settings, &self.rule_manager);
        current_match.remove_player(player, ctx.out);
        if round_was_running {
            let starts_next = current_match.next_starter.into_iter().collect();
            self.recorder.end(
                &RoundTerminationType::Voided {
                    player_left: *player,
                },
                &current_match.players,
                starts_next,
            );
            ctx.timers.cancel(TimerKey::ActionTimeout);
        }
        if current_match.players.n_players() < 3 {
            self.recorder
                .match_ended(ctx.now, MatchEnd::TooFewPlayers, &current_match.players);
            self.current_match = None;
            ctx.timers.cancel(TimerKey::AutoStartRound);
            ctx.out.broadcast(ServerMessage::MatchEnded(
                MatchTerminationType::MatchCancelled,
            ));
        } else if round_was_running {
            self.schedule_round(ctx);
        }
    }

    pub fn lobby_settings_updated(
        &mut self,
        lobby_settings: &LobbySettings,
    ) -> Option<ActiveGameSettings> {
        self.settings
            .update(lobby_settings)
            .then(|| self.settings.clone())
    }

    /// what the server currently expects in the running round (for timeouts and dev bots)
    pub fn expectation(&self) -> Option<Expectation> {
        let current_match = self.current_match.as_ref()?;
        let round = current_match.current_round.as_ref()?;
        Some(round.action_chain.expectation(&current_match.players))
    }

    /// a player acts: refuse what cannot be done, record and broadcast it, judge it, and after a
    /// valid move apply the rules it triggers
    pub fn handle_action(&mut self, ctx: &mut Ctx, player_id: PlayerId, action: InputPlayerAction) {
        let player_action_type = match self.take_action(ctx.now, player_id, &action) {
            Ok(action_type) => action_type,
            Err(error) => {
                ctx.out
                    .send_to_player(&player_id, ServerMessage::Error(error));
                return;
            }
        };
        let Some(current_match) = self.current_match.as_mut() else {
            return;
        };
        let Some(current_round) = current_match.current_round.as_mut() else {
            return;
        };
        let time = ctx.now;
        self.recorder.event(
            time,
            What::Action {
                player: player_id,
                action: action.clone(),
            },
            &self.settings,
            &self.rule_manager,
        );
        let player_action = PlayerAction {
            player_id,
            time,
            r#type: player_action_type.clone(),
        };
        current_round.player_actions.push(player_action.clone());
        ctx.out
            .broadcast(ServerMessage::ActionPerformed(player_action));
        // for the traceback if this action turns out wrong: what was expected, and why
        let action_number = current_round.player_actions.len();
        let expected_before: ExpectedAction = current_round
            .action_chain
            .judging(&self.settings, time)
            .expectation(&current_match.players)
            .into();
        let causes_before = current_round.expectation_causes.clone();

        // server-side judging of the action
        let mistakes = current_round.action_chain.errors().len();
        let round_termination = current_round.action_chain.process_action(
            player_id,
            action,
            &self.settings,
            &current_match.players,
            time,
        );
        let was_right = current_round.action_chain.errors().len() == mistakes;
        let mistake = current_round
            .action_chain
            .errors()
            .last()
            .filter(|_| !was_right)
            .map(|error| error.reason.clone());
        self.recorder.judged(expected_before.clone(), mistake);
        if !was_right && let Some(error) = current_round.action_chain.latest_error_mut() {
            error.context = Some(ErrorContext {
                action: player_action_type.clone(),
                action_number,
                expected: expected_before,
                causes: causes_before,
            });
        }
        if let Some(round_termination) = round_termination {
            self.finish_round(ctx, round_termination);
            return;
        }

        // a right move may activate rule effects
        if was_right && let PlayerActionType::Move(player_move) = player_action_type {
            let trigger = RuleActivation {
                player: player_id,
                action_number,
                card: player_move.card(),
                said: player_move.count(),
            };
            apply_rules(
                current_round,
                &current_match.players,
                current_match.card_pool.n_cards(),
                self.last_match_winner,
                &self.rule_manager,
                trigger,
                self.bots_playing,
            );
        }

        // every action restarts the clock for the next one
        ctx.timers
            .set(TimerKey::ActionTimeout, self.settings.action_timeout_rate);
    }

    /// Checks that `player` can do `action` now (not too fast, seated in a running round, a card
    /// to lay) and takes the card it lays onto their revealed pile. Nothing changes on refusal.
    fn take_action(
        &mut self,
        now: DateTime<Utc>,
        player: PlayerId,
        action: &InputPlayerAction,
    ) -> Result<PlayerActionType, ErrorMessage> {
        if action.lays_card() && self.lay_cooldown(&player, now) > std::time::Duration::ZERO {
            return Err(ErrorMessage::LayingTooFast);
        }
        let hits = matches!(action, InputPlayerAction::Hit(_));
        if hits && self.hit_cooldown(&player, now) > std::time::Duration::ZERO {
            return Err(ErrorMessage::HittingTooFast);
        }
        let current_match = self
            .current_match
            .as_mut()
            .filter(|current_match| current_match.players.contains(&player))
            .ok_or(ErrorMessage::NotInMatch)?;
        let current_round = current_match
            .current_round
            .as_mut()
            .ok_or(ErrorMessage::NotInRound)?;
        Ok(match *action {
            InputPlayerAction::Move(InputPlayerMove::Count(count)) => {
                PlayerActionType::Move(PlayerMove::Count(count))
            }
            InputPlayerAction::Move(
                lay @ (InputPlayerMove::CountAndLayCard(_) | InputPlayerMove::LayCard),
            ) => {
                let card = current_match
                    .players
                    .take_card(&player)
                    .ok_or(ErrorMessage::NoCards)?;
                current_round
                    .revealed_card_stacks
                    .entry(player)
                    .or_default()
                    .push(card);
                self.last_lay.insert(player, now);
                PlayerActionType::Move(match lay {
                    InputPlayerMove::CountAndLayCard(count) => {
                        PlayerMove::CountAndLayCard { card, count }
                    }
                    _ => PlayerMove::LayCard(card),
                })
            }
            InputPlayerAction::Hit(hit_type) => {
                self.last_hit.insert(player, now);
                PlayerActionType::Hit(hit_type)
            }
            InputPlayerAction::ReportError => PlayerActionType::ReportError,
            InputPlayerAction::DeclareWin => PlayerActionType::DeclareWin,
        })
    }
}

/// After a right move: notes the rule it activates (if any), runs the active effects on the action
/// chain (last to first), keeps the effects that last, records why the table now expects what it
/// does, and works out what a confused player might believe instead (for the bots). While a
/// mistake waits, all of it concerns the round as if no mistake had been made.
fn apply_rules(
    round: &mut RoundState,
    players: &MatchPlayers,
    n_cards_in_pool: usize,
    previous_match_winner: Option<PlayerId>,
    rules: &RuleManager,
    trigger: RuleActivation,
    with_beliefs: bool,
) {
    let previous_moves = round.right_moves();
    let mut revealed_card_stacks = RevealedStacks::new();
    for (player, player_move) in &previous_moves {
        if let Some(card) = player_move.card() {
            revealed_card_stacks.entry(*player).or_default().push(card);
        }
    }
    let game_ctx = GameContext {
        players: players.get_player_vec(),
        n_cards_in_pool,
        previous_match_winner,
        previous_moves: &previous_moves,
        revealed_card_stacks: &revealed_card_stacks,
    };
    let activation = rules.activation(&game_ctx);
    // what confused players might believe (dry runs on the chain before the real effects run)
    let beliefs = if with_beliefs {
        beliefs(round, rules, &activation, &game_ctx)
    } else {
        Vec::new()
    };

    // the rule this move activates, noted with what triggered it (for tracebacks)
    let note = |id: usize, cancelled: bool| {
        rules.describe(&id).map(|(criteria, effect)| RuleCause {
            rule_id: id,
            criteria,
            effect,
            activated_by: trigger.clone(),
            cancelled,
        })
    };
    let mut cancelled_now: Vec<RuleCause> = Vec::new();
    match activation {
        Activation::One(id, effect) => {
            if let Some(note) = note(id, false) {
                round.active_effects.push(effect);
                round.effect_notes.push(note);
            }
        }
        Activation::Double(ids) => {
            cancelled_now = ids.into_iter().filter_map(|id| note(id, true)).collect();
        }
        Activation::None => {}
    }

    // run the effects, newest first; one that ends the moves (a hit pile) stops the rest
    let effects = std::mem::take(&mut round.active_effects);
    let notes = std::mem::take(&mut round.effect_notes);
    let mut kept: Vec<(RuleEffect, RuleCause)> = Vec::with_capacity(effects.len());
    let mut ran_notes: Vec<RuleCause> = Vec::new();
    let mut lasting = std::mem::take(&mut round.lasting_causes);
    replace_with_or_abort(
        round.action_chain.without_errors_mut(),
        |mut action_chain| {
            for (mut effect, note) in effects.into_iter().zip(notes).rev() {
                let ActionChain::Moves {
                    previous_moves,
                    turn_manager,
                    move_manager,
                } = action_chain
                else {
                    break;
                };
                let before = Course::of(&turn_manager, &move_manager);
                action_chain = (*effect.handler)(
                    ActionChainMoves {
                        previous_moves,
                        turn_manager,
                        move_manager,
                    },
                    &game_ctx,
                );
                match &action_chain {
                    // it changed how the round goes on: noted for as long as that lasts
                    ActionChain::Moves {
                        turn_manager,
                        move_manager,
                        ..
                    } if Course::of(turn_manager, move_manager) != before => {
                        lasting.changed(before, Course::of(turn_manager, move_manager), &note);
                    }
                    _ => ran_notes.push(note.clone()),
                }
                if !effect.duration.decrease() {
                    kept.push((effect, note));
                }
            }
            action_chain
        },
    );
    // (effects are kept oldest first)
    (round.active_effects, round.effect_notes) = kept.into_iter().rev().unzip();
    // why the table now expects what it expects: the rules that just ran (newest first), those
    // that changed how it goes on since, and any double rule that cancelled out on this card
    for cause in lasting.behind(round.action_chain.without_errors()) {
        if !ran_notes.iter().any(|ran| ran.rule_id == cause.rule_id) {
            ran_notes.push(cause);
        }
    }
    round.lasting_causes = lasting;
    ran_notes.extend(cancelled_now);
    round.expectation_causes = ran_notes;

    // keep the beliefs that differ from the truth
    let truth = round.action_chain.without_errors().expectation(players);
    round.tempting_hits.clear();
    round.misbeliefs.clear();
    for (kind, chain) in beliefs {
        match chain.expectation(players) {
            Expectation::Hit { hit_type, .. } => {
                if !round.tempting_hits.contains(&(hit_type, kind)) {
                    round.tempting_hits.push((hit_type, kind));
                }
            }
            Expectation::Move { players, moves, .. } => {
                let same = matches!(&truth, Expectation::Move { players: p, moves: m, .. }
                    if *p == players && *m == moves);
                let belief = Misbelief {
                    kind,
                    players,
                    moves,
                };
                if !same && !round.misbeliefs.contains(&belief) {
                    round.misbeliefs.push(belief);
                }
            }
            Expectation::Report => {}
        }
    }
}

/// The action chains confused players might believe in after this move (bots only): the rule
/// that just triggered overlooked, one half of a double rule, a mixed-up effect, a misread card.
fn beliefs(
    round: &RoundState,
    rules: &RuleManager,
    activation: &Activation,
    game_ctx: &GameContext,
) -> Vec<(MisbeliefKind, ActionChain)> {
    let mut beliefs: Vec<(MisbeliefKind, ActionChain)> = Vec::new();
    if let Activation::One(..) = activation {
        beliefs.push((
            MisbeliefKind::Overlooked,
            dry_run(
                round.action_chain.without_errors(),
                &round.active_effects,
                game_ctx,
            ),
        ));
    }
    let readings = misreadings(game_ctx.previous_moves, game_ctx.revealed_card_stacks);
    let misread: Vec<GameContext> = readings
        .iter()
        .map(|(moves, stacks)| GameContext {
            previous_moves: moves,
            revealed_card_stacks: stacks,
            ..*game_ctx
        })
        .collect();
    for (kind, effect) in rules.tempting_effects(game_ctx, &misread) {
        let mut effects = round.active_effects.clone();
        effects.push(effect);
        let chain = round.action_chain.without_errors();
        beliefs.push((kind, dry_run(chain, &effects, game_ctx)));
    }
    beliefs
}

/// runs `effects` on a copy of `chain` the way a move does (last to first), for dry runs
fn dry_run(chain: &ActionChain, effects: &[RuleEffect], ctx: &GameContext) -> ActionChain {
    let mut chain = chain.clone();
    for effect in effects.iter().rev() {
        let ActionChain::Moves {
            previous_moves,
            turn_manager,
            move_manager,
        } = chain
        else {
            break;
        };
        chain = (*effect.handler)(
            ActionChainMoves {
                previous_moves,
                turn_manager,
                move_manager,
            },
            ctx,
        );
    }
    chain
}

/// the moves and revealed piles of one way of (mis)reading the table
type Reading = (Vec<(PlayerId, PlayerMove)>, RevealedStacks);

/// The table as a person might misread it right after a move: an hour digit that looks like
/// another one (6/9 on a turned card, 3/8, 1/7), or the clock taken for a look-alike type.
/// Feeds the bots' plausible mistakes; never used for judging.
fn misreadings(previous_moves: &[(PlayerId, PlayerMove)], stacks: &RevealedStacks) -> Vec<Reading> {
    let Some(&(player, last)) = previous_moves.last() else {
        return Vec::new();
    };
    let card = match last {
        PlayerMove::CountAndLayCard { card, .. } | PlayerMove::LayCard(card) => card,
        PlayerMove::Count(_) => return Vec::new(),
    };
    // only clocks that really look alike: the two ornate mantel clocks. (Nobody takes another
    // card for the time machine, the base rule everyone watches for, nor the other way round.)
    let lookalike = |clock: ClockType| match clock {
        ClockType::Yellow => Some(ClockType::Purple),
        ClockType::Purple => Some(ClockType::Yellow),
        _ => None,
    };
    // hours whose digits are easy to mistake, minutes kept
    let digit_twin = |time: Time| -> Option<Time> {
        let half_hours = time.get_index() as isize + 2; // Time::One is 2 half hours after 00:00
        let (hour, half) = (half_hours / 2, half_hours % 2);
        let twin = match hour {
            6 => 9,
            9 => 6,
            3 => 8,
            8 => 3,
            1 => 7,
            7 => 1,
            _ => return None,
        };
        Time::ALL
            .get(usize::try_from(twin * 2 + half - 2).ok()?)
            .copied()
    };
    let mut seen: Vec<Card> = Vec::new();
    if let Some(clock) = lookalike(card.clock) {
        seen.push(Card { clock, ..card });
    }
    if let Some(time) = digit_twin(card.time) {
        seen.push(Card { time, ..card });
    }
    seen.into_iter()
        .map(|misread| {
            let mut moves = previous_moves.to_vec();
            if let Some(slot) = moves.last_mut() {
                slot.1 = match last {
                    PlayerMove::CountAndLayCard { count, .. } => PlayerMove::CountAndLayCard {
                        card: misread,
                        count,
                    },
                    _ => PlayerMove::LayCard(misread),
                };
            }
            let mut stacks = stacks.clone();
            if let Some(top) = stacks.get_mut(&player).and_then(|pile| pile.last_mut()) {
                *top = misread;
            }
            (moves, stacks)
        })
        .collect()
}

/// what the bots see of the table
impl GameState {
    /// moves made in the current round (bots use it to notice a fresh move)
    pub fn moves_this_round(&self) -> usize {
        self.current_match
            .as_ref()
            .and_then(|m| m.current_round.as_ref())
            .map_or(0, |round| {
                round
                    .player_actions
                    .iter()
                    .filter(|action| matches!(action.r#type, PlayerActionType::Move(_)))
                    .count()
            })
    }

    /// how long `player` still has to wait before laying another card (zero when allowed)
    pub fn lay_cooldown(&self, player: &PlayerId, now: DateTime<Utc>) -> std::time::Duration {
        self.last_lay
            .get(player)
            .and_then(|last| (*last + MIN_LAY_INTERVAL - now).to_std().ok())
            .unwrap_or_default()
    }

    /// how long `player` still has to wait before hitting again (zero when allowed)
    pub fn hit_cooldown(&self, player: &PlayerId, now: DateTime<Utc>) -> std::time::Duration {
        self.last_hit
            .get(player)
            .and_then(|last| (*last + MIN_HIT_INTERVAL - now).to_std().ok())
            .unwrap_or_default()
    }

    /// How long `player` still has to wait before doing `action`. Laying and hitting wait for
    /// themselves only: a hit right after laying a card is fine.
    pub fn cooldown(
        &self,
        player: &PlayerId,
        action: &InputPlayerAction,
        now: DateTime<Utc>,
    ) -> std::time::Duration {
        match action {
            InputPlayerAction::Hit(_) => self.hit_cooldown(player, now),
            _ if action.lays_card() => self.lay_cooldown(player, now),
            _ => std::time::Duration::ZERO,
        }
    }

    /// who made the latest action this round
    pub fn last_actor(&self) -> Option<PlayerId> {
        let round = self.current_match.as_ref()?.current_round.as_ref()?;
        round.player_actions.last().map(|action| action.player_id)
    }

    /// the last spoken time this round, if any (bots use it for counting slips)
    pub fn last_said(&self) -> Option<Time> {
        let round = self.current_match.as_ref()?.current_round.as_ref()?;
        round
            .player_actions
            .iter()
            .rev()
            .find_map(|action| match action.r#type {
                PlayerActionType::Move(
                    PlayerMove::CountAndLayCard { count, .. } | PlayerMove::Count(count),
                ) => Time::try_from(&count).ok(),
                _ => None,
            })
    }

    /// what a confused player might believe comes next
    pub fn misbeliefs(&self) -> &[Misbelief] {
        self.current_match
            .as_ref()
            .and_then(|m| m.current_round.as_ref())
            .map_or(&[], |round| round.misbeliefs.as_slice())
    }

    /// what a confused player might hit right now
    pub fn tempting_hits(&self) -> &[(HitType, MisbeliefKind)] {
        self.current_match
            .as_ref()
            .and_then(|m| m.current_round.as_ref())
            .map_or(&[], |round| round.tempting_hits.as_slice())
    }
}

// criterias use this to determine whether to launch a RuleEffect,
// and RuleEffects also use this when running
pub struct GameContext<'a> {
    pub players: &'a Vec<PlayerId>,
    pub n_cards_in_pool: usize,
    pub previous_match_winner: Option<PlayerId>,
    // pub previous_matches: &'a Vec<MatchState>,
    // pub previous_rounds: &'a Vec<RoundState>,
    /// every move this round that was no mistake, including the last one
    pub previous_moves: &'a Vec<(PlayerId, PlayerMove)>,
    /// the cards each player has revealed this round, without those laid by mistake
    pub revealed_card_stacks: &'a RevealedStacks,
}

impl<'a> GameContext<'a> {
    /// the player who made the move that is being evaluated
    pub fn current_player(&self) -> Option<PlayerId> {
        self.previous_moves.last().map(|(player, _)| *player)
    }

    /// seat index of `current_player`
    pub fn current_player_index(&self) -> Option<usize> {
        let current = self.current_player()?;
        self.players.iter().position(|player| *player == current)
    }

    /// returns None if no card was revealed last move
    pub fn get_just_revealed_card(&self) -> Option<Card> {
        if let Some(PlayerMove::CountAndLayCard { card, .. } | PlayerMove::LayCard(card)) =
            self.previous_moves.last().map(|x| x.1)
        {
            Some(card)
        } else {
            None
        }
    }
    /// returns None if no count was said last move
    pub fn get_just_said_count(&self) -> Option<Count> {
        if let Some(PlayerMove::CountAndLayCard { count, .. } | PlayerMove::Count(count)) =
            self.previous_moves.last().map(|x| x.1)
        {
            Some(count)
        } else {
            None
        }
    }

    /// returns an iterator of previous counts in order from latest to earliest
    pub fn get_previous_counts(&self) -> impl Iterator<Item = Count> {
        self.previous_moves
            .iter()
            .rev()
            .filter_map(|(_player, prev_move)| match prev_move {
                PlayerMove::CountAndLayCard { count, .. } => Some(*count),
                PlayerMove::Count(count) => Some(*count),
                _ => None,
            })
    }

    /// returns an iterator of previous cards in order from latest to earliest
    pub fn get_previous_cards(&self) -> impl Iterator<Item = Card> {
        self.previous_moves
            .iter()
            .rev()
            .filter_map(|(_player, prev_move)| match prev_move {
                PlayerMove::CountAndLayCard { card, .. } => Some(*card),
                PlayerMove::LayCard(card) => Some(*card),
                _ => None,
            })
    }

    /// the cards laid in each of the last `n` turns, latest first; None unless every one of
    /// those turns laid a card. A turn without a card (e.g. "next player should not reveal a card")
    /// breaks the chain, so rules comparing the last cards cannot keep re-triggering on the same
    /// two old cards while nobody reveals anything.
    pub fn get_cards_of_last_n_turns(&self, n: usize) -> Option<Vec<Card>> {
        if self.previous_moves.len() < n {
            return None;
        }
        self.previous_moves
            .iter()
            .rev()
            .take(n)
            .map(|(_player, prev_move)| match prev_move {
                PlayerMove::CountAndLayCard { card, .. } | PlayerMove::LayCard(card) => Some(*card),
                PlayerMove::Count(_) => None,
            })
            .collect()
    }
}

/// the game part of the lobby snapshot
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct GameInfo {
    pub settings: ActiveGameSettings,
    pub current_match: Option<MatchInfo>,
    pub last_match_winner: Option<PlayerId>,
    pub active_rules: Vec<RuleInfo>,
    pub rule_cards: RuleCards,
    pub auto_start_paused: bool,
    /// set while an automatic match start is pending
    pub next_match_at: Option<DateTime<Utc>>,
}

#[cfg(test)]
mod last_turns_tests {
    use super::*;

    #[test]
    fn a_turn_without_a_card_breaks_the_last_cards() {
        let players = vec![PlayerId::from(0), PlayerId::from(1)];
        let stacks = RevealedStacks::new();
        let card = Card {
            clock: ClockType::Yellow,
            time: Time::Two,
        };
        let ctx = |moves: &Vec<(PlayerId, PlayerMove)>| {
            GameContext {
                players: &players,
                n_cards_in_pool: 0,
                previous_match_winner: None,
                previous_moves: moves,
                revealed_card_stacks: &stacks,
            }
            .get_cards_of_last_n_turns(2)
        };
        let two_cards = vec![
            (players[0], PlayerMove::LayCard(card)),
            (players[1], PlayerMove::LayCard(card)),
        ];
        assert_eq!(ctx(&two_cards), Some(vec![card, card]));
        // the next player did not reveal: the same two cards must not match again
        let mut skipped = two_cards.clone();
        skipped.push((players[0], PlayerMove::Count(Count::Two)));
        assert_eq!(ctx(&skipped), None);
        // and a card after the skip has no card from the turn before it to match
        skipped.push((players[1], PlayerMove::LayCard(card)));
        assert_eq!(ctx(&skipped), None);
        assert_eq!(ctx(&vec![(players[0], PlayerMove::LayCard(card))]), None);
    }
}

#[cfg(test)]
mod misreading_tests {
    use super::*;

    #[test]
    fn misreads_only_lookalike_digits_and_clocks() {
        let player = PlayerId::from(0);
        let read = |card: Card| {
            let moves = vec![(player, PlayerMove::LayCard(card))];
            let stacks = RevealedStacks::from([(player, vec![card])]);
            misreadings(&moves, &stacks)
                .into_iter()
                .map(|(_, stacks)| stacks[&player][0])
                .collect::<Vec<_>>()
        };
        let six_thirty = Card {
            clock: ClockType::Yellow,
            time: Time::SixThirty,
        };
        let seen = read(six_thirty);
        assert!(seen.contains(&Card {
            clock: ClockType::Purple,
            ..six_thirty
        }));
        assert!(seen.contains(&Card {
            time: Time::NineThirty,
            ..six_thirty
        }));
        assert_eq!(seen.len(), 2);
        // 02:00 has no look-alike digits and a sundial looks like nothing else
        let two = Card {
            clock: ClockType::Sun,
            time: Time::Two,
        };
        assert!(read(two).is_empty());
        // nobody takes an atomic clock for the time machine, or the other way round
        for clock in [ClockType::Atomic, ClockType::TimeMachine] {
            assert!(read(Card { clock, ..two }).is_empty());
        }
    }
}
