//! Computer players with human-like behaviour.
//!
//! Bots read the server's own [`Expectation`] (no game rules are duplicated here) and then behave
//! like a person at the table would:
//! - reaction times are log-normal: mostly quick, sometimes a long hesitation;
//! - a hit is not always spotted: whoever spots it hits first, and the rest *follow the crowd*
//!   quickly once they see hands on the stop card (the more hands, the faster);
//! - they sometimes forget an active rule and just count on normally ("rule blindness");
//! - mistakes get likelier the more rules are active ("pressure");
//! - wrong hits only come from real confusion: the server lists what a confused person might hit
//!   after each move (a misread card, mixed-up rules, an unnoticed double rule); bots never slap
//!   the table out of nowhere, and only use the wrong hand when another rule hits that way;
//! - each bot independently notices (or misses) an error, so reports race like real ones.
//!
//! Bots only exist on servers started with `CRAZYTIME_DEV_BOTS=1` (or in tests).

use std::time::Duration;

use rand::{Rng, RngExt, seq::IndexedRandom};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::{
    card::Time,
    game::round::{
        Expectation, HitType, InputPlayerAction, InputPlayerMove, ValidCount,
        ValidInputPlayerMoveType,
    },
    lobby::PlayerId,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, TS)]
#[ts(export)]
pub enum BotDifficulty {
    /// slow, forgetful, often misses errors
    Rookie,
    Casual,
    Sharp,
    /// fast and nearly flawless
    Ace,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct BotPolicy {
    pub difficulty: BotDifficulty,
    /// median reaction times (ms)
    pub move_ms: f64,
    /// spotting a hit yourself, before anyone else has hit
    pub hit_ms: f64,
    /// following once someone else has hit
    pub follow_ms: f64,
    pub report_ms: f64,
    /// spread of the log-normal reaction time
    pub sigma: f64,
    /// base chance that a move is wrong
    pub mistake: f64,
    /// extra mistake chance per active rule beyond the two defaults
    pub pressure: f64,
    /// chance to ignore a special rule and count on normally
    pub rule_blindness: f64,
    /// chance to spot a hit before anyone else has hit
    pub notice: f64,
    /// chance to notice an error at each look
    pub vigilance: f64,
    /// chance to act on a confusing moment (misread card, mixed-up rules, unnoticed double rule)
    pub confusion: f64,
}

impl BotPolicy {
    pub const fn for_difficulty(difficulty: BotDifficulty) -> Self {
        match difficulty {
            BotDifficulty::Rookie => Self {
                difficulty,
                move_ms: 1900.0,
                hit_ms: 1800.0,
                follow_ms: 700.0,
                report_ms: 2600.0,
                sigma: 0.45,
                mistake: 0.06,
                pressure: 0.02,
                rule_blindness: 0.35,
                notice: 0.55,
                vigilance: 0.35,
                confusion: 0.08,
            },
            BotDifficulty::Casual => Self {
                difficulty,
                move_ms: 1300.0,
                hit_ms: 1300.0,
                follow_ms: 520.0,
                report_ms: 1900.0,
                sigma: 0.38,
                mistake: 0.035,
                pressure: 0.012,
                rule_blindness: 0.18,
                notice: 0.75,
                vigilance: 0.55,
                confusion: 0.03,
            },
            BotDifficulty::Sharp => Self {
                difficulty,
                move_ms: 900.0,
                hit_ms: 950.0,
                follow_ms: 400.0,
                report_ms: 1300.0,
                sigma: 0.3,
                mistake: 0.015,
                pressure: 0.006,
                rule_blindness: 0.07,
                notice: 0.9,
                vigilance: 0.8,
                confusion: 0.012,
            },
            BotDifficulty::Ace => Self {
                difficulty,
                move_ms: 650.0,
                hit_ms: 700.0,
                follow_ms: 320.0,
                report_ms: 900.0,
                sigma: 0.22,
                mistake: 0.006,
                pressure: 0.003,
                rule_blindness: 0.02,
                notice: 0.97,
                vigilance: 0.95,
                confusion: 0.004,
            },
        }
    }

    /// log-normal around `median_ms`, clamped to a humanly possible range
    fn reaction(&self, median_ms: f64, rng: &mut impl Rng) -> Duration {
        // Box-Muller standard normal
        let u1: f64 = rng.random_range(f64::EPSILON..1.0);
        let u2: f64 = rng.random_range(0.0..1.0);
        let z = (-2.0 * u1.ln()).sqrt() * (std::f64::consts::TAU * u2).cos();
        let ms = (median_ms * (self.sigma * z).exp()).clamp(median_ms * 0.35, median_ms * 4.0);
        Duration::from_millis(ms.max(120.0) as u64)
    }

    /// following the crowd: quick, tight, and quicker the more hands are already down
    fn follow(&self, hitters: usize, seated: usize, rng: &mut impl Rng) -> Duration {
        let crowd = hitters as f64 / seated.max(1) as f64;
        let tight = Self {
            sigma: self.sigma * 0.6,
            ..*self
        };
        tight.reaction(self.follow_ms * (1.0 - 0.3 * crowd), rng)
    }

    fn mistake_chance(&self, active_rules: usize) -> f64 {
        (self.mistake + self.pressure * active_rules.saturating_sub(2) as f64).clamp(0.0, 0.9)
    }

    /// confusion grows with the number of rules in play, like mistakes do
    fn confusion_chance(&self, active_rules: usize) -> f64 {
        (self.confusion * (1.0 + 0.15 * active_rules.saturating_sub(2) as f64)).clamp(0.0, 0.9)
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
    /// players in the match
    pub seated: usize,
    /// hits a confused player might make after the latest move (see `RoundState::tempting_hits`)
    pub tempting: &'a [HitType],
    /// a move was just made: the moment people look at the new card and might get confused
    pub fresh_move: bool,
}

impl BotView<'_> {
    /// how many players already hit, when a hit is due
    pub fn hitters(&self) -> usize {
        match self.expectation {
            Expectation::Hit { players, .. } => self.seated.saturating_sub(players.len()),
            _ => 0,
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
        Expectation::Hit { .. } => match view.hitters() {
            // nobody has hit yet: only a bot that spots it goes first
            0 => rng
                .random_bool(policy.notice)
                .then(|| (policy.reaction(policy.hit_ms, rng), BotPlan::Respond)),
            hitters => Some((policy.follow(hitters, view.seated, rng), BotPlan::Follow)),
        },
        Expectation::Report => Some((policy.reaction(policy.report_ms, rng), BotPlan::Respond)),
    }
}

/// a confused reaction to the move that was just made, if any
fn confused(view: &BotView, policy: &BotPolicy, rng: &mut impl Rng) -> Option<(Duration, BotPlan)> {
    if !view.fresh_move || view.tempting.is_empty() {
        return None;
    }
    let chance = policy.confusion_chance(view.active_rules);
    if rng.random_bool(chance) {
        let hit = *view.tempting.choose(rng)?;
        return Some((
            policy.reaction(policy.hit_ms, rng),
            BotPlan::Overreact(InputPlayerAction::Hit(hit)),
        ));
    }
    // or the opposite: thinking the player missed a rule and crying error
    rng.random_bool(chance * 0.2).then(|| {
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
    let hitters = view.hitters();
    if hitters == 0 {
        return None;
    }
    let follow = policy.follow(hitters, view.seated, rng);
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
        // only if the table is still calm and it is not the bot's own turn
        let calm = matches!(view.expectation, Expectation::Move { .. }) && !concerns(view);
        return calm.then(|| action.clone());
    }
    if !concerns(view) {
        return None;
    }
    match view.expectation {
        Expectation::Move { moves, natural, .. } => {
            if view.hand_is_empty {
                return Some(InputPlayerAction::DeclareWin);
            }
            let correct = *moves.choose(rng)?;
            let chosen = if rng.random_bool(policy.mistake_chance(view.active_rules)) {
                wrong_move(correct, rng)
            } else if moves.as_slice() != [*natural] && rng.random_bool(policy.rule_blindness) {
                // forgot about the rule
                *natural
            } else {
                correct
            };
            Some(InputPlayerAction::Move(InputPlayerMove::from(chosen)))
        }
        Expectation::Hit { hit_type, .. } => {
            // the wrong hand only when another rule in play hits that way
            let others: Vec<HitType> = view
                .tempting
                .iter()
                .copied()
                .filter(|other| other != hit_type)
                .collect();
            let mixed_up = !others.is_empty()
                && rng.random_bool(policy.confusion_chance(view.active_rules) * 0.6);
            let hit = if mixed_up {
                *others.choose(rng)?
            } else {
                *hit_type
            };
            Some(InputPlayerAction::Hit(hit))
        }
        // every look is a chance to notice; missing it now means looking again later
        Expectation::Report => rng
            .random_bool(policy.vigilance)
            .then_some(InputPlayerAction::ReportError),
    }
}

/// a plausible mistake: the right kind of move with a different time
fn wrong_move(correct: ValidInputPlayerMoveType, rng: &mut impl Rng) -> ValidInputPlayerMoveType {
    let correct_time = match correct {
        ValidInputPlayerMoveType::CountAndLayCard(ValidCount::Time(time))
        | ValidInputPlayerMoveType::Count(ValidCount::Time(time)) => Some(time),
        _ => None,
    };
    let wrong: Vec<Time> = Time::ALL
        .into_iter()
        .filter(|time| Some(*time) != correct_time)
        .collect();
    let time = ValidCount::Time(*wrong.choose(rng).unwrap_or(&Time::One));
    match correct {
        ValidInputPlayerMoveType::Count(_) => ValidInputPlayerMoveType::Count(time),
        ValidInputPlayerMoveType::CountAndLayCard(_) | ValidInputPlayerMoveType::LayCard => {
            ValidInputPlayerMoveType::CountAndLayCard(time)
        }
    }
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

    fn exp_hit(pending: &[usize], hit_type: HitType) -> Expectation {
        Expectation::Hit {
            players: pending.iter().copied().map(PlayerId::from).collect(),
            hit_type,
        }
    }

    fn view(bot: usize, expectation: &Expectation) -> BotView<'_> {
        BotView {
            bot: PlayerId::from(bot),
            expectation,
            hand_is_empty: false,
            active_rules: 2,
            seated: 4,
            tempting: &[],
            fresh_move: true,
        }
    }

    const PERFECT: BotPolicy = BotPolicy {
        mistake: 0.0,
        pressure: 0.0,
        rule_blindness: 0.0,
        notice: 1.0,
        vigilance: 1.0,
        confusion: 0.0,
        ..BotPolicy::for_difficulty(BotDifficulty::Ace)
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

    #[test]
    fn rule_blind_bots_count_on_normally() {
        let mut rng = StdRng::seed_from_u64(0);
        let natural = ValidInputPlayerMoveType::CountAndLayCard(ValidCount::Time(Time::Four));
        let expectation = Expectation::Move {
            players: vec![PlayerId::from(1)],
            moves: vec![three()],
            natural,
        };
        let blind = BotPolicy {
            rule_blindness: 1.0,
            ..PERFECT
        };
        assert_eq!(
            act(&view(1, &expectation), &BotPlan::Respond, &blind, &mut rng),
            Some(InputPlayerAction::Move(InputPlayerMove::CountAndLayCard(
                Count::Four
            )))
        );
    }

    #[test]
    fn mistakes_are_wrong_but_well_formed() {
        let mut rng = StdRng::seed_from_u64(0);
        let sloppy = BotPolicy {
            mistake: 1.0,
            ..PERFECT
        };
        let mut wrong = 0;
        for _ in 0..200 {
            let action = act(
                &view(2, &exp_move(&[2])),
                &BotPlan::Respond,
                &sloppy,
                &mut rng,
            );
            // always a well-formed count-and-lay; the mistake chance is capped at 90%
            let Some(InputPlayerAction::Move(InputPlayerMove::CountAndLayCard(count))) = action
            else {
                panic!("unexpected action {action:?}");
            };
            if count != Count::Three {
                wrong += 1;
            }
        }
        assert!((160..200).contains(&wrong), "{wrong} of 200 were wrong");
    }

    #[test]
    fn reaction_times_are_ordered_by_difficulty() {
        let mut rng = StdRng::seed_from_u64(7);
        let mean = |difficulty, rng: &mut StdRng| {
            let policy = BotPolicy::for_difficulty(difficulty);
            (0..500)
                .map(|_| policy.reaction(policy.hit_ms, rng).as_millis())
                .sum::<u128>()
                / 500
        };
        let rookie = mean(BotDifficulty::Rookie, &mut rng);
        let ace = mean(BotDifficulty::Ace, &mut rng);
        assert!(rookie > ace * 2, "rookie {rookie}ms vs ace {ace}ms");
        assert!(ace >= 150);
    }

    #[test]
    fn followers_are_much_quicker_than_the_first_hand() {
        let mut rng = StdRng::seed_from_u64(3);
        let policy = BotPolicy::for_difficulty(BotDifficulty::Casual);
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

    #[test]
    fn a_waiting_bot_hurries_up_when_others_hit() {
        let mut rng = StdRng::seed_from_u64(4);
        let policy = BotPolicy::for_difficulty(BotDifficulty::Rookie);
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
        tempted.tempting = &[HitType::Double];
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
        mixed.tempting = &[HitType::Single, HitType::UpsideDown];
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
