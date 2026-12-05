//! Dev bots: in-process players for local testing and automated soak tests.
//!
//! Bots read the server's own [`Expectation`] (so no game rules are duplicated here) and act after
//! a human-ish delay, occasionally making a deliberate mistake so error paths get exercised.
//! They only exist on servers started with `CRAZYTIME_DEV_BOTS=1` (or in tests).

use std::time::Duration;

use rand::{Rng, RngExt, seq::IndexedRandom};

use crate::{
    card::Time,
    game::round::{
        Expectation, HitType, InputPlayerAction, InputPlayerMove, ValidCount,
        ValidInputPlayerMoveType,
    },
    lobby::PlayerId,
};

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct BotPolicy {
    /// chance that a move or hit is deliberately wrong
    pub mistake_chance: f64,
    pub move_delay_ms: (u64, u64),
    pub hit_delay_ms: (u64, u64),
    pub report_delay_ms: (u64, u64),
}

impl BotPolicy {
    /// a decent player that slips up now and then
    pub const DEV: Self = Self {
        mistake_chance: 0.04,
        move_delay_ms: (500, 1600),
        hit_delay_ms: (250, 1100),
        report_delay_ms: (900, 2500),
    };

    fn delay(range: (u64, u64), rng: &mut impl Rng) -> Duration {
        let (low, high) = range;
        Duration::from_millis(rng.random_range(low..=high.max(low)))
    }
}

/// How long `bot` waits before acting on `expectation`, or `None` if it has nothing to do.
/// `is_designated_reporter` picks one bot to report errors so they don't all race.
pub fn reaction_delay(
    bot: PlayerId,
    expectation: &Expectation,
    is_designated_reporter: bool,
    policy: &BotPolicy,
    rng: &mut impl Rng,
) -> Option<Duration> {
    let range = match expectation {
        Expectation::Move { players, .. } if players.first() == Some(&bot) => policy.move_delay_ms,
        Expectation::Hit { players, .. } if players.contains(&bot) => policy.hit_delay_ms,
        Expectation::Report if is_designated_reporter => policy.report_delay_ms,
        _ => return None,
    };
    Some(BotPolicy::delay(range, rng))
}

/// The action `bot` takes now, or `None` if the expectation no longer concerns it.
pub fn decide(
    bot: PlayerId,
    expectation: &Expectation,
    hand_is_empty: bool,
    is_designated_reporter: bool,
    policy: &BotPolicy,
    rng: &mut impl Rng,
) -> Option<InputPlayerAction> {
    let slip = rng.random_bool(policy.mistake_chance.clamp(0.0, 1.0));
    match expectation {
        Expectation::Move { players, moves } if players.first() == Some(&bot) => {
            if hand_is_empty {
                return Some(InputPlayerAction::DeclareWin);
            }
            let correct = *moves.choose(rng)?;
            let chosen = if slip {
                wrong_move(correct, rng)
            } else {
                correct
            };
            Some(InputPlayerAction::Move(InputPlayerMove::from(chosen)))
        }
        Expectation::Hit { players, hit_type } if players.contains(&bot) => {
            let hit = if slip {
                *[HitType::Single, HitType::Double, HitType::UpsideDown]
                    .iter()
                    .filter(|other| *other != hit_type)
                    .collect::<Vec<_>>()
                    .choose(rng)
                    .copied()?
            } else {
                *hit_type
            };
            Some(InputPlayerAction::Hit(hit))
        }
        Expectation::Report if is_designated_reporter => Some(InputPlayerAction::ReportError),
        _ => None,
    }
}

/// a plausible mistake: the right kind of move with a different time
fn wrong_move(correct: ValidInputPlayerMoveType, rng: &mut impl Rng) -> ValidInputPlayerMoveType {
    let other_time = |rng: &mut _| {
        let wrong: Vec<Time> = Time::ALL
            .into_iter()
            .filter(|time| !matches!(correct, ValidInputPlayerMoveType::CountAndLayCard(ValidCount::Time(t)) | ValidInputPlayerMoveType::Count(ValidCount::Time(t)) if t == *time))
            .collect();
        ValidCount::Time(*wrong.choose(rng).unwrap_or(&Time::One))
    };
    match correct {
        ValidInputPlayerMoveType::CountAndLayCard(_) | ValidInputPlayerMoveType::LayCard => {
            ValidInputPlayerMoveType::CountAndLayCard(other_time(rng))
        }
        ValidInputPlayerMoveType::Count(_) => ValidInputPlayerMoveType::Count(other_time(rng)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::game::round::Count;
    use rand::{SeedableRng, rngs::StdRng};

    fn exp_move(players: &[usize]) -> Expectation {
        Expectation::Move {
            players: players.iter().copied().map(PlayerId::from).collect(),
            moves: vec![ValidInputPlayerMoveType::CountAndLayCard(ValidCount::Time(
                Time::Three,
            ))],
        }
    }

    const PERFECT: BotPolicy = BotPolicy {
        mistake_chance: 0.0,
        ..BotPolicy::DEV
    };

    #[test]
    fn only_the_expected_bot_moves() {
        let mut rng = StdRng::seed_from_u64(0);
        let expectation = exp_move(&[2]);
        assert!(
            reaction_delay(PlayerId::from(1), &expectation, false, &PERFECT, &mut rng).is_none()
        );
        assert!(
            reaction_delay(PlayerId::from(2), &expectation, false, &PERFECT, &mut rng).is_some()
        );
        assert_eq!(
            decide(
                PlayerId::from(2),
                &expectation,
                false,
                false,
                &PERFECT,
                &mut rng
            ),
            Some(InputPlayerAction::Move(InputPlayerMove::CountAndLayCard(
                Count::Three
            )))
        );
    }

    #[test]
    fn declares_win_with_an_empty_pile() {
        let mut rng = StdRng::seed_from_u64(0);
        assert_eq!(
            decide(
                PlayerId::from(2),
                &exp_move(&[2]),
                true,
                false,
                &PERFECT,
                &mut rng
            ),
            Some(InputPlayerAction::DeclareWin)
        );
    }

    #[test]
    fn mistakes_are_wrong_but_well_formed() {
        let mut rng = StdRng::seed_from_u64(0);
        let always_wrong = BotPolicy {
            mistake_chance: 1.0,
            ..BotPolicy::DEV
        };
        for _ in 0..50 {
            let action = decide(
                PlayerId::from(2),
                &exp_move(&[2]),
                false,
                false,
                &always_wrong,
                &mut rng,
            );
            assert!(matches!(
                action,
                Some(InputPlayerAction::Move(InputPlayerMove::CountAndLayCard(count))) if count != Count::Three
            ));
        }
    }
}
