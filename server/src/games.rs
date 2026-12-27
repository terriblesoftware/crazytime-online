//! A log of every round played, so a later version of the server can judge the same rounds again.
//!
//! A round is written down as what it started with (hands, rules, settings), what happened when,
//! and how each action was judged. [`replay()`] puts the same round through the game as it is now;
//! where the two differ, a rule has changed: on purpose or not is for a person to decide.
//! There are no names in it, only seat numbers.
//!
//! These types are a file format: rounds written years ago should still read. Renaming something
//! in them (or in `ErrorReason`, `ExpectedAction`, ...) needs a `#[serde(alias = "...")]`.

use crate::{
    card::Card,
    game::{
        ActiveGameSettings, GameState, LobbySettings,
        r#match::{MatchPlayers, MatchState},
        round::{ErrorReason, ExpectedAction, InputPlayerAction, RoundTerminationType},
    },
    lobby::{Ctx, LobbyBroadcaster, PlayerId},
    rules::{ChosenRule, RULES_VERSION, RuleCardUnavailable, RuleManager},
    timers::{TimerKey, Timers},
};
use chrono::{DateTime, Utc};
use rand::{SeedableRng, rngs::StdRng};
use serde::{Deserialize, Serialize};
use tokio::sync::mpsc::{self, UnboundedSender};

pub mod compare;
pub mod files;

/// one line of a log file
#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum Entry {
    Round(Box<Round>),
    /// a player found something odd about a round
    Report(Report),
    /// a round is judged differently now, and that is how it should be
    Accepted {
        round: DateTime<Utc>,
        verdict: Verdict,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Round {
    /// also what a round is known by (to the nanosecond)
    pub started_at: DateTime<Utc>,
    /// the `RULES_VERSION` it was judged by (rounds before 2 did not note it)
    #[serde(default = "first_rules")]
    pub rules_version: u32,
    /// in seat order, the top card last
    pub hands: Vec<(PlayerId, Vec<Card>)>,
    pub pool: Vec<Card>,
    pub starter: PlayerId,
    pub last_match_winner: Option<PlayerId>,
    pub settings: ActiveGameSettings,
    /// the added rules (the base rules are always there)
    pub rules: Vec<ChosenRule>,
    pub events: Vec<Event>,
    pub verdict: Verdict,
}

fn first_rules() -> u32 {
    1
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Event {
    pub at: DateTime<Utc>,
    pub what: What,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub enum What {
    Action {
        player: PlayerId,
        action: InputPlayerAction,
    },
    TimeUp,
    Left(PlayerId),
    /// the host changed them while the round was on
    Settings(ActiveGameSettings),
    Rules(Vec<ChosenRule>),
}

/// everything the server decided in a round
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Verdict {
    /// one per action
    pub judged: Vec<Judged>,
    /// not there if the round was broken off
    pub end: Option<End>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Judged {
    /// what would have been right
    pub expected: ExpectedAction,
    pub mistake: Option<ErrorReason>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct End {
    pub how: How,
    /// who picks up the cards
    pub losers: Vec<PlayerId>,
    /// how many cards everyone has afterwards
    pub cards: Vec<(PlayerId, usize)>,
    /// one of these starts the next round
    pub starts_next: Vec<PlayerId>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum How {
    ErrorReported,
    FaultyErrorReport,
    HitPileLast,
    FaultyWinDeclaration,
    Timeout,
    Won,
    PlayerLeft,
}

impl From<&RoundTerminationType> for How {
    fn from(termination: &RoundTerminationType) -> Self {
        match termination {
            RoundTerminationType::ErrorReported { .. } => Self::ErrorReported,
            RoundTerminationType::FaultyErrorReport(_) => Self::FaultyErrorReport,
            RoundTerminationType::HitPileLast(_) => Self::HitPileLast,
            RoundTerminationType::FaultyWinDeclaration(_) => Self::FaultyWinDeclaration,
            RoundTerminationType::Timeout { .. } => Self::Timeout,
            RoundTerminationType::PlayerWonMatch(_) => Self::Won,
            RoundTerminationType::Voided { .. } => Self::PlayerLeft,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Report {
    pub round: DateTime<Utc>,
    pub player: PlayerId,
    pub note: String,
}

impl Report {
    pub const MAX_NOTE: usize = 300;

    /// (a note is read in a terminal: no control characters)
    pub fn new(round: DateTime<Utc>, player: PlayerId, note: &str) -> Self {
        let note: String = note
            .chars()
            .map(|c| if c.is_control() { ' ' } else { c })
            .take(Self::MAX_NOTE)
            .collect();
        Self {
            round,
            player,
            note: note.trim().to_owned(),
        }
    }
}

/// how many rounds back a player can report one
const REPORTABLE: usize = 100;

/// Writes down the rounds of one table as they are played. Does nothing without anywhere to
/// send them.
#[derive(Debug, Default)]
pub struct Recorder {
    out: Option<UnboundedSender<Entry>>,
    round: Option<Round>,
    /// the latest rounds of this table, and who reported them
    rounds: Vec<(DateTime<Utc>, Vec<PlayerId>)>,
}

impl Recorder {
    pub fn new(out: Option<UnboundedSender<Entry>>) -> Self {
        Self {
            out,
            round: None,
            rounds: Vec::new(),
        }
    }

    pub fn is_on(&self) -> bool {
        self.out.is_some()
    }

    /// a round starts, with the cards dealt as they are in `table`
    pub fn start(
        &mut self,
        now: DateTime<Utc>,
        starter: PlayerId,
        table: &MatchState,
        last_match_winner: Option<PlayerId>,
        settings: &ActiveGameSettings,
        rules: &RuleManager,
    ) {
        if !self.is_on() {
            return;
        }
        self.finish();
        if self.rounds.len() == REPORTABLE {
            self.rounds.remove(0);
        }
        self.rounds.push((now, Vec::new()));
        self.round = Some(Round {
            started_at: now,
            rules_version: RULES_VERSION,
            hands: table.players.hands(),
            pool: table.card_pool.cards(),
            starter,
            last_match_winner,
            settings: settings.clone(),
            rules: rules.added(),
            events: Vec::new(),
            verdict: Verdict::default(),
        });
    }

    /// something happens (first noting settings and rules, if they are no longer the same)
    pub fn event(
        &mut self,
        at: DateTime<Utc>,
        what: What,
        settings: &ActiveGameSettings,
        rules: &RuleManager,
    ) {
        let Some(round) = &mut self.round else { return };
        let mut current = (&round.settings, &round.rules);
        for event in &round.events {
            match &event.what {
                What::Settings(settings) => current.0 = settings,
                What::Rules(rules) => current.1 = rules,
                What::Action { .. } | What::TimeUp | What::Left(_) => {}
            }
        }
        let rules = rules.added();
        let new_settings = (current.0 != settings).then(|| What::Settings(settings.clone()));
        let new_rules = (*current.1 != rules).then_some(What::Rules(rules));
        for what in [new_settings, new_rules, Some(what)].into_iter().flatten() {
            round.events.push(Event { at, what });
        }
    }

    /// how the action just noted was judged
    pub fn judged(&mut self, expected: ExpectedAction, mistake: Option<ErrorReason>) {
        if let Some(round) = &mut self.round {
            round.verdict.judged.push(Judged { expected, mistake });
        }
    }

    /// the round is over, and the cards have been picked up
    pub fn end(
        &mut self,
        termination: &RoundTerminationType,
        players: &MatchPlayers,
        starts_next: Vec<PlayerId>,
    ) {
        if let Some(round) = &mut self.round {
            round.verdict.end = Some(End {
                how: How::from(termination),
                losers: termination.losers(),
                cards: players
                    .hands()
                    .into_iter()
                    .map(|(player, cards)| (player, cards.len()))
                    .collect(),
                starts_next,
            });
        }
        self.finish();
    }

    /// passes the round on as it is
    pub fn finish(&mut self) {
        if let (Some(out), Some(round)) = (&self.out, self.round.take()) {
            out.send(Entry::Round(Box::new(round))).ok();
        }
    }

    /// a player reports a round of this table (each only once)
    pub fn report(&mut self, report: Report) {
        let Some(out) = &self.out else { return };
        let known = self.rounds.iter_mut().find(|(at, _)| *at == report.round);
        if let Some((_, by)) = known
            && !by.contains(&report.player)
        {
            by.push(report.player);
            out.send(Entry::Report(report)).ok();
        }
    }
}

/// a table that closes in the middle of a round still leaves what there was of it
impl Drop for Recorder {
    fn drop(&mut self) {
        self.finish();
    }
}

/// The same round once more, judged by the game as it is now. Actions after it is over are left
/// out. `Err` if one of its rules does not exist anymore.
pub fn replay(round: &Round) -> Result<Round, RuleCardUnavailable> {
    let mut rng = StdRng::seed_from_u64(0);
    let mut timers = Timers::default();
    let out = LobbyBroadcaster::new();
    let (tx, mut rx) = mpsc::unbounded_channel();
    let mut game = GameState::new(&LobbySettings::default(), &mut rng);
    game.recorder = Recorder::new(Some(tx));
    game.settings = round.settings.clone();
    game.last_match_winner = round.last_match_winner;
    game.rule_manager.set_added_rules(&round.rules)?;
    game.current_match = Some(MatchState::resume(
        round.hands.clone(),
        round.pool.clone(),
        round.starter,
    ));
    let mut ctx = Ctx {
        now: round.started_at,
        out: &out,
        timers: &mut timers,
        rng: &mut rng,
    };
    // (fails only at a table without players, which has no rounds)
    game.start_round(&mut ctx).ok();
    for Event { at, what } in &round.events {
        ctx.now = *at;
        match what {
            What::Action { player, action } => {
                game.handle_action(&mut ctx, *player, action.clone());
            }
            What::TimeUp => game.handle_timer(&mut ctx, TimerKey::ActionTimeout, Vec::new()),
            What::Left(player) => game.handle_player_left(&mut ctx, player),
            What::Settings(settings) => game.settings = settings.clone(),
            What::Rules(rules) => game.rule_manager.set_added_rules(rules)?,
        }
    }
    drop(game);
    match rx.try_recv() {
        Ok(Entry::Round(replayed)) => Ok(*replayed),
        _ => Ok(Round {
            verdict: Verdict::default(),
            events: Vec::new(),
            ..round.clone()
        }),
    }
}
