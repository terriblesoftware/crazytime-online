//! Computer players with human-like behaviour.
//!
//! Bots read the server's own [`Expectation`] (no game rules are duplicated here) and then behave
//! like a person at the table would:
//! - reaction times are log-normal: mostly quick, sometimes a long hesitation;
//! - they sometimes forget an active rule and just count on normally ("rule blindness");
//! - mistakes get likelier the more rules are active ("pressure");
//! - each bot independently notices (or misses) an error, so reports race like real ones;
//! - very rarely they overreact: slapping the table or crying error when nothing happened.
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
    pub hit_ms: f64,
    pub report_ms: f64,
    /// spread of the log-normal reaction time
    pub sigma: f64,
    /// base chance that a move or hit is wrong
    pub mistake: f64,
    /// extra mistake chance per active rule beyond the two defaults
    pub pressure: f64,
    /// chance to ignore a special rule and count on normally
    pub rule_blindness: f64,
    /// chance to notice an error at each look
    pub vigilance: f64,
    /// chance per event, while idle, to overreact (hit or report when nothing happened)
    pub false_alarm: f64,
}

impl BotPolicy {
    pub const fn for_difficulty(difficulty: BotDifficulty) -> Self {
        match difficulty {
            BotDifficulty::Rookie => Self {
                difficulty,
                move_ms: 1900.0,
                hit_ms: 1300.0,
                report_ms: 2600.0,
                sigma: 0.45,
                mistake: 0.08,
                pressure: 0.02,
                rule_blindness: 0.35,
                vigilance: 0.35,
                false_alarm: 0.003,
            },
            BotDifficulty::Casual => Self {
                difficulty,
                move_ms: 1300.0,
                hit_ms: 900.0,
                report_ms: 1900.0,
                sigma: 0.38,
                mistake: 0.045,
                pressure: 0.012,
                rule_blindness: 0.18,
                vigilance: 0.55,
                false_alarm: 0.0015,
            },
            BotDifficulty::Sharp => Self {
                difficulty,
                move_ms: 900.0,
                hit_ms: 620.0,
                report_ms: 1300.0,
                sigma: 0.3,
                mistake: 0.02,
                pressure: 0.006,
                rule_blindness: 0.07,
                vigilance: 0.8,
                false_alarm: 0.0006,
            },
            BotDifficulty::Ace => Self {
                difficulty,
                move_ms: 650.0,
                hit_ms: 430.0,
                report_ms: 900.0,
                sigma: 0.22,
                mistake: 0.008,
                pressure: 0.003,
                rule_blindness: 0.02,
                vigilance: 0.95,
                false_alarm: 0.0002,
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

    fn mistake_chance(&self, active_rules: usize) -> f64 {
        (self.mistake + self.pressure * active_rules.saturating_sub(2) as f64).clamp(0.0, 0.9)
    }
}

/// what a bot has decided to do when its think-timer fires
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BotPlan {
    /// look at the table again and do the right (or a plausible wrong) thing
    Respond,
    /// an overreaction decided in advance
    Overreact(InputPlayerAction),
}

/// what the bot can see when deciding
#[derive(Debug, Clone, Copy)]
pub struct BotView<'a> {
    pub bot: PlayerId,
    pub expectation: &'a Expectation,
    pub hand_is_empty: bool,
    pub active_rules: usize,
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
    if concerns(view) {
        let median = match view.expectation {
            Expectation::Move { .. } => policy.move_ms,
            Expectation::Hit { .. } => policy.hit_ms,
            Expectation::Report => policy.report_ms,
        };
        return Some((policy.reaction(median, rng), BotPlan::Respond));
    }
    // idle: very rarely overreact
    if rng.random_bool(policy.false_alarm.clamp(0.0, 1.0)) {
        let action = if rng.random_bool(0.6) {
            InputPlayerAction::Hit(HitType::Single)
        } else {
            InputPlayerAction::ReportError
        };
        return Some((
            policy.reaction(policy.hit_ms, rng),
            BotPlan::Overreact(action),
        ));
    }
    None
}

/// The action for a plan whose timer just fired, or `None` if there is nothing to do (anymore).
pub fn act(
    view: &BotView,
    plan: &BotPlan,
    policy: &BotPolicy,
    rng: &mut impl Rng,
) -> Option<InputPlayerAction> {
    if let BotPlan::Overreact(action) = plan {
        // only overreact if the table is still calm and it is not the bot's own turn
        let calm = matches!(view.expectation, Expectation::Move { .. }) && !concerns(view);
        return calm.then(|| action.clone());
    }
    if !concerns(view) {
        return None;
    }
    let slip = rng.random_bool(policy.mistake_chance(view.active_rules));
    match view.expectation {
        Expectation::Move { moves, natural, .. } => {
            if view.hand_is_empty {
                return Some(InputPlayerAction::DeclareWin);
            }
            let correct = *moves.choose(rng)?;
            let chosen = if slip {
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
            let hit = if slip {
                [HitType::Single, HitType::Double, HitType::UpsideDown]
                    .into_iter()
                    .filter(|other| other != hit_type)
                    .collect::<Vec<_>>()
                    .choose(rng)
                    .copied()?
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

    fn view(bot: usize, expectation: &Expectation) -> BotView<'_> {
        BotView {
            bot: PlayerId::from(bot),
            expectation,
            hand_is_empty: false,
            active_rules: 2,
        }
    }

    const PERFECT: BotPolicy = BotPolicy {
        mistake: 0.0,
        pressure: 0.0,
        rule_blindness: 0.0,
        vigilance: 1.0,
        false_alarm: 0.0,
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
    fn overreactions_only_happen_on_a_calm_table() {
        let mut rng = StdRng::seed_from_u64(0);
        let overreact = BotPlan::Overreact(InputPlayerAction::Hit(HitType::Single));
        let calm = exp_move(&[2]);
        assert!(act(&view(1, &calm), &overreact, &PERFECT, &mut rng).is_some());
        let busy = Expectation::Report;
        assert!(act(&view(1, &busy), &overreact, &PERFECT, &mut rng).is_none());
    }
}
