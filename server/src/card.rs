use std::collections::VecDeque;
use ts_rs::TS;

use rand::{Rng, seq::SliceRandom};
use serde::{Deserialize, Serialize};

use crate::game::round::{Count, TimeInterval};

/// number of cards in the game; hands + revealed stacks + pool always add up to this during a match
pub const TOTAL_CARDS: usize = 63;

#[derive(Debug)]
pub struct CardPool(VecDeque<Card>);

/// the physical game's deck: each clock and the times its cards show (63 cards)
const DECK: [(ClockType, &[Time]); 8] = {
    use Time::*;
    [
        (
            ClockType::Sun,
            &[One, Three, Four, Five, Six, SevenThirty, Eleven, Twelve],
        ),
        (
            ClockType::Hourglass,
            &[One, Two, Three, Four, Five, Six, Ten, Eleven],
        ),
        (
            ClockType::Chinese,
            &[One, Two, Four, Five, Six, Seven, EightThirty, Twelve],
        ),
        (
            ClockType::Yellow,
            &[One, Two, Three, Four, Five, Nine, Ten, Eleven],
        ),
        (
            ClockType::Purple,
            &[Two, Three, Six, Seven, Eight, Nine, TenThirty, Twelve],
        ),
        (
            ClockType::Watch,
            &[One, Two, Seven, Eight, Nine, Ten, ElevenThirty, Twelve],
        ),
        (
            ClockType::Atomic,
            &[Two, Three, Eight, Nine, Ten, Eleven, TwelveThirty],
        ),
        (
            ClockType::TimeMachine,
            &[One, Three, Four, Five, Six, Seven, Eight, NineThirty],
        ),
    ]
};

impl From<Vec<Card>> for CardPool {
    fn from(cards: Vec<Card>) -> Self {
        Self(cards.into())
    }
}

impl CardPool {
    /// the fixed 63-card pool of the physical game, shuffled
    pub fn new(rng: &mut impl Rng) -> Self {
        let mut card_pool: Vec<Card> = DECK
            .iter()
            .flat_map(|&(clock, times)| times.iter().map(move |&time| Card { clock, time }))
            .collect();
        card_pool.shuffle(rng);
        Self(VecDeque::from(card_pool))
    }

    pub fn n_cards(&self) -> usize {
        self.0.len()
    }

    pub fn cards(&self) -> Vec<Card> {
        self.0.iter().copied().collect()
    }

    pub fn add_cards(&mut self, cards: impl Iterator<Item = Card>) {
        for card in cards {
            self.0.push_front(card);
        }
    }

    pub fn take_cards(&mut self, n_cards: usize) -> Vec<Card> {
        let mut cards = Vec::new();
        for _ in 0..n_cards.min(self.0.len()) {
            cards.push(self.0.pop_back().unwrap());
        }
        cards
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Card {
    pub clock: ClockType,
    pub time: Time,
}

impl Card {
    pub fn is_right_angle(&self) -> bool {
        let time_is_right = matches!(self.time, Time::Three | Time::Nine);
        let clock_is_right = matches!(
            self.clock,
            ClockType::Yellow
                | ClockType::Purple
                | ClockType::Watch
                | ClockType::Atomic
                | ClockType::TimeMachine
        );

        time_is_right && clock_is_right
    }
}

#[derive(Debug, Clone, Copy, Eq, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub enum ClockType {
    Sun,
    Hourglass,
    Chinese,
    Yellow,
    Purple,
    Watch,
    Atomic,
    TimeMachine,
}

#[derive(Debug, Clone, Copy, PartialOrd, Ord, Eq, Hash, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub enum Time {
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
}

impl Time {
    pub const ALL: [Time; 24] = [
        Time::One,
        Time::OneThirty,
        Time::Two,
        Time::TwoThirty,
        Time::Three,
        Time::ThreeThirty,
        Time::Four,
        Time::FourThirty,
        Time::Five,
        Time::FiveThirty,
        Time::Six,
        Time::SixThirty,
        Time::Seven,
        Time::SevenThirty,
        Time::Eight,
        Time::EightThirty,
        Time::Nine,
        Time::NineThirty,
        Time::Ten,
        Time::TenThirty,
        Time::Eleven,
        Time::ElevenThirty,
        Time::Twelve,
        Time::TwelveThirty,
    ];

    /// half hours after 01:00 (the declaration order)
    pub fn get_index(&self) -> usize {
        *self as usize
    }

    pub fn is_thirty(&self) -> bool {
        self.get_index() % 2 == 1
    }
    pub fn plus(&self, time_interval: &TimeInterval) -> Self {
        let index = self.get_index();
        let new_index = (index as isize + time_interval.0.get()).rem_euclid(24) as usize;
        Self::ALL[new_index]
    }
}

impl TryFrom<&Count> for Time {
    type Error = ();

    /// a spoken time from 01:00 to 12:30 (the times on cards)
    fn try_from(value: &Count) -> Result<Self, Self::Error> {
        let half_hours = value.half_hours().ok_or(())?;
        // Count starts at 00:00, Time at 01:00
        half_hours
            .checked_sub(2)
            .and_then(|index| Self::ALL.get(index))
            .copied()
            .ok_or(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_deck_is_the_physical_game() {
        let pool = CardPool::new(&mut rand::rng());
        assert_eq!(pool.n_cards(), TOTAL_CARDS);
        let mut cards: Vec<(usize, usize)> = pool
            .0
            .iter()
            .map(|card| (card.clock as usize, card.time.get_index()))
            .collect();
        cards.sort();
        cards.dedup();
        assert_eq!(cards.len(), TOTAL_CARDS, "no card twice");
        assert_eq!(
            pool.0
                .iter()
                .filter(|card| card.clock == ClockType::Atomic)
                .count(),
            7
        );
    }

    #[test]
    fn times_and_counts_agree() {
        for (i, time) in Time::ALL.iter().enumerate() {
            assert_eq!(time.get_index(), i);
            assert_eq!(time.is_thirty(), i % 2 == 1);
            let count = Count::from(*time);
            assert_eq!(Time::try_from(&count), Ok(*time));
        }
        assert!(Time::try_from(&Count::Zero).is_err());
        assert!(Time::try_from(&Count::Thirteen).is_err());
        assert!(Time::try_from(&Count::NameOfThisRule).is_err());
        assert!(!Time::Twelve.is_thirty() && Time::TwelveThirty.is_thirty());
    }
}
