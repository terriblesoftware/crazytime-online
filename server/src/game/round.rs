use crate::{
    card::{Card, Time},
    game::{ActiveGameSettings, r#match::MatchPlayers},
    lobby::PlayerId,
    rules::RuleEffect,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashSet},
    num::NonZeroIsize,
};
use ts_rs::TS;

/// the cards each player has revealed this round, the top card last. Ordered by player, so
/// anything that walks the piles (gathering them at the end of a round) is deterministic.
pub type RevealedStacks = BTreeMap<PlayerId, Vec<Card>>;

#[derive(Debug)]
pub struct RoundState {
    pub starting_player: PlayerId,
    pub started_at: DateTime<Utc>,

    /// every action that is made is pushed onto this stack, to log it, including the terminating action
    pub player_actions: Vec<PlayerAction>,

    /// the cards each player has revealed this round
    pub revealed_card_stacks: RevealedStacks,

    /// the active effects, inverse order, should be evaluated from last to first element
    pub active_effects: Vec<RuleEffect>,

    pub action_chain: ActionChain,

    /// hits a confused player might make after the latest move (misread card, mixed-up rules, an
    /// unnoticed double rule), never the correct one. Only bots read this.
    pub tempting_hits: Vec<(HitType, MisbeliefKind)>,

    /// wrong beliefs about who moves next and how, after the latest move. Only bots read this.
    pub misbeliefs: Vec<Misbelief>,

    /// the rules behind the current expectation (most recent first), with the moves that
    /// triggered them; attached to errors as their traceback
    pub expectation_causes: Vec<RuleCause>,
    /// the rules behind the way it counts and goes round now, for as long as that lasts
    pub lasting_causes: LastingCauses,
    /// one note per active effect (same order as `active_effects`): which rule, triggered how
    pub effect_notes: Vec<RuleCause>,
}

impl RoundState {
    pub fn new(starting_player: PlayerId, started_at: DateTime<Utc>) -> Self {
        Self {
            starting_player,
            started_at,
            player_actions: Vec::new(),
            revealed_card_stacks: RevealedStacks::new(),
            active_effects: Vec::new(),
            tempting_hits: Vec::new(),
            misbeliefs: Vec::new(),
            expectation_causes: Vec::new(),
            lasting_causes: LastingCauses::default(),
            effect_notes: Vec::new(),
            action_chain: ActionChain::Moves {
                previous_moves: Vec::new(),
                turn_manager: TurnManager {
                    starting_player,
                    direction: PlayerDirection::FORWARD,
                    next_player: None,
                },
                move_manager: MoveManager {
                    count_interval: TimeInterval::ONEHOUR,
                    next_move: None,
                    anything_but: false,
                },
            },
        }
    }

    pub fn info(&self) -> RoundInfo {
        RoundInfo {
            starting_player: self.starting_player,
            started_at: self.started_at,
            player_actions: self.player_actions.clone(),
            revealed_card_stacks: self.revealed_card_stacks.clone(),
        }
    }

    /// a card has been laid that was not a mistake
    pub fn has_right_card(&self) -> bool {
        let laid: usize = self.revealed_card_stacks.values().map(Vec::len).sum();
        laid > self.action_chain.wrong_cards(|_| true)
    }

    /// the moves that were no mistake, in the order they were made: what the rules go by
    pub fn right_moves(&self) -> Vec<(PlayerId, PlayerMove)> {
        let wrong: HashSet<usize> = self
            .action_chain
            .errors()
            .iter()
            .filter_map(|error| Some(error.context.as_ref()?.action_number))
            .collect();
        (1..)
            .zip(&self.player_actions)
            .filter(|(number, _)| !wrong.contains(number))
            .filter_map(|(_, action)| match action.r#type {
                PlayerActionType::Move(player_move) => Some((action.player_id, player_move)),
                _ => None,
            })
            .collect()
    }
}
// maybe we can think of rules having RuleEffect's, where some rules only have the effect on the next move
// and then forfeit their control, and some rules keep having effects for the rest of the game. Now effects
// are perfectly compatible with double rules, since double rules is only regarding rule activation (which
// launches effects on the game), not existing effects. this makes it possible for things like "at the rest
// of the round, say anything but what you're supposed to say". Now a rule effect can take in an ActionChain
// and return an ActionChain after it's been run (like changing the next player or move or whatever), but
// since multiple rule effects can be active at the same time, there has to be an order to run them in. i
// know for example, that the "chaos rule" of saying anything except what you're supposed to say would run
// absolutely last of all rule effects. like maybe there's a rule effect first which determines that the
// next player should say "1 o'clock". The chaos rule should run after this, and invert the fixed correct
// move to instead be the set of moves that are not 1 o'clock instead. also let's say the move chain is
// just fully deterministic but the chaos rule is active. if so the rule would still see what the supposed
// deterministic action is, but insert a fixed move set in front of it that inverts it, and continue doing
// this constantly (since the effect lasts forever)

#[derive(Debug, Clone)]
pub struct MoveManager {
    pub count_interval: TimeInterval,
    // im thinking if it might be not the best idea to make this a VecDeque, maybe it should only be
    // possible to fix one valid move in advance, where maybe we don't need this generalization. this
    // is because it is more difficult to work with since what if a fixed move is made that reveals
    // a card and suddenly another rule effect starts being in play. that rule effect would now need
    // to handle the existing possiblity of a fixed chain being there
    pub next_move: Option<ValidInputPlayerMoveType>,
    /// the chaos rules: any time but the one all other rules together ask for. Only noted here and
    /// done last (`allowed_moves`), so two of them don't cancel out: both mean the same one time
    pub anything_but: bool,
}
impl MoveManager {
    /// assumes nothing is in the queue and goes only based on current count and count interval
    /// the provided iterator must be reversed, in order from latest to earliest move
    pub fn get_next_expected_time<'a>(
        &self,
        previous_moves: impl Iterator<Item = &'a ValidInputPlayerMoveType>,
    ) -> Time {
        let mut previous_time = None;
        for prev_move in previous_moves {
            if let Some(ValidCount::Time(time)) = prev_move.get_count() {
                previous_time = Some(time);
                break;
            }
        }
        match previous_time {
            Some(time) => time.plus(&self.count_interval),
            None => Time::One,
        }
    }

    /// the move that rules have fixed, or else plain counting's
    fn ordinary_move<'a>(
        &self,
        previous_moves: impl Iterator<Item = &'a ValidInputPlayerMoveType>,
    ) -> ValidInputPlayerMoveType {
        self.next_move.unwrap_or_else(|| {
            let time = self.get_next_expected_time(previous_moves);
            ValidInputPlayerMoveType::CountAndLayCard(time.into())
        })
    }

    /// every move that is right now (sorted, never empty)
    /// the provided iterator must be reversed, in order from latest to earliest move
    pub fn allowed_moves<'a>(
        &self,
        previous_moves: impl Iterator<Item = &'a ValidInputPlayerMoveType>,
    ) -> Vec<ValidInputPlayerMoveType> {
        use ValidInputPlayerMoveType::{Count, CountAndLayCard};
        let any_but = |expected: Time, say: fn(ValidCount) -> ValidInputPlayerMoveType| {
            Time::ALL
                .into_iter()
                .filter(|time| *time != expected)
                .map(|time| say(time.into()))
                .collect()
        };
        // what is turned round is the time: whether a card is laid with it stays as it is, and so
        // does a move without a time (the name of a rule, or a card without a word)
        match self.ordinary_move(previous_moves) {
            CountAndLayCard(ValidCount::Time(time)) if self.anything_but => {
                any_but(time, CountAndLayCard)
            }
            Count(ValidCount::Time(time)) if self.anything_but => any_but(time, Count),
            ordinary => vec![ordinary],
        }
    }

    /// returns Some if the move was correct, and None if incorrect
    /// the provided iterator must be reversed, in order from latest to earliest move
    pub fn process<'a>(
        &self,
        previous_moves: impl Iterator<Item = &'a ValidInputPlayerMoveType>,
        player_move: InputPlayerMove,
    ) -> Option<ValidInputPlayerMoveType> {
        let player_move = ValidInputPlayerMoveType::try_from(player_move).ok()?;
        self.allowed_moves(previous_moves)
            .contains(&player_move)
            .then_some(player_move)
    }

    pub fn set_next_move(&mut self, valid_move: ValidInputPlayerMoveType) {
        self.next_move = Some(valid_move);
    }
}

#[derive(Debug, Clone)]
pub struct TurnManager {
    starting_player: PlayerId,
    pub direction: PlayerDirection,
    pub next_player: Option<HashSet<PlayerId>>,
}

impl TurnManager {
    /// returns true if the player was correct, and false if incorrect
    pub fn process(
        &self,
        player: PlayerId,
        previous_player: Option<&PlayerId>,
        match_players: &MatchPlayers,
    ) -> bool {
        self.get_expected_players(previous_player, match_players)
            .contains(&player)
    }

    pub fn set_next_player(&mut self, player: PlayerId) {
        self.next_player = Some(HashSet::from([player]));
    }
    pub fn set_next_players(&mut self, players: HashSet<PlayerId>) {
        self.next_player = Some(players);
    }

    /// returns the next expected player, aka the player that is supposed to do the next move
    pub fn get_expected_players(
        &self,
        previous_player: Option<&PlayerId>,
        match_players: &MatchPlayers,
    ) -> HashSet<PlayerId> {
        if let Some(ref allowed_players) = self.next_player {
            return allowed_players.clone();
        }
        // a round is voided whenever a match player leaves, so the previous player is always seated
        let n_players = match_players.n_players() as isize;
        if let Some(previous_player) = previous_player
            && n_players > 0
            && let Some(previous_index) = match_players.get_index(previous_player)
            && let Some(next) = match_players
                .get((previous_index as isize + self.direction.0).rem_euclid(n_players) as usize)
        {
            HashSet::from([*next])
        } else {
            HashSet::from([self.starting_player])
        }
    }
}

/// provided as input for rules, made from destructuring ActionChain
pub struct ActionChainMoves {
    pub previous_moves: Vec<ValidInputPlayerMove>,
    pub turn_manager: TurnManager,
    pub move_manager: MoveManager,
}

/// What a player who got the rules wrong thinks comes next (bots act on these).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Misbelief {
    pub kind: MisbeliefKind,
    /// who they think moves next (sorted)
    pub players: Vec<PlayerId>,
    /// what they think that move is (sorted, never empty)
    pub moves: Vec<ValidInputPlayerMoveType>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MisbeliefKind {
    /// missed the rule that just triggered (e.g. kept counting forward after a time machine)
    Overlooked,
    /// two rules triggered and cancel out, but only one was noticed and applied
    DoubleRule,
    /// the card was misread (6/9, 3/8, 1/7, a similar-looking clock), and a rule seemed to apply
    Misread,
    /// a rule triggered, but the effect of a different rule was applied
    MixedUp,
}

/// The correct chain of actions in a state
#[derive(Debug, Clone)]
pub enum ActionChain {
    Moves {
        previous_moves: Vec<ValidInputPlayerMove>,
        turn_manager: TurnManager,
        move_manager: MoveManager,
    },
    Hit {
        // when this set becomes empty the round terminates
        players: HashSet<PlayerId>,
        hit_type: HitType,
        /// who has hit rightly already
        done: HashSet<PlayerId>,
    },
    /// a mistake was made, and waits to be reported: everyone hitting right does not end the round
    ReportError {
        errors: Vec<ActionError>,
        /// the round as if none of them had been made. Right moves within the reaction time carry it
        /// on, with the rules they trigger
        chain_before_first_error: Box<ActionChain>,
    },
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct ActionError {
    pub player: PlayerId,
    pub reason: ErrorReason,
    pub occured: DateTime<Utc>,
    /// what was expected instead, and why (filled in by the game right after judging)
    pub context: Option<ErrorContext>,
}

/// Why an action was wrong, like a compiler error with a traceback: the action, what was
/// expected right before it, and the rules (with what triggered them) that made it so.
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct ErrorContext {
    pub action: PlayerActionType,
    /// 1-based position of the action in the round
    pub action_number: usize,
    pub expected: ExpectedAction,
    /// the rules behind the expectation, most recent first; empty = plain counting
    pub causes: Vec<RuleCause>,
}

/// what the table expected right before the wrong action
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub enum ExpectedAction {
    /// one of `players` should make one of `moves`
    Move {
        players: Vec<PlayerId>,
        moves: Vec<InputPlayerMove>,
    },
    /// `players` still had to hit with `hit_type`
    Hit {
        players: Vec<PlayerId>,
        hit_type: HitType,
    },
    /// an earlier mistake was waiting to be reported
    ReportError,
}

impl From<Expectation> for ExpectedAction {
    fn from(expectation: Expectation) -> Self {
        match expectation {
            Expectation::Move { players, moves, .. } => ExpectedAction::Move {
                players,
                moves: moves.into_iter().map(InputPlayerMove::from).collect(),
            },
            Expectation::Hit {
                players, hit_type, ..
            } => ExpectedAction::Hit { players, hit_type },
            Expectation::Report => ExpectedAction::ReportError,
        }
    }
}

/// How the round counts and goes round: what a rule can change "from now on".
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Course {
    counts_backwards: bool,
    /// in half hours
    step: usize,
    turns_backwards: bool,
}

impl Course {
    pub fn of(turn_manager: &TurnManager, move_manager: &MoveManager) -> Self {
        let interval = move_manager.count_interval.0.get();
        Self {
            counts_backwards: interval < 0,
            step: interval.unsigned_abs(),
            turns_backwards: turn_manager.direction.0 < 0,
        }
    }
    /// as every round starts
    fn plain() -> Self {
        Self {
            counts_backwards: false,
            step: TimeInterval::ONEHOUR.0.get().unsigned_abs(),
            turns_backwards: false,
        }
    }
}

/// The rules behind a course that is not the plain one: each is kept while what it changed lasts
/// (two reversals cancel out: then there is no rule behind it any more).
#[derive(Debug, Clone, Default)]
pub struct LastingCauses {
    count_direction: Option<RuleCause>,
    count_step: Option<RuleCause>,
    turn_direction: Option<RuleCause>,
}

impl LastingCauses {
    /// notes the rule that changed the course
    pub fn changed(&mut self, before: Course, now: Course, note: &RuleCause) {
        let plain = Course::plain();
        let update = |cause: &mut Option<RuleCause>, changed: bool, is_plain: bool| {
            if changed {
                *cause = (!is_plain).then(|| note.clone());
            }
        };
        update(
            &mut self.count_direction,
            before.counts_backwards != now.counts_backwards,
            now.counts_backwards == plain.counts_backwards,
        );
        update(
            &mut self.count_step,
            before.step != now.step,
            now.step == plain.step,
        );
        update(
            &mut self.turn_direction,
            before.turns_backwards != now.turns_backwards,
            now.turns_backwards == plain.turns_backwards,
        );
    }

    /// those the next move follows from, most recent first; not where another rule has fixed it
    pub fn behind(&self, chain: &ActionChain) -> Vec<RuleCause> {
        let ActionChain::Moves {
            turn_manager,
            move_manager,
            ..
        } = chain
        else {
            return Vec::new();
        };
        let counted = move_manager.next_move.is_none();
        let in_turn = turn_manager.next_player.is_none();
        let mut causes: Vec<RuleCause> = [
            self.count_direction.as_ref().filter(|_| counted),
            self.count_step.as_ref().filter(|_| counted),
            self.turn_direction.as_ref().filter(|_| in_turn),
        ]
        .into_iter()
        .flatten()
        .cloned()
        .collect();
        causes.sort_by_key(|cause| std::cmp::Reverse(cause.activated_by.action_number));
        causes
    }
}

/// a rule that shaped an expectation, and what triggered it
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct RuleCause {
    pub rule_id: usize,
    pub criteria: String,
    pub effect: String,
    pub activated_by: RuleActivation,
    /// the rule matched together with another one, so neither applied (a double rule)
    pub cancelled: bool,
}

/// the move whose card (or call) triggered a rule
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct RuleActivation {
    pub player: PlayerId,
    pub action_number: usize,
    pub card: Option<Card>,
    pub said: Option<Count>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub enum RoundTerminationType {
    ErrorReported {
        reporter: PlayerId,
        // latest error maker in this vec is the loser of the round
        errors: Vec<ActionError>,
    },
    FaultyErrorReport(PlayerId),
    HitPileLast(PlayerId),
    FaultyWinDeclaration(PlayerId),
    /// nobody did the expected thing in time. Who loses depends on what was expected: the player(s)
    /// expected to move, every player that had not hit yet, or everyone when an error went unreported.
    /// The revealed cards are split between all of them.
    Timeout {
        losers: Vec<PlayerId>,
        /// what did not happen
        expected: ExpectedAction,
        /// the mistakes nobody reported, now that it is over
        unreported: Vec<ActionError>,
    },
    PlayerWonMatch(PlayerId),
    /// a match player left mid-round: nobody loses, the leaver's cards go to the pool and everyone
    /// else's revealed cards go back to the bottom of their own pile
    Voided {
        player_left: PlayerId,
    },
}
impl RoundTerminationType {
    /// the players who pick up the revealed cards (empty for a won match or a voided round)
    pub fn losers(&self) -> Vec<PlayerId> {
        match self {
            RoundTerminationType::ErrorReported { errors, .. } => errors
                .last()
                .map(|error| error.player)
                .into_iter()
                .collect(),
            RoundTerminationType::FaultyErrorReport(player)
            | RoundTerminationType::HitPileLast(player)
            | RoundTerminationType::FaultyWinDeclaration(player) => vec![*player],
            RoundTerminationType::Timeout { losers, .. } => losers.clone(),
            RoundTerminationType::PlayerWonMatch(_) | RoundTerminationType::Voided { .. } => {
                Vec::new()
            }
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
#[ts(export)]
pub enum ErrorReason {
    MoveOutOfTurn,
    InvalidMove,
    /// it was time to hit
    MoveInsteadOfHit,
    /// a mistake waited to be reported, and there had been time to notice it
    MoveAfterError,
    InvalidHit,
    InvalidHitType,
    /// they had hit already
    HitAgain,
    /// like `MoveAfterError`
    HitAfterError,
    InvalidWinDeclaration,
}

// maybe the advancement should be a rule effect in and of itself, that is inserted first out of all
// rule effects. Maybe they should be called purely RoundEffect or Effect instead, and runs all the
// time. And they only need to calculate the next move, as it will be always be run guaranteeing a
// next move even if no other effects are active. What speaks against this idea is that the advancement
// rule effect would store data that other effects should be able to modify. of course we could solve
// this by letting the effect stack as it's run make each effect insert some state that others can
// read and update, and after all are processed we run the effects in order. this would enable more
// flexibility in making really advanced meta rules.
//
// so the base effect would declare 2 fields and their current value, the next effect would maybe declare
// another one and modify the previous two, and then the next effect would not declare anything and modify
// some previous one. now all the arguments are set in stone. so the first effect has gotten the updated
// argument, and runs, and so on.
//
// but this generalization will only be useful if effects should be able to declare parameters which other
// effects can modify, and none of the existing crazytime rules require this high degree of flexibility,
// so i will skip this generalization for now and leave this comment here. For now we assume only the base
// rule effect can declare fields, with the fields being hardcoded, and represent it hardcoded as well,
// and not as an effect.

/// checks if self is ReportError and adds to its errors, else makes self ReportError
macro_rules! bail_error {
    ($self:expr, $error:expr) => {
        if let Self::ReportError { errors, .. } = $self {
            errors.push($error);
        } else {
            replace_with::replace_with_or_abort($self, |prev_self| Self::ReportError {
                errors: Vec::from([$error]),
                chain_before_first_error: Box::new(prev_self),
            });
        }
    };
}

impl ActionChain {
    /// the most recent error in this chain, if an error is waiting to be reported
    pub fn latest_error_mut(&mut self) -> Option<&mut ActionError> {
        match self {
            ActionChain::ReportError { errors, .. } => errors.last_mut(),
            _ => None,
        }
    }

    /// the mistakes waiting to be reported
    pub fn errors(&self) -> &[ActionError] {
        match self {
            Self::ReportError { errors, .. } => errors,
            _ => &[],
        }
    }

    /// how many cards were laid by mistake, whatever the mistake was, by the players in question
    pub fn wrong_cards(&self, by: impl Fn(PlayerId) -> bool) -> usize {
        self.errors()
            .iter()
            .filter(|error| by(error.player))
            .filter_map(|error| match error.context.as_ref()?.action {
                PlayerActionType::Move(player_move) => player_move.card(),
                _ => None,
            })
            .count()
    }

    /// the round as if no mistake had been made
    pub fn without_errors(&self) -> &Self {
        match self {
            Self::ReportError {
                chain_before_first_error,
                ..
            } => chain_before_first_error,
            chain => chain,
        }
    }
    pub fn without_errors_mut(&mut self) -> &mut Self {
        match self {
            Self::ReportError {
                chain_before_first_error,
                ..
            } => chain_before_first_error,
            chain => chain,
        }
    }

    /// everyone who had to hit has done so
    fn is_complete_pile(&self) -> bool {
        matches!(self, Self::Hit { players, .. } if players.is_empty())
    }

    /// what an action at this time is judged by: within the reaction time of the first error, the
    /// round as if it had not happened (nobody could have reacted to it). Once everyone has hit
    /// there, only the report is left to do
    pub fn judging(&mut self, settings: &ActiveGameSettings, time: DateTime<Utc>) -> &mut Self {
        let unseen = self
            .errors()
            .first()
            .is_some_and(|first| time - first.occured <= settings.expected_error_reaction_time);
        if unseen && !self.without_errors().is_complete_pile() {
            self.without_errors_mut()
        } else {
            self
        }
    }

    /// Judges one action. Returns how the round ends, if it does. A wrong action records an
    /// error (the chain then waits for a report); within `expected_error_reaction_time` of the
    /// first error, actions are judged as if it had not happened (they could not have reacted).
    pub fn process_action(
        &mut self,
        player_id: PlayerId,
        action: InputPlayerAction,
        settings: &ActiveGameSettings,
        match_players: &MatchPlayers,
        time: DateTime<Utc>,
    ) -> Option<RoundTerminationType> {
        let error = |reason| ActionError {
            player: player_id,
            reason,
            occured: time,
            context: None,
        };
        let mistake_waits = !self.errors().is_empty();
        let wrong_cards = self.wrong_cards(|player| player == player_id);
        match action {
            InputPlayerAction::Move(player_move) => {
                match self.judging(settings, time) {
                    // a move was expected
                    ActionChain::Moves {
                        previous_moves,
                        turn_manager,
                        move_manager,
                    } => {
                        let previous_player =
                            previous_moves.last().map(|prev_move| &prev_move.player);
                        if !turn_manager.process(player_id, previous_player, match_players) {
                            bail_error!(self, error(ErrorReason::MoveOutOfTurn));
                            return None;
                        }
                        let Some(valid_move_type) = move_manager.process(
                            previous_moves
                                .iter()
                                .rev()
                                .map(|prev_move| &prev_move.r#type),
                            player_move,
                        ) else {
                            bail_error!(self, error(ErrorReason::InvalidMove));
                            return None;
                        };
                        // what a rule fixed for this move is used up by the right move only: after
                        // a wrong one, the right player's own move is still judged by it
                        turn_manager.next_player = None;
                        move_manager.next_move = None;
                        move_manager.anything_but = false;
                        previous_moves.push(ValidInputPlayerMove {
                            player: player_id,
                            r#type: valid_move_type,
                        });
                    }
                    // a hit was expected
                    ActionChain::Hit { .. } => {
                        bail_error!(self, error(ErrorReason::MoveInsteadOfHit));
                    }
                    // an error waits to be reported, and the reaction time has passed
                    ActionChain::ReportError { errors, .. } => {
                        errors.push(error(ErrorReason::MoveAfterError));
                    }
                }
                None
            }
            InputPlayerAction::Hit(input_hit_type) => {
                match self.judging(settings, time) {
                    // a hit was expected
                    ActionChain::Hit {
                        players,
                        hit_type,
                        done,
                    } => {
                        if done.contains(&player_id) {
                            bail_error!(self, error(ErrorReason::HitAgain));
                            return None;
                        }
                        if !players.contains(&player_id) {
                            bail_error!(self, error(ErrorReason::InvalidHit));
                            return None;
                        }
                        if input_hit_type != *hit_type {
                            bail_error!(self, error(ErrorReason::InvalidHitType));
                            return None;
                        }
                        // removed only on a right hit: a player who hit the wrong way can still
                        // hit right later (though they keep the latest error)
                        players.remove(&player_id);
                        done.insert(player_id);
                        // (a mistake is still the latest one when everyone else hits right)
                        if players.is_empty() && !mistake_waits {
                            return Some(RoundTerminationType::HitPileLast(player_id));
                        }
                    }
                    // a move was expected
                    ActionChain::Moves { .. } => {
                        bail_error!(self, error(ErrorReason::InvalidHit));
                    }
                    // an error waits to be reported, and the reaction time has passed
                    ActionChain::ReportError { errors, .. } => {
                        errors.push(error(ErrorReason::HitAfterError));
                    }
                }
                None
            }
            // a win is declared in the player's turn, and ends the round either way
            InputPlayerAction::DeclareWin => match self.judging(settings, time) {
                ActionChain::Moves {
                    previous_moves,
                    turn_manager,
                    ..
                } => {
                    let previous_player = previous_moves.last().map(|prev_move| &prev_move.player);
                    if !turn_manager.process(player_id, previous_player, match_players) {
                        bail_error!(self, error(ErrorReason::MoveOutOfTurn));
                        return None;
                    }
                    // as if no mistake had been made, a card laid by one is still in the hand
                    if match_players.hand_len(&player_id) + wrong_cards == 0 {
                        Some(RoundTerminationType::PlayerWonMatch(player_id))
                    } else {
                        Some(RoundTerminationType::FaultyWinDeclaration(player_id))
                    }
                }
                _ => Some(RoundTerminationType::FaultyWinDeclaration(player_id)),
            },
            InputPlayerAction::ReportError => match self {
                ActionChain::ReportError { errors, .. } => {
                    Some(RoundTerminationType::ErrorReported {
                        reporter: player_id,
                        errors: errors.clone(),
                    })
                }
                _ => Some(RoundTerminationType::FaultyErrorReport(player_id)),
            },
        }
    }
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct RoundInfo {
    pub starting_player: PlayerId,
    started_at: DateTime<Utc>,
    player_actions: Vec<PlayerAction>,
    revealed_card_stacks: RevealedStacks,
}

/// in half an hour steps
/// supports negative numbers for backwards counting
#[derive(Debug, Copy, Clone)]
pub struct TimeInterval(pub NonZeroIsize);
impl TimeInterval {
    pub const MINUSTHREEHOURS: Self = Self(NonZeroIsize::new(-6).unwrap());
    pub const MINUSTWOHOURS: Self = Self(NonZeroIsize::new(-4).unwrap());
    pub const MINUSONEHOUR: Self = Self(NonZeroIsize::new(-2).unwrap());
    pub const MINUSTHIRTYMINUTES: Self = Self(NonZeroIsize::new(-1).unwrap());
    pub const THIRTYMINUTES: Self = Self(NonZeroIsize::new(1).unwrap());
    pub const ONEHOUR: Self = Self(NonZeroIsize::new(2).unwrap());
    pub const TWOHOURS: Self = Self(NonZeroIsize::new(4).unwrap());
    pub const THREEHOURS: Self = Self(NonZeroIsize::new(6).unwrap());

    pub fn toggle_direction(&mut self) {
        self.0 = -self.0
    }
    /// ignores negative values and uses the absolute value
    /// retains the interval direction
    pub fn set_step_size(&mut self, step_size: TimeInterval) {
        self.0 = NonZeroIsize::new(self.0.get().signum() * step_size.0.get().abs()).unwrap();
    }
}

#[derive(Debug, Clone, Copy, Eq, PartialEq, Hash, Serialize, Deserialize, TS)]
#[ts(export)]
pub enum Count {
    Zero,
    ZeroThirty,
    One,
    OneThirty,
    Two,
    TwoThirty,
    Three,
    ThreeThirty,
    Four,
    FourThirty,
    Five,
    FiveThirty,
    Six,
    SixThirty,
    Seven,
    SevenThirty,
    Eight,
    EightThirty,
    Nine,
    NineThirty,
    Ten,
    TenThirty,
    Eleven,
    ElevenThirty,
    Twelve,
    TwelveThirty,
    Thirteen,
    ThirteenThirty,
    Fourteen,
    FourteenThirty,
    Fifteen,
    FifteenThirty,
    Sixteen,
    SixteenThirty,
    Seventeen,
    SeventeenThirty,
    Eighteen,
    EighteenThirty,
    Nineteen,
    NineteenThirty,
    NameOfThisRule,
}
impl Count {
    /// every spoken time from 00:00 to 19:30, by half hours
    const TIMES: [Count; 40] = [
        Count::Zero,
        Count::ZeroThirty,
        Count::One,
        Count::OneThirty,
        Count::Two,
        Count::TwoThirty,
        Count::Three,
        Count::ThreeThirty,
        Count::Four,
        Count::FourThirty,
        Count::Five,
        Count::FiveThirty,
        Count::Six,
        Count::SixThirty,
        Count::Seven,
        Count::SevenThirty,
        Count::Eight,
        Count::EightThirty,
        Count::Nine,
        Count::NineThirty,
        Count::Ten,
        Count::TenThirty,
        Count::Eleven,
        Count::ElevenThirty,
        Count::Twelve,
        Count::TwelveThirty,
        Count::Thirteen,
        Count::ThirteenThirty,
        Count::Fourteen,
        Count::FourteenThirty,
        Count::Fifteen,
        Count::FifteenThirty,
        Count::Sixteen,
        Count::SixteenThirty,
        Count::Seventeen,
        Count::SeventeenThirty,
        Count::Eighteen,
        Count::EighteenThirty,
        Count::Nineteen,
        Count::NineteenThirty,
    ];

    /// half hours after 00:00, for a spoken time (not for the name of the rule)
    pub fn half_hours(&self) -> Option<usize> {
        Self::TIMES.iter().position(|count| count == self)
    }

    /// the spoken time `half_hours` half hours after 00:00, if it exists (00:00 to 19:30)
    pub fn from_half_hours(half_hours: isize) -> Option<Count> {
        usize::try_from(half_hours)
            .ok()
            .and_then(|i| Self::TIMES.get(i))
            .copied()
    }
}

impl From<Time> for Count {
    fn from(value: Time) -> Self {
        // Count starts at 00:00, Time at 01:00
        Self::TIMES[value.get_index() + 2]
    }
}

// same as InputPlayerMove but with cards revealed, and broadcast capabilities
#[derive(Debug, Clone, Copy, Serialize, TS)]
#[ts(export)]
pub enum PlayerMove {
    CountAndLayCard { card: Card, count: Count },
    Count(Count),
    LayCard(Card),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub enum InputPlayerAction {
    Move(InputPlayerMove),
    Hit(HitType),
    ReportError,
    DeclareWin,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, TS)]
#[ts(export)]
pub enum InputPlayerMove {
    CountAndLayCard(Count),
    Count(Count),
    LayCard,
}
#[derive(Debug, Clone)]
pub struct ValidInputPlayerMove {
    pub player: PlayerId,
    pub r#type: ValidInputPlayerMoveType,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum ValidInputPlayerMoveType {
    CountAndLayCard(ValidCount),
    Count(ValidCount),
    LayCard,
}
impl TryFrom<InputPlayerMove> for ValidInputPlayerMoveType {
    type Error = ();

    fn try_from(value: InputPlayerMove) -> Result<Self, Self::Error> {
        Ok(match value {
            InputPlayerMove::CountAndLayCard(count) => {
                ValidInputPlayerMoveType::CountAndLayCard(ValidCount::try_from(count)?)
            }
            InputPlayerMove::Count(count) => {
                ValidInputPlayerMoveType::Count(ValidCount::try_from(count)?)
            }
            InputPlayerMove::LayCard => ValidInputPlayerMoveType::LayCard,
        })
    }
}

#[derive(Debug, Clone, Copy, Eq, PartialEq, Hash, PartialOrd, Ord)]
pub enum ValidCount {
    Time(Time),
    NameOfThisRule,
}

impl TryFrom<Count> for ValidCount {
    type Error = ();

    fn try_from(value: Count) -> Result<Self, Self::Error> {
        Ok(match value {
            Count::NameOfThisRule => Self::NameOfThisRule,
            other => Self::Time(Time::try_from(&other)?),
        })
    }
}

impl From<Time> for ValidCount {
    fn from(value: Time) -> Self {
        Self::Time(value)
    }
}

impl ValidInputPlayerMoveType {
    pub fn get_count(&self) -> Option<&ValidCount> {
        match self {
            Self::CountAndLayCard(count) => Some(count),
            Self::Count(count) => Some(count),
            Self::LayCard => None,
        }
    }
}

impl InputPlayerAction {
    /// the action puts a card on the table
    pub fn lays_card(&self) -> bool {
        matches!(
            self,
            InputPlayerAction::Move(InputPlayerMove::CountAndLayCard(_) | InputPlayerMove::LayCard)
        )
    }
}

impl PlayerMove {
    /// the card laid, if any
    pub fn card(&self) -> Option<Card> {
        match self {
            PlayerMove::CountAndLayCard { card, .. } | PlayerMove::LayCard(card) => Some(*card),
            PlayerMove::Count(_) => None,
        }
    }

    /// the time (or phrase) said, if any
    pub fn count(&self) -> Option<Count> {
        match self {
            PlayerMove::CountAndLayCard { count, .. } | PlayerMove::Count(count) => Some(*count),
            PlayerMove::LayCard(_) => None,
        }
    }
}

impl InputPlayerMove {
    pub fn get_count(&self) -> Option<Count> {
        match self {
            InputPlayerMove::CountAndLayCard(count) => Some(*count),
            InputPlayerMove::Count(count) => Some(*count),
            InputPlayerMove::LayCard => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct PlayerAction {
    pub player_id: PlayerId,
    pub time: DateTime<Utc>,
    pub r#type: PlayerActionType,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub enum PlayerActionType {
    Move(PlayerMove),
    Hit(HitType),
    ReportError,
    DeclareWin,
}

/// the index offset to use
#[derive(Debug, Copy, Clone)]
pub struct PlayerDirection(pub isize);

impl PlayerDirection {
    pub const FORWARD: Self = Self(1);
    pub const REVERSE: Self = Self(-1);

    pub fn toggle_direction(&mut self) {
        self.0 = -self.0
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, Eq, PartialEq, TS)]
#[ts(export)]
pub enum HitType {
    // hit with right hand
    Single,
    // hit with both hands
    Double,
    // hit with right hand upside down
    UpsideDown,
}

impl From<ValidCount> for Count {
    fn from(value: ValidCount) -> Self {
        match value {
            ValidCount::Time(time) => Count::from(time),
            ValidCount::NameOfThisRule => Count::NameOfThisRule,
        }
    }
}

impl From<ValidInputPlayerMoveType> for InputPlayerMove {
    fn from(value: ValidInputPlayerMoveType) -> Self {
        match value {
            ValidInputPlayerMoveType::CountAndLayCard(count) => Self::CountAndLayCard(count.into()),
            ValidInputPlayerMoveType::Count(count) => Self::Count(count.into()),
            ValidInputPlayerMoveType::LayCard => Self::LayCard,
        }
    }
}

impl ActionChainMoves {
    pub fn into_chain(self) -> ActionChain {
        ActionChain::Moves {
            previous_moves: self.previous_moves,
            turn_manager: self.turn_manager,
            move_manager: self.move_manager,
        }
    }
}

/// What the server currently considers correct. Never sent to clients (players must work it out
/// themselves); used for timeouts and by the dev bots.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Expectation {
    /// one of `players` should make one of `moves` (both sorted, never empty)
    Move {
        players: Vec<PlayerId>,
        moves: Vec<ValidInputPlayerMoveType>,
        /// what plain counting (ignoring any special rule) would say
        natural: ValidInputPlayerMoveType,
    },
    /// every player in `players` (sorted) still has to hit with `hit_type`; `done` have hit already
    Hit {
        players: Vec<PlayerId>,
        hit_type: HitType,
        done: usize,
    },
    /// an error has been made and someone should report it
    Report,
}

impl ActionChain {
    pub fn expectation(&self, match_players: &MatchPlayers) -> Expectation {
        match self {
            ActionChain::Moves {
                previous_moves,
                turn_manager,
                move_manager,
            } => {
                let previous_player = previous_moves.last().map(|prev| &prev.player);
                let mut players: Vec<PlayerId> = turn_manager
                    .get_expected_players(previous_player, match_players)
                    .into_iter()
                    .collect();
                players.sort();
                let natural = ValidInputPlayerMoveType::CountAndLayCard(ValidCount::Time(
                    move_manager.get_next_expected_time(
                        previous_moves.iter().rev().map(|prev| &prev.r#type),
                    ),
                ));
                let moves = move_manager
                    .allowed_moves(previous_moves.iter().rev().map(|prev| &prev.r#type));
                Expectation::Move {
                    players,
                    moves,
                    natural,
                }
            }
            ActionChain::Hit {
                players,
                hit_type,
                done,
            } => {
                let mut players: Vec<PlayerId> = players.iter().copied().collect();
                players.sort();
                Expectation::Hit {
                    players,
                    hit_type: *hit_type,
                    done: done.len(),
                }
            }
            ActionChain::ReportError { .. } => Expectation::Report,
        }
    }
}

#[cfg(test)]
mod tests {
    use rand::SeedableRng;

    use super::*;
    use crate::game::{LobbySettings, r#match::MatchState};

    const SAY_ONE: InputPlayerMove = InputPlayerMove::CountAndLayCard(Count::One);
    const SAY_FIVE: InputPlayerMove = InputPlayerMove::CountAndLayCard(Count::Five);

    /// three players; a rule has fixed that player 2 moves next (plain turn order: player 0) and
    /// says 5 o'clock (plain counting: 1). Makes these moves, each this many ms after the start,
    /// and returns whose moves were judged wrong.
    fn judged_wrong(moves: &[(usize, InputPlayerMove, i64)]) -> Vec<(PlayerId, ErrorReason)> {
        let players: Vec<PlayerId> = (0..3).map(PlayerId::from).collect();
        let mut rng = rand::rngs::StdRng::seed_from_u64(1);
        let state = MatchState::new(players.clone(), Some(3), &mut rng).unwrap();
        let settings = ActiveGameSettings::from(&LobbySettings::default());
        let start = Utc::now();
        let mut chain = RoundState::new(players[0], start).action_chain;
        let ActionChain::Moves {
            turn_manager,
            move_manager,
            ..
        } = &mut chain
        else {
            unreachable!()
        };
        turn_manager.set_next_player(players[2]);
        move_manager.set_next_move(ValidInputPlayerMoveType::CountAndLayCard(ValidCount::Time(
            Time::Five,
        )));
        for (player, player_move, ms) in moves {
            let ended = chain.process_action(
                players[*player],
                InputPlayerAction::Move(*player_move),
                &settings,
                &state.players,
                start + chrono::Duration::milliseconds(*ms),
            );
            assert!(ended.is_none());
        }
        match chain {
            ActionChain::ReportError { errors, .. } => errors
                .into_iter()
                .map(|error| (error.player, error.reason))
                .collect(),
            _ => Vec::new(),
        }
    }

    /// someone jumps in while a rule has fixed who moves next: the right player, moving before
    /// they could react to it, made no mistake
    #[test]
    fn a_right_move_within_the_reaction_time_is_no_mistake() {
        let intruder = (PlayerId::from(1), ErrorReason::MoveOutOfTurn);
        assert_eq!(judged_wrong(&[(2, SAY_FIVE, 0)]), []);
        assert_eq!(
            judged_wrong(&[(1, SAY_ONE, 0), (2, SAY_FIVE, 1500)]),
            [intruder]
        );
    }

    /// with time to react, going on as if nothing happened is a mistake too
    #[test]
    fn a_right_move_after_the_reaction_time_is_a_mistake() {
        assert_eq!(
            judged_wrong(&[(1, SAY_ONE, 0), (2, SAY_FIVE, 2500)]),
            [
                (PlayerId::from(1), ErrorReason::MoveOutOfTurn),
                (PlayerId::from(2), ErrorReason::MoveAfterError)
            ]
        );
    }

    /// the right player saying the wrong time does not make their turn anyone else's
    #[test]
    fn a_wrong_time_does_not_pass_the_turn_on() {
        assert_eq!(
            judged_wrong(&[(2, SAY_ONE, 0), (0, SAY_ONE, 500)]),
            [
                (PlayerId::from(2), ErrorReason::InvalidMove),
                (PlayerId::from(0), ErrorReason::MoveOutOfTurn)
            ]
        );
    }

    /// what a rule fixed holds for one move: after it, plain turn order and counting again
    #[test]
    fn the_right_move_uses_up_what_a_rule_fixed() {
        let say_six = InputPlayerMove::CountAndLayCard(Count::Six);
        assert_eq!(judged_wrong(&[(2, SAY_FIVE, 0), (0, say_six, 100)]), []);
    }

    /// everyone has to hit with one hand. Makes these hits (each this many ms after the first),
    /// and returns how the round ends: by itself, or by a report.
    fn after_hits(hits: &[(usize, HitType, i64)]) -> RoundTerminationType {
        let players: Vec<PlayerId> = (0..3).map(PlayerId::from).collect();
        let mut rng = rand::rngs::StdRng::seed_from_u64(1);
        let state = MatchState::new(players.clone(), Some(3), &mut rng).unwrap();
        let settings = ActiveGameSettings::from(&LobbySettings::default());
        let start = Utc::now();
        let mut chain = ActionChain::Hit {
            players: players.iter().copied().collect(),
            hit_type: HitType::Single,
            done: HashSet::new(),
        };
        let mut act = |player: usize, action, ms| {
            let time = start + chrono::Duration::milliseconds(ms);
            chain.process_action(players[player], action, &settings, &state.players, time)
        };
        hits.iter()
            .find_map(|(player, hit, ms)| act(*player, InputPlayerAction::Hit(*hit), *ms))
            .or_else(|| act(0, InputPlayerAction::ReportError, 6000))
            .unwrap()
    }

    /// a mistake keeps the round open: hitting right afterwards does not make up for it, neither for
    /// whoever made it nor at the cost of the last one to hit
    #[test]
    fn a_complete_pile_does_not_end_the_round_while_a_mistake_waits() {
        use HitType::{Double, Single};
        for (hits, loser) in [
            (
                [
                    (0, Double, 0),
                    (1, Single, 400),
                    (2, Single, 800),
                    (0, Single, 1500),
                ],
                0,
            ),
            (
                [
                    (0, Double, 0),
                    (0, Single, 1000),
                    (1, Single, 1100),
                    (2, Single, 1500),
                ],
                0,
            ),
        ] {
            let end = after_hits(&hits);
            assert!(
                matches!(end, RoundTerminationType::ErrorReported { .. }),
                "{end:?}"
            );
            assert_eq!(end.losers(), [PlayerId::from(loser)]);
        }
        let right = [(0, Single, 0), (1, Single, 400), (2, Single, 800)];
        assert!(
            matches!(after_hits(&right), RoundTerminationType::HitPileLast(last) if last == PlayerId::from(2))
        );
    }

    /// the wrong hand never completes the pile: it waits for a report, and the latest one loses
    #[test]
    fn the_last_to_hit_with_the_wrong_hand_loses() {
        let end = after_hits(&[
            (0, HitType::Single, 0),
            (1, HitType::Double, 500),
            (2, HitType::Double, 900),
        ]);
        assert!(matches!(end, RoundTerminationType::ErrorReported { .. }));
        assert_eq!(end.losers(), [PlayerId::from(2)]);
    }

    /// what each wrong hit is called
    #[test]
    fn a_wrong_hit_has_its_own_reason() {
        use HitType::{Double, Single};
        let reasons = |hits: &[(usize, HitType, i64)]| match after_hits(hits) {
            RoundTerminationType::ErrorReported { errors, .. } => errors
                .into_iter()
                .map(|error| error.reason)
                .collect::<Vec<_>>(),
            other => panic!("{other:?}"),
        };
        assert_eq!(
            reasons(&[(0, Single, 0), (0, Single, 1200)]),
            [ErrorReason::HitAgain]
        );
        // a wrong hand is made up for by a right one, which is not hitting again
        assert_eq!(
            reasons(&[(0, Double, 0), (0, Single, 1200)]),
            [ErrorReason::InvalidHitType]
        );
        assert_eq!(
            reasons(&[(0, Double, 0), (1, Single, 3000)]),
            [ErrorReason::InvalidHitType, ErrorReason::HitAfterError]
        );
    }
}
