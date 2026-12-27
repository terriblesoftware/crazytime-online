//! Computer players with human-like behaviour.
//!
//! Bots read the server's own [`Expectation`] (no game rules are duplicated here) and then behave
//! like a person at the table would:
//! - reaction times are log-normal: mostly quick, sometimes a long hesitation;
//! - a hit is not always spotted: whoever spots it hits first, and the rest *follow the crowd*
//!   quickly once they see hands on the stop card (the more hands, the faster);
//! - moves follow what the bot *believes* the rules are: after each card the server lists the
//!   wrong beliefs a person could hold (the rule that just triggered overlooked, a mixed-up rule,
//!   one half of a double rule, a misread card), and a bot sometimes acts on one of them; this can
//!   even make it move out of turn. The only other slip is counting past the wrap (13:00 after
//!   12:30, 00:30 before 01:00); no random wrong times;
//! - slips get likelier the more rules are active ("pressure");
//! - wrong hits only come from real confusion: the server lists what a confused person might hit
//!   after each move (a misread card, mixed-up rules, an unnoticed double rule); bots never slap
//!   the table out of nowhere, and only use the wrong hand when another rule hits that way;
//! - the lobby adds the ping of the slowest player at the table to every reaction (not at level ∞):
//!   a bot would otherwise see a card before it has reached the people, and hit without any delay;
//! - each bot independently notices (or misses) an error, so reports race like real ones.
//!
//! Hosts can add bots unless the server runs with `CRAZYTIME_BOTS=0`.

use std::time::Duration;

use rand::{Rng, RngExt, seq::IndexedRandom};
use serde::{Deserialize, Deserializer, Serialize, Serializer, de::Error};
use ts_rs::TS;

use crate::{
    card::Time,
    game::round::{
        Count, Expectation, HitType, InputPlayerAction, InputPlayerMove, Misbelief, MisbeliefKind,
        ValidCount, ValidInputPlayerMoveType,
    },
    lobby::PlayerId,
};

/// How good a bot is at one side of playing: 1.0 (slow, or forgetful) to 5.0 (hard to beat) in steps
/// of a tenth, and past them ∞ (as good as instant, or never wrong). On the wire a number, or
/// "Infinite".
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, TS)]
#[ts(export, type = "number | \"Infinite\"")]
pub enum BotLevel {
    /// 10 to 50
    Tenths(u8),
    Infinite,
}

impl BotLevel {
    pub const LOWEST: Self = Self::Tenths(10);
    pub const HIGHEST: Self = Self::Tenths(50);
}

#[derive(Serialize, Deserialize)]
#[serde(untagged)]
enum WireLevel {
    Number(f64),
    Name(LevelName),
}

/// up to version 0.1.0 there were just four levels and ∞: pages from then still send them, and
/// written games have them
#[derive(Serialize, Deserialize)]
enum LevelName {
    Level1,
    Level2,
    Level3,
    Level4,
    Infinite,
}

impl Serialize for BotLevel {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        match self {
            Self::Tenths(tenths) => WireLevel::Number(f64::from(*tenths) / 10.0),
            Self::Infinite => WireLevel::Name(LevelName::Infinite),
        }
        .serialize(serializer)
    }
}

impl<'de> Deserialize<'de> for BotLevel {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Ok(match WireLevel::deserialize(deserializer)? {
            WireLevel::Number(level) if (1.0..=5.0).contains(&level) => {
                Self::Tenths((level * 10.0).round() as u8)
            }
            WireLevel::Number(_) => return Err(D::Error::custom("a bot's level is from 1 to 5")),
            WireLevel::Name(LevelName::Level1) => Self::Tenths(18),
            WireLevel::Name(LevelName::Level2) => Self::Tenths(27),
            WireLevel::Name(LevelName::Level3) => Self::Tenths(36),
            WireLevel::Name(LevelName::Level4) => Self::Tenths(45),
            WireLevel::Name(LevelName::Infinite) => Self::Infinite,
        })
    }
}

/// How well a bot plays: two levels that can be set apart (a slow bot that is never wrong, a quick
/// careless one). A bot "of level 3" has 3 in both.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct BotSkill {
    /// how seldom it slips, overlooks or mixes up rules, and how surely it spots hits and errors
    pub accuracy: BotLevel,
    /// how quickly it moves, hits, follows and reports
    pub speed: BotLevel,
}

impl BotSkill {
    pub const fn even(level: BotLevel) -> Self {
        Self {
            accuracy: level,
            speed: level,
        }
    }
}

/// a person (or a bot like one) hesitates at most this long: within the default turn limit, also
/// with the slowest ping a bot waits for
const LONGEST_MS: f64 = 9000.0;

/// How quick bots are at some levels (in tenths); between two of them a bot is in between.
/// Median reaction times for a move, a hit, following others who hit, and a report (ms), and their
/// spread. (1.8, 2.7, 3.6 and 4.5 were the levels 1 to 4 of version 0.1.0.)
const SPEED: [(u8, [f64; 5]); 6] = [
    (10, [3000.0, 3600.0, 1700.0, 5600.0, 0.5]),
    (18, [2400.0, 2800.0, 1250.0, 4200.0, 0.45]),
    (27, [1900.0, 2200.0, 950.0, 3400.0, 0.45]),
    (36, [1300.0, 1600.0, 700.0, 2600.0, 0.38]),
    (45, [900.0, 1150.0, 500.0, 1900.0, 0.3]),
    (50, [650.0, 850.0, 370.0, 1400.0, 0.27]),
];

/// The same for how accurate they are: see the fields of [`BotPolicy`], from `mistake` on.
const ACCURACY: [(u8, [f64; 6]); 6] = [
    (10, [0.1, 0.03, 0.5, 0.4, 0.22, 0.13]),
    (18, [0.06, 0.02, 0.35, 0.55, 0.35, 0.08]),
    (27, [0.035, 0.012, 0.18, 0.75, 0.55, 0.03]),
    (36, [0.015, 0.006, 0.07, 0.9, 0.8, 0.012]),
    (45, [0.006, 0.003, 0.02, 0.97, 0.95, 0.004]),
    (50, [0.002, 0.001, 0.007, 0.99, 0.99, 0.0015]),
];

/// the values at a level: from one level to the next they change by the same factor all the way
fn between<const N: usize>(table: &[(u8, [f64; N])], tenths: u8) -> [f64; N] {
    let next = table
        .iter()
        .position(|(level, _)| *level > tenths)
        .unwrap_or(table.len() - 1)
        .max(1);
    let ((low, from), (high, to)) = (table[next - 1], table[next]);
    let part = (f64::from(tenths) - f64::from(low)) / f64::from(high - low);
    std::array::from_fn(|i| from[i] * (to[i] / from[i]).powf(part.clamp(0.0, 1.0)))
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct BotPolicy {
    // ---- speed
    /// median reaction times (ms)
    pub move_ms: f64,
    /// spotting a hit yourself, before anyone else has hit
    pub hit_ms: f64,
    /// following once someone else has hit
    pub follow_ms: f64,
    pub report_ms: f64,
    /// spread of the log-normal reaction time
    pub sigma: f64,
    // ---- accuracy
    /// chance to count past the wrap when the count wraps (13:00 instead of 01:00)
    pub mistake: f64,
    /// extra mistake chance per active rule beyond the two defaults
    pub pressure: f64,
    /// chance to overlook a rule that just triggered and move as if it had not
    pub rule_blindness: f64,
    /// chance to spot a hit before anyone else has hit
    pub notice: f64,
    /// chance to notice an error at each look
    pub vigilance: f64,
    /// chance to act on a confusing moment (misread card, mixed-up rules, unnoticed double rule)
    pub confusion: f64,
}

impl BotPolicy {
    /// a policy from its two tables: the speed level sets the reaction times, the accuracy level
    /// the chances to slip and to notice
    pub fn new(skill: BotSkill) -> Self {
        let [move_ms, hit_ms, follow_ms, report_ms, sigma] = match skill.speed {
            BotLevel::Tenths(tenths) => between(&SPEED, tenths),
            // not human: well under a tenth of a second
            BotLevel::Infinite => [80.0, 70.0, 60.0, 90.0, 0.08],
        };
        let [
            mistake,
            pressure,
            rule_blindness,
            notice,
            vigilance,
            confusion,
        ] = match skill.accuracy {
            BotLevel::Tenths(tenths) => between(&ACCURACY, tenths),
            // flawless: never slips, overlooks, misreads or gets confused, always notices a hit and an
            // error at its first look
            BotLevel::Infinite => [0.0, 0.0, 0.0, 1.0, 1.0, 0.0],
        };
        Self {
            move_ms,
            hit_ms,
            follow_ms,
            report_ms,
            sigma,
            mistake,
            pressure,
            rule_blindness,
            notice,
            vigilance,
            confusion,
        }
    }

    /// the same level for both
    pub fn even(level: BotLevel) -> Self {
        Self::new(BotSkill::even(level))
    }

    /// log-normal around `median_ms`, clamped to a humanly possible range (level ∞ is not human:
    /// its floor is its own median, under 120 ms)
    fn reaction(&self, median_ms: f64, rng: &mut impl Rng) -> Duration {
        // Box-Muller standard normal
        let u1: f64 = rng.random_range(f64::EPSILON..1.0);
        let u2: f64 = rng.random_range(0.0..1.0);
        let z = (-2.0 * u1.ln()).sqrt() * (std::f64::consts::TAU * u2).cos();
        let ms = (median_ms * (self.sigma * z).exp())
            .clamp(median_ms * 0.35, (median_ms * 3.5).min(LONGEST_MS));
        Duration::from_millis(ms.max(median_ms.min(120.0)) as u64)
    }

    /// following the crowd: quick, tight, and quicker the more hands are already down
    fn follow(&self, view: &BotView, rng: &mut impl Rng) -> Duration {
        let crowd = view.crowd();
        let tight = Self {
            sigma: self.sigma * 0.6,
            ..*self
        };
        tight.reaction(self.follow_ms * (1.0 - 0.3 * crowd), rng)
    }

    /// level ∞ is not human, and does not pretend to be
    pub fn like_a_person(&self) -> bool {
        self.follow_ms >= 120.0
    }

    fn mistake_chance(&self, active_rules: usize) -> f64 {
        (self.mistake + self.pressure * active_rules.saturating_sub(2) as f64).clamp(0.0, 0.9)
    }

    /// confusion grows with the number of rules in play, like mistakes do
    fn confusion_chance(&self, active_rules: usize) -> f64 {
        (self.confusion * (1.0 + 0.15 * active_rules.saturating_sub(2) as f64)).clamp(0.0, 0.9)
    }

    /// chance to act on a wrong belief of this kind: missing a rule is the common mistake,
    /// misreading a card rarer, and mixing up which effect belongs to a rule rarer still
    fn belief_chance(&self, kind: MisbeliefKind, active_rules: usize) -> f64 {
        let confusion = self.confusion_chance(active_rules);
        match kind {
            MisbeliefKind::Overlooked => self.rule_blindness,
            MisbeliefKind::DoubleRule => (self.rule_blindness * 1.5).min(0.9),
            MisbeliefKind::Misread => confusion,
            MisbeliefKind::MixedUp => confusion * 0.25,
        }
    }
}

/// what a bot has decided to do when its think-timer fires
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BotPlan {
    /// look at the table again and do the right (or a plausible wrong) thing
    Respond,
    /// saw others hit and is following; reacts once, no matter how many more hands come down
    Follow,
    /// a confused reaction decided at the moment of confusion
    Overreact(InputPlayerAction),
}

/// what the bot can see when deciding
#[derive(Debug, Clone, Copy)]
pub struct BotView<'a> {
    pub bot: PlayerId,
    pub expectation: &'a Expectation,
    pub hand_is_empty: bool,
    pub active_rules: usize,
    /// hits a confused player might make after the latest move, and why
    /// (see `RoundState::tempting_hits`)
    pub tempting: &'a [(HitType, MisbeliefKind)],
    /// a move was just made: the moment people look at the new card and might get confused
    pub fresh_move: bool,
    /// wrong beliefs about the next move (see `RoundState::misbeliefs`)
    pub misbeliefs: &'a [Misbelief],
    /// the last spoken time this round
    pub last_said: Option<Time>,
    /// who made the latest action (after a mistake, the one who made it)
    pub last_actor: Option<PlayerId>,
}

impl BotView<'_> {
    /// how much of the hitting is done, when a hit is due: 0 = nobody has hit yet .. 1 = everyone who
    /// should (which may be only some of the table)
    pub fn crowd(&self) -> f64 {
        match self.expectation {
            Expectation::Hit { players, done, .. } => {
                *done as f64 / (done + players.len()).max(1) as f64
            }
            _ => 0.0,
        }
    }
}

fn concerns(view: &BotView) -> bool {
    match view.expectation {
        Expectation::Move { players, .. } => players.first() == Some(&view.bot),
        Expectation::Hit { players, .. } => players.contains(&view.bot),
        Expectation::Report => true,
    }
}

/// When (and with what plan) the bot acts next, or `None` if it stays still for now.
pub fn plan(view: &BotView, policy: &BotPolicy, rng: &mut impl Rng) -> Option<(Duration, BotPlan)> {
    match view.expectation {
        Expectation::Move { .. } if concerns(view) => {
            Some((policy.reaction(policy.move_ms, rng), BotPlan::Respond))
        }
        Expectation::Move { .. } => confused(view, policy, rng),
        Expectation::Hit { .. } if !concerns(view) => None,
        Expectation::Hit { .. } if view.crowd() > 0.0 => {
            Some((policy.follow(view, rng), BotPlan::Follow))
        }
        // nobody has hit yet: only a bot that spots it goes first
        Expectation::Hit { .. } if rng.random_bool(policy.notice) => {
            Some((policy.reaction(policy.hit_ms, rng), BotPlan::Respond))
        }
        // didn't see it: if it is the bot's turn as far as it knows, it plays on
        Expectation::Hit { .. } => play_on(view, policy, rng),
        // whoever just made the mistake believes it was right, and does not report it
        Expectation::Report if view.last_actor == Some(view.bot) => None,
        Expectation::Report => Some((policy.reaction(policy.report_ms, rng), BotPlan::Respond)),
    }
}

/// a move made on a wrong belief that it is the bot's turn (when a hit or another player is due)
fn play_on(view: &BotView, policy: &BotPolicy, rng: &mut impl Rng) -> Option<(Duration, BotPlan)> {
    if !view.fresh_move || view.hand_is_empty {
        return None;
    }
    let belief = view
        .misbeliefs
        .iter()
        .filter(|belief| belief.players.contains(&view.bot))
        .find(|belief| rng.random_bool(policy.belief_chance(belief.kind, view.active_rules)))?;
    let chosen = *belief.moves.choose(rng)?;
    Some((
        policy.reaction(policy.move_ms, rng),
        BotPlan::Overreact(InputPlayerAction::Move(InputPlayerMove::from(chosen))),
    ))
}

/// a confused reaction to the move that was just made, if any
fn confused(view: &BotView, policy: &BotPolicy, rng: &mut impl Rng) -> Option<(Duration, BotPlan)> {
    if !view.fresh_move {
        return None;
    }
    // thinking it is its own turn
    if let Some(out_of_turn) = play_on(view, policy, rng) {
        return Some(out_of_turn);
    }
    if view.tempting.is_empty() {
        return None;
    }
    let believed = view
        .tempting
        .iter()
        .find(|(_, kind)| rng.random_bool(policy.belief_chance(*kind, view.active_rules)));
    if let Some((hit, _)) = believed {
        return Some((
            policy.reaction(policy.hit_ms, rng),
            BotPlan::Overreact(InputPlayerAction::Hit(*hit)),
        ));
    }
    // or the opposite: thinking the player missed a rule and crying error
    rng.random_bool(policy.confusion_chance(view.active_rules) * 0.15)
        .then(|| {
            (
                policy.reaction(policy.report_ms, rng),
                BotPlan::Overreact(InputPlayerAction::ReportError),
            )
        })
}

/// A quicker reaction for a bot that is still waiting while others hit, if it beats `remaining`.
pub fn follow_sooner(
    view: &BotView,
    policy: &BotPolicy,
    remaining: Duration,
    rng: &mut impl Rng,
) -> Option<Duration> {
    if !matches!(view.expectation, Expectation::Hit { .. }) || !concerns(view) {
        return None;
    }
    if view.crowd() == 0.0 {
        return None;
    }
    let follow = policy.follow(view, rng);
    (follow < remaining).then_some(follow)
}

/// The action for a plan whose timer just fired, or `None` if there is nothing to do (anymore).
pub fn act(
    view: &BotView,
    plan: &BotPlan,
    policy: &BotPolicy,
    rng: &mut impl Rng,
) -> Option<InputPlayerAction> {
    if let BotPlan::Overreact(action) = plan {
        // only while the moment lasts: nothing else happened, and the bot is not expected anyway
        let still = !matches!(view.expectation, Expectation::Report)
            && !(matches!(view.expectation, Expectation::Move { .. }) && concerns(view));
        return still.then(|| action.clone());
    }
    if !concerns(view) {
        return None;
    }
    match view.expectation {
        Expectation::Move { moves, .. } => {
            if view.hand_is_empty {
                return Some(InputPlayerAction::DeclareWin);
            }
            // acting on a wrong belief about the rules (the bot is the one moving in it too)
            for belief in view.misbeliefs {
                if belief.players.contains(&view.bot)
                    && rng.random_bool(policy.belief_chance(belief.kind, view.active_rules))
                {
                    let chosen = *belief.moves.choose(rng)?;
                    return Some(InputPlayerAction::Move(InputPlayerMove::from(chosen)));
                }
            }
            let correct = *moves.choose(rng)?;
            if let Some(slip) = wrap_slip(correct, view.last_said)
                && rng.random_bool(policy.mistake_chance(view.active_rules))
            {
                return Some(InputPlayerAction::Move(InputPlayerMove::CountAndLayCard(
                    slip,
                )));
            }
            Some(InputPlayerAction::Move(InputPlayerMove::from(correct)))
        }
        Expectation::Hit { hit_type, .. } => {
            // the wrong hand only when another rule in play hits that way
            let wrong = view.tempting.iter().find(|(other, kind)| {
                other != hit_type
                    && rng.random_bool(policy.belief_chance(*kind, view.active_rules) * 0.6)
            });
            Some(InputPlayerAction::Hit(
                wrong.map_or(*hit_type, |(other, _)| *other),
            ))
        }
        // every look is a chance to notice; missing it now means looking again later
        Expectation::Report => rng
            .random_bool(policy.vigilance)
            .then_some(InputPlayerAction::ReportError),
    }
}

/// Counting past the wrap, the one slip people make on their own: 13:00 instead of 01:00 after
/// 12:30, or 00:30 instead of 12:30 before 01:00 when counting backwards. `None` when the
/// correct count does not wrap.
fn wrap_slip(correct: ValidInputPlayerMoveType, last_said: Option<Time>) -> Option<Count> {
    let ValidInputPlayerMoveType::CountAndLayCard(ValidCount::Time(next)) = correct else {
        return None;
    };
    let last = last_said?;
    // the step as counted, -11.5h..+12h in half hours
    let mut step = next.get_index() as isize - last.get_index() as isize;
    if step > 12 {
        step -= 24;
    } else if step <= -12 {
        step += 24;
    }
    // Time::One is 2 half hours after 00:00
    let unwrapped = last.get_index() as isize + 2 + step;
    let wrapped = next.get_index() as isize + 2;
    (unwrapped != wrapped)
        .then(|| Count::from_half_hours(unwrapped))
        .flatten()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::game::round::Count;
    use rand::{SeedableRng, rngs::StdRng};

    fn three() -> ValidInputPlayerMoveType {
        ValidInputPlayerMoveType::CountAndLayCard(ValidCount::Time(Time::Three))
    }

    fn exp_move(players: &[usize]) -> Expectation {
        Expectation::Move {
            players: players.iter().copied().map(PlayerId::from).collect(),
            moves: vec![three()],
            natural: three(),
        }
    }

    /// a hit all four at the table should make
    fn exp_hit(pending: &[usize], hit_type: HitType) -> Expectation {
        Expectation::Hit {
            players: pending.iter().copied().map(PlayerId::from).collect(),
            hit_type,
            done: 4 - pending.len(),
        }
    }

    fn view(bot: usize, expectation: &Expectation) -> BotView<'_> {
        BotView {
            bot: PlayerId::from(bot),
            expectation,
            hand_is_empty: false,
            active_rules: 2,
            tempting: &[],
            fresh_move: true,
            misbeliefs: &[],
            last_said: None,
            last_actor: None,
        }
    }

    #[test]
    fn the_bot_that_erred_does_not_report_itself() {
        let mut rng = StdRng::seed_from_u64(9);
        let report = Expectation::Report;
        let mut erred = view(1, &report);
        erred.last_actor = Some(PlayerId::from(1));
        assert!(plan(&erred, &PERFECT, &mut rng).is_none());
        assert!(plan(&view(2, &report), &PERFECT, &mut rng).is_some());
    }

    #[test]
    fn level_infinity_reacts_at_once() {
        let mut rng = StdRng::seed_from_u64(8);
        let policy = BotPolicy::even(BotLevel::Infinite);
        for median in [policy.move_ms, policy.hit_ms, policy.report_ms] {
            for _ in 0..200 {
                let ms = policy.reaction(median, &mut rng).as_millis();
                assert!(ms < 130, "{ms} ms");
            }
        }
        // and the people-like levels never react faster than a person can
        let level4 = BotPolicy::even(BotLevel::Tenths(45));
        assert!((0..200).all(|_| level4.reaction(level4.follow_ms, &mut rng).as_millis() >= 120));
    }

    /// quick, and never wrong
    const PERFECT: BotPolicy = BotPolicy {
        move_ms: 900.0,
        hit_ms: 1150.0,
        follow_ms: 500.0,
        report_ms: 1900.0,
        sigma: 0.3,
        mistake: 0.0,
        pressure: 0.0,
        rule_blindness: 0.0,
        notice: 1.0,
        vigilance: 1.0,
        confusion: 0.0,
    };

    #[test]
    fn only_the_expected_bot_moves() {
        let mut rng = StdRng::seed_from_u64(0);
        let expectation = exp_move(&[2]);
        assert!(plan(&view(1, &expectation), &PERFECT, &mut rng).is_none());
        let (_, bot_plan) = plan(&view(2, &expectation), &PERFECT, &mut rng).unwrap();
        assert_eq!(
            act(&view(2, &expectation), &bot_plan, &PERFECT, &mut rng),
            Some(InputPlayerAction::Move(InputPlayerMove::CountAndLayCard(
                Count::Three
            )))
        );
    }

    #[test]
    fn declares_win_with_an_empty_pile() {
        let mut rng = StdRng::seed_from_u64(0);
        let expectation = exp_move(&[2]);
        let mut seen = view(2, &expectation);
        seen.hand_is_empty = true;
        assert_eq!(
            act(&seen, &BotPlan::Respond, &PERFECT, &mut rng),
            Some(InputPlayerAction::DeclareWin)
        );
    }

    fn forward_belief(players: &[usize]) -> Misbelief {
        Misbelief {
            kind: MisbeliefKind::Overlooked,
            players: players.iter().copied().map(PlayerId::from).collect(),
            moves: vec![ValidInputPlayerMoveType::CountAndLayCard(ValidCount::Time(
                Time::Four,
            ))],
        }
    }

    #[test]
    fn a_bot_that_overlooks_the_new_rule_moves_by_the_old_rules() {
        let mut rng = StdRng::seed_from_u64(0);
        let blind = BotPolicy {
            rule_blindness: 1.0,
            ..PERFECT
        };
        let expectation = exp_move(&[1]);
        let beliefs = [forward_belief(&[1])];
        let mut seen = view(1, &expectation);
        seen.misbeliefs = &beliefs;
        assert_eq!(
            act(&seen, &BotPlan::Respond, &blind, &mut rng),
            Some(InputPlayerAction::Move(InputPlayerMove::CountAndLayCard(
                Count::Four
            )))
        );
        // a bot that notices the rule plays correctly
        assert_eq!(
            act(&seen, &BotPlan::Respond, &PERFECT, &mut rng),
            Some(InputPlayerAction::Move(InputPlayerMove::CountAndLayCard(
                Count::Three
            )))
        );
    }

    #[test]
    fn a_confused_bot_may_move_out_of_turn() {
        let mut rng = StdRng::seed_from_u64(1);
        let blind = BotPolicy {
            rule_blindness: 1.0,
            ..PERFECT
        };
        // player 2 should move, but bot 1 believes it is its turn
        let expectation = exp_move(&[2]);
        let beliefs = [forward_belief(&[1])];
        let mut seen = view(1, &expectation);
        seen.misbeliefs = &beliefs;
        let (_, bot_plan) = plan(&seen, &blind, &mut rng).unwrap();
        assert!(matches!(
            bot_plan,
            BotPlan::Overreact(InputPlayerAction::Move(_))
        ));
        // without a wrong belief it stays still
        assert!(plan(&view(1, &expectation), &blind, &mut rng).is_none());
    }

    #[test]
    fn no_random_wrong_times() {
        let mut rng = StdRng::seed_from_u64(2);
        let sloppy = BotPolicy {
            mistake: 1.0,
            ..PERFECT
        };
        // 02:30 -> 03:00 does not wrap, so even a sloppy bot says 03:00
        let expectation = exp_move(&[1]);
        let mut seen = view(1, &expectation);
        seen.last_said = Some(Time::TwoThirty);
        for _ in 0..100 {
            assert_eq!(
                act(&seen, &BotPlan::Respond, &sloppy, &mut rng),
                Some(InputPlayerAction::Move(InputPlayerMove::CountAndLayCard(
                    Count::Three
                )))
            );
        }
    }

    #[test]
    fn counting_past_the_wrap() {
        let to = |time| ValidInputPlayerMoveType::CountAndLayCard(ValidCount::Time(time));
        // forwards: 12:30 -> 01:00, said as 13:00
        assert_eq!(
            wrap_slip(to(Time::One), Some(Time::TwelveThirty)),
            Some(Count::Thirteen)
        );
        // forwards by an hour: 12:00 -> 01:00, said as 13:00
        assert_eq!(
            wrap_slip(to(Time::One), Some(Time::Twelve)),
            Some(Count::Thirteen)
        );
        // backwards: 01:00 -> 12:30, said as 00:30
        assert_eq!(
            wrap_slip(to(Time::TwelveThirty), Some(Time::One)),
            Some(Count::ZeroThirty)
        );
        // no wrap, no slip
        assert_eq!(wrap_slip(to(Time::Five), Some(Time::Four)), None);
        assert_eq!(wrap_slip(to(Time::Five), None), None);
    }

    /// the two levels do not leak into each other: slow and flawless, and quick and careless
    #[test]
    fn accuracy_and_speed_are_set_apart() {
        let slow_and_sure = BotPolicy::new(BotSkill {
            accuracy: BotLevel::Infinite,
            speed: BotLevel::Tenths(18),
        });
        let (sure, slow) = (
            BotPolicy::even(BotLevel::Infinite),
            BotPolicy::even(BotLevel::Tenths(18)),
        );
        assert_eq!(
            slow_and_sure,
            BotPolicy {
                move_ms: slow.move_ms,
                hit_ms: slow.hit_ms,
                follow_ms: slow.follow_ms,
                report_ms: slow.report_ms,
                sigma: slow.sigma,
                ..sure
            }
        );
        // it plays like it: always right, never at once
        let mut rng = StdRng::seed_from_u64(9);
        let report = Expectation::Report;
        for _ in 0..200 {
            assert_eq!(slow_and_sure.mistake_chance(12), 0.0);
            let looked = act(
                &view(1, &report),
                &BotPlan::Respond,
                &slow_and_sure,
                &mut rng,
            );
            assert_eq!(looked, Some(InputPlayerAction::ReportError));
            let (delay, _) = plan(&view(1, &report), &slow_and_sure, &mut rng).unwrap();
            assert!(delay.as_millis() > 1000);
        }
    }

    /// a slow bot must not lose for running out of time at the default settings
    #[test]
    fn the_slowest_bot_is_within_the_default_turn_limit() {
        let mut rng = StdRng::seed_from_u64(10);
        let limit = crate::game::LobbySettings::default().action_timeout_rate;
        let slow = BotPolicy::even(BotLevel::LOWEST);
        for median in [slow.move_ms, slow.hit_ms] {
            assert!(
                (0..5000).all(|_| {
                    slow.reaction(median, &mut rng) + crate::lobby::MAX_BOT_LAG < limit
                })
            );
        }
    }

    #[test]
    fn every_tenth_is_a_little_better_than_the_one_before() {
        let policies: Vec<BotPolicy> = (10..=50)
            .map(|tenths| BotPolicy::even(BotLevel::Tenths(tenths)))
            .collect();
        for pair in policies.windows(2) {
            let (worse, better) = (pair[0], pair[1]);
            assert!(worse.move_ms > better.move_ms && worse.hit_ms > better.hit_ms);
            assert!(worse.follow_ms > better.follow_ms && worse.report_ms > better.report_ms);
            assert!(worse.mistake > better.mistake && worse.pressure > better.pressure);
            assert!(worse.rule_blindness > better.rule_blindness);
            assert!(worse.notice < better.notice && worse.vigilance < better.vigilance);
            assert!(worse.confusion > better.confusion);
        }
    }

    #[test]
    fn levels_are_numbers_and_the_four_of_old_are_still_understood() {
        let read = |json: &str| serde_json::from_str::<BotLevel>(json).ok();
        for tenths in 10..=50 {
            let level = BotLevel::Tenths(tenths);
            assert_eq!(read(&serde_json::to_string(&level).unwrap()), Some(level));
        }
        assert_eq!(serde_json::to_string(&BotLevel::Tenths(36)).unwrap(), "3.6");
        assert_eq!(
            serde_json::to_string(&BotLevel::Infinite).unwrap(),
            "\"Infinite\""
        );
        assert_eq!(read("4"), Some(BotLevel::Tenths(40)));
        assert_eq!(read("\"Infinite\""), Some(BotLevel::Infinite));
        assert_eq!(read("\"Level4\""), Some(BotLevel::Tenths(45)));
        for wrong in ["0.9", "5.1", "-3", "1e99", "null", "\"Level5\""] {
            assert_eq!(read(wrong), None, "{wrong}");
        }
    }

    #[test]
    fn reaction_times_are_ordered_by_level() {
        let mut rng = StdRng::seed_from_u64(7);
        let mean = |level, rng: &mut StdRng| {
            let policy = BotPolicy::even(level);
            (0..500)
                .map(|_| policy.reaction(policy.hit_ms, rng).as_millis())
                .sum::<u128>()
                / 500
        };
        let rookie = mean(BotLevel::Tenths(18), &mut rng);
        let ace = mean(BotLevel::Tenths(45), &mut rng);
        assert!(rookie > ace * 2, "rookie {rookie}ms vs ace {ace}ms");
        assert!(ace >= 150);
    }

    #[test]
    fn followers_are_much_quicker_than_the_first_hand() {
        let mut rng = StdRng::seed_from_u64(3);
        let policy = BotPolicy::even(BotLevel::Tenths(27));
        let first = exp_hit(&[0, 1, 2, 3], HitType::Single);
        let last = exp_hit(&[3], HitType::Single);
        let mean = |expectation: &Expectation, rng: &mut StdRng| {
            let mut total = 0;
            for _ in 0..400 {
                let notice = BotPolicy {
                    notice: 1.0,
                    ..policy
                };
                let (delay, _) = plan(&view(3, expectation), &notice, rng).unwrap();
                total += delay.as_millis();
            }
            total / 400
        };
        let first = mean(&first, &mut rng);
        let last = mean(&last, &mut rng);
        assert!(last * 2 < first, "first {first}ms, last follower {last}ms");
    }

    /// only some of the table should hit: the others not hitting are no hands to follow
    #[test]
    fn two_that_should_hit_do_not_follow_anyone() {
        let mut rng = StdRng::seed_from_u64(12);
        let neighbours = Expectation::Hit {
            players: [1, 3].map(PlayerId::from).to_vec(),
            hit_type: HitType::Single,
            done: 0,
        };
        let policy = BotPolicy {
            notice: 1.0,
            ..BotPolicy::even(BotLevel::Tenths(18))
        };
        let seen = view(1, &neighbours);
        assert_eq!(seen.crowd(), 0.0);
        let mut total = 0;
        for _ in 0..400 {
            let (delay, plan) = plan(&seen, &policy, &mut rng).unwrap();
            assert_eq!(plan, BotPlan::Respond);
            total += delay.as_millis();
        }
        assert!(total / 400 > 2500, "{} ms", total / 400);
        let wait = Duration::from_secs(9);
        assert!(follow_sooner(&seen, &policy, wait, &mut rng).is_none());
    }

    #[test]
    fn a_waiting_bot_hurries_up_when_others_hit() {
        let mut rng = StdRng::seed_from_u64(4);
        let policy = BotPolicy::even(BotLevel::Tenths(18));
        let three_down = exp_hit(&[3], HitType::Single);
        let sooner = follow_sooner(
            &view(3, &three_down),
            &policy,
            Duration::from_secs(3),
            &mut rng,
        );
        assert!(sooner.is_some_and(|d| d < Duration::from_millis(2000)));
        let nobody = exp_hit(&[0, 1, 2, 3], HitType::Single);
        assert!(
            follow_sooner(&view(3, &nobody), &policy, Duration::from_secs(3), &mut rng).is_none()
        );
    }

    #[test]
    fn bots_that_miss_a_hit_wait_for_the_crowd() {
        let mut rng = StdRng::seed_from_u64(5);
        let blind = BotPolicy {
            notice: 0.0,
            ..PERFECT
        };
        let nobody = exp_hit(&[0, 1, 2, 3], HitType::Single);
        assert!(plan(&view(1, &nobody), &blind, &mut rng).is_none());
        let someone = exp_hit(&[1, 2, 3], HitType::Single);
        assert!(plan(&view(1, &someone), &blind, &mut rng).is_some());
    }

    #[test]
    fn no_spontaneous_hits_without_a_confusing_moment() {
        let mut rng = StdRng::seed_from_u64(6);
        let confused = BotPolicy {
            confusion: 1.0,
            ..PERFECT
        };
        let calm = exp_move(&[2]);
        for _ in 0..200 {
            assert!(plan(&view(1, &calm), &confused, &mut rng).is_none());
        }
        let mut tempted = view(1, &calm);
        tempted.tempting = &[(HitType::Double, MisbeliefKind::Misread)];
        let (_, bot_plan) = plan(&tempted, &confused, &mut rng).unwrap();
        assert_eq!(
            bot_plan,
            BotPlan::Overreact(InputPlayerAction::Hit(HitType::Double))
        );
        // only right after a move, not on every later event
        tempted.fresh_move = false;
        assert!(plan(&tempted, &confused, &mut rng).is_none());
    }

    #[test]
    fn wrong_hands_only_when_another_rule_hits_that_way() {
        let mut rng = StdRng::seed_from_u64(8);
        let confused = BotPolicy {
            confusion: 1.0,
            ..PERFECT
        };
        let hit = exp_hit(&[1], HitType::Single);
        for _ in 0..100 {
            assert_eq!(
                act(&view(1, &hit), &BotPlan::Respond, &confused, &mut rng),
                Some(InputPlayerAction::Hit(HitType::Single))
            );
        }
        let mut mixed = view(1, &hit);
        mixed.tempting = &[
            (HitType::Single, MisbeliefKind::Misread),
            (HitType::UpsideDown, MisbeliefKind::Misread),
        ];
        let wrong = (0..200)
            .filter(|_| {
                act(&mixed, &BotPlan::Respond, &confused, &mut rng)
                    == Some(InputPlayerAction::Hit(HitType::UpsideDown))
            })
            .count();
        assert!(wrong > 50, "{wrong} of 200 used the other rule's hand");
    }

    #[test]
    fn overreactions_only_happen_on_a_calm_table() {
        let mut rng = StdRng::seed_from_u64(0);
        let overreact = BotPlan::Overreact(InputPlayerAction::Hit(HitType::Single));
        let calm = exp_move(&[2]);
        assert!(act(&view(1, &calm), &overreact, &PERFECT, &mut rng).is_some());
        let busy = Expectation::Report;
        assert!(act(&view(1, &busy), &overreact, &PERFECT, &mut rng).is_none());
    }
}
