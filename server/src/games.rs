//! A log of every round played, so a later version of the server can judge the same rounds again.
//!
//! A round is written down as what it started with (hands, rules, settings), what happened when,
//! and how each action was judged. [`replay()`] puts the same round through the game as it is now;
//! where the two differ, a rule has changed: on purpose or not is for a person to decide.
//! Rounds know the match they belong to, and matches their lobby. Names, and what else there is to say
//! about the players, are in the matches only: rounds have just seat numbers.
//!
//! These types are a file format: rounds written years ago should still read. Renaming something
//! in them (or in `ErrorReason`, `ExpectedAction`, ...) needs a `#[serde(alias = "...")]`.

use crate::{
    SessionId,
    bots::BotSkill,
    card::Card,
    game::{
        ActiveGameSettings, GameState, LobbySettings,
        r#match::{MatchPlayers, MatchState},
        round::{ErrorReason, ExpectedAction, InputPlayerAction, RoundTerminationType},
    },
    lobby::{Ctx, HandSkin, LobbyBroadcaster, PlayerId},
    rules::{ChosenRule, RULES_VERSION, RuleCardUnavailable, RuleManager},
    timers::{TimerKey, Timers},
};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use chrono::{DateTime, Utc};
use rand::{SeedableRng, rngs::StdRng};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tokio::sync::mpsc::{self, UnboundedSender};
use ts_rs::TS;
use uuid::Uuid;

pub mod compare;
pub mod files;
pub mod judge;

/// one line of a log file
#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum Entry {
    Lobby(LobbyOpened),
    Match(MatchStarted),
    MatchEnd(MatchEnded),
    Round(Box<Round>),
    /// a player found something odd about a round
    Report(Report),
    /// a round is judged differently now, and that is how it should be
    Accepted {
        round: DateTime<Utc>,
        verdict: Verdict,
    },
    Case(Box<Case>),
}

/// written with the first match of a lobby
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LobbyOpened {
    /// drawn for this log: lobby codes are used again, and let people in
    pub id: Uuid,
    pub at: DateTime<Utc>,
    /// the version of the game it is played with
    pub version: String,
}

/// Which match it is: they are numbered in their lobby, from 1. One without an end was broken off
/// when everyone had left.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct MatchId {
    pub lobby: Uuid,
    pub number: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MatchStarted {
    pub id: MatchId,
    pub at: DateTime<Utc>,
    /// in seat order
    pub seats: Vec<Seat>,
}

/// a player as they were when the match began
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Seat {
    /// their number in the lobby: nobody else there ever gets the same
    pub player: PlayerId,
    pub name: String,
    pub skin: HandSkin,
    pub bot: Option<BotSkill>,
    /// of a human (see [`fingerprint()`])
    pub fingerprint: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MatchEnded {
    pub id: MatchId,
    pub at: DateTime<Utc>,
    pub how: MatchEnd,
    /// how many cards everyone still there had in hand
    pub cards: Vec<(PlayerId, usize)>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum MatchEnd {
    Won(PlayerId),
    /// by the host
    Cancelled,
    /// not enough players were left
    TooFewPlayers,
    /// the server was stopped; the next one goes on with it as a match of its own
    ServerStopped,
}

/// where a round belongs
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct RoundOf {
    pub r#match: MatchId,
    /// in the match, from 1
    pub number: u32,
}

/// What a browser is known by in one lobby: the same whenever it is there (also when it left and came
/// back), another in every other lobby. The session id cannot be found out from it, but whoever has
/// that can show later that they were this player.
pub fn fingerprint(session: &SessionId, lobby: Uuid) -> String {
    let hash = Sha256::new()
        .chain_update(b"chaoz time seat")
        .chain_update(lobby.as_bytes())
        .chain_update(session.as_bytes())
        .finalize();
    URL_SAFE_NO_PAD.encode(hash)
}

/// A round, as far as it matters, with the verdict a person found right (`just judge`). Kept
/// beside the written games (`files::judged`): the tests see to it that it stays judged like that.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Case {
    pub round: Round,
    /// the action it is about (`None`: the end of the round)
    pub action: Option<usize>,
    /// neither verdict was right, and the note says why: nothing to test until the rules change
    pub open: bool,
    pub note: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Round {
    /// also what a round is known by (to the nanosecond)
    pub started_at: DateTime<Utc>,
    /// the `RULES_VERSION` it was judged by (rounds before 2 did not note it)
    #[serde(default = "first_rules")]
    pub rules_version: u32,
    /// (rounds before 2026-12-28 did not note it)
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub part_of: Option<RoundOf>,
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

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "judge/")]
pub struct Judged {
    /// what would have been right
    pub expected: ExpectedAction,
    pub mistake: Option<ErrorReason>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "judge/")]
pub struct End {
    pub how: How,
    /// who picks up the cards
    pub losers: Vec<PlayerId>,
    /// how many cards everyone has afterwards
    pub cards: Vec<(PlayerId, usize)>,
    /// one of these starts the next round
    pub starts_next: Vec<PlayerId>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "judge/")]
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

    pub fn new(round: DateTime<Utc>, player: PlayerId, note: &str) -> Self {
        Self {
            round,
            player,
            note: clean_note(note),
        }
    }
}

/// (a note is read in a terminal: no control characters)
fn clean_note(note: &str) -> String {
    let note: String = note
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .take(Report::MAX_NOTE)
        .collect();
    note.trim().to_owned()
}

fn cards_left(players: &MatchPlayers) -> Vec<(PlayerId, usize)> {
    let hands = players.hands().into_iter();
    hands.map(|(player, cards)| (player, cards.len())).collect()
}

/// how many rounds back a player can report one
const REPORTABLE: usize = 100;

/// Writes down the matches and rounds of one table as they are played. Does nothing without anywhere
/// to send them.
#[derive(Debug, Default)]
pub struct Recorder {
    out: Option<UnboundedSender<Entry>>,
    lobby: Uuid,
    opened_at: Option<DateTime<Utc>>,
    /// matches so far, the running one included
    matches: u32,
    /// the running match, and how many rounds of it there have been
    current: Option<(MatchId, u32)>,
    round: Option<Round>,
    /// the latest rounds of this table, and who reported them
    rounds: Vec<(DateTime<Utc>, Vec<PlayerId>)>,
}

impl Recorder {
    pub fn new(out: Option<UnboundedSender<Entry>>) -> Self {
        Self {
            out,
            lobby: Uuid::new_v4(),
            opened_at: None,
            matches: 0,
            current: None,
            round: None,
            rounds: Vec::new(),
        }
    }

    /// what the lobby is known by in the log
    pub fn lobby(&self) -> Uuid {
        self.lobby
    }

    pub fn opened_at(&self) -> Option<DateTime<Utc>> {
        self.opened_at
    }

    /// the lobby is there (only the first time counts)
    pub fn opened(&mut self, now: DateTime<Utc>) {
        self.opened_at.get_or_insert(now);
    }

    /// (a lobby where nobody ever plays leaves nothing behind)
    pub fn match_started(&mut self, now: DateTime<Utc>, seats: Vec<Seat>) {
        let (Some(out), None) = (&self.out, self.current) else {
            return;
        };
        if self.matches == 0 {
            out.send(Entry::Lobby(LobbyOpened {
                id: self.lobby,
                at: self.opened_at.unwrap_or(now),
                version: env!("CARGO_PKG_VERSION").into(),
            }))
            .ok();
        }
        self.matches += 1;
        let id = MatchId {
            lobby: self.lobby,
            number: self.matches,
        };
        self.current = Some((id, 0));
        out.send(Entry::Match(MatchStarted { id, at: now, seats }))
            .ok();
    }

    /// after its last round
    pub fn match_ended(&mut self, now: DateTime<Utc>, how: MatchEnd, players: &MatchPlayers) {
        self.finish();
        if let (Some(out), Some((id, _))) = (&self.out, self.current.take()) {
            out.send(Entry::MatchEnd(MatchEnded {
                id,
                at: now,
                how,
                cards: cards_left(players),
            }))
            .ok();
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
        let part_of = self.current.as_mut().map(|(id, rounds)| {
            *rounds += 1;
            RoundOf {
                r#match: *id,
                number: *rounds,
            }
        });
        self.round = Some(Round {
            started_at: now,
            rules_version: RULES_VERSION,
            part_of,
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
                cards: cards_left(players),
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
    replay_watched(round, |_| {})
}

/// `replay`, looking at the game once the round has started and after each event
fn replay_watched(
    round: &Round,
    mut look: impl FnMut(&GameState),
) -> Result<Round, RuleCardUnavailable> {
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
    look(&game);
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
        look(&game);
    }
    drop(game);
    match rx.try_recv() {
        Ok(Entry::Round(replayed)) => Ok(Round {
            part_of: round.part_of,
            ..*replayed
        }),
        _ => Ok(Round {
            verdict: Verdict::default(),
            events: Vec::new(),
            ..round.clone()
        }),
    }
}
