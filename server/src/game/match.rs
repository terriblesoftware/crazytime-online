use crate::{
    ServerMessage,
    card::{Card, CardPool},
    game::{
        ActiveGameSettings, MaxCardsPickedUpWhenLosing,
        round::{RoundInfo, RoundState, RoundTerminationType},
    },
    lobby::{LobbyBroadcaster, PlayerId},
};
use chrono::{DateTime, Utc};
use rand::{
    Rng,
    seq::{IndexedRandom, SliceRandom},
};
use serde::Serialize;
use std::collections::HashMap;
use ts_rs::TS;

#[derive(Debug)]
pub struct MatchState {
    pub card_pool: CardPool,
    pub players: MatchPlayers,
    pub current_round: Option<RoundState>,
    /// who starts the next round; always re-validated against the seated players
    pub next_starter: Option<PlayerId>,
    /// set while an automatic round start is pending
    pub next_round_at: Option<DateTime<Utc>>,
}

/// the card pool cannot deal the requested number of cards to every player
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct NotEnoughCards;

/// what happened to the match after a round ended
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RoundOutcome {
    MatchContinues {
        /// one of these starts the next round
        starts_next: Vec<PlayerId>,
    },
    MatchWon(PlayerId),
}

impl MatchState {
    /// shuffles the deck and splits it evenly between the players: everyone gets `deck / players`
    /// (capped at `max_per_player`), the remainder stays in the pool. `seat_order` is the fixed
    /// seating for the match.
    pub fn new(
        seat_order: Vec<PlayerId>,
        max_per_player: Option<usize>,
        rng: &mut impl Rng,
    ) -> Result<Self, NotEnoughCards> {
        let mut card_pool = CardPool::new(rng);
        let even = card_pool.n_cards() / seat_order.len().max(1);
        let per_player = max_per_player.map_or(even, |max| max.min(even));
        if per_player == 0 {
            return Err(NotEnoughCards);
        }
        let hands = seat_order
            .iter()
            .map(|player| (*player, card_pool.take_cards(per_player)))
            .collect();
        Ok(Self {
            card_pool,
            players: MatchPlayers {
                order: seat_order,
                hands,
            },
            current_round: None,
            next_starter: None,
            next_round_at: None,
        })
    }

    /// a match as it was dealt before, in seat order (to replay a round, or after a restart)
    pub fn resume(
        hands: Vec<(PlayerId, Vec<Card>)>,
        pool: Vec<Card>,
        next_starter: impl Into<Option<PlayerId>>,
    ) -> Self {
        Self {
            card_pool: pool.into(),
            players: MatchPlayers {
                order: hands.iter().map(|(player, _)| *player).collect(),
                hands: hands.into_iter().collect(),
            },
            current_round: None,
            next_starter: next_starter.into(),
            next_round_at: None,
        }
    }

    pub fn info(&self) -> MatchInfo {
        MatchInfo {
            players: self
                .players
                .order
                .iter()
                .map(|id| MatchPlayerInfo {
                    id: *id,
                    n_cards: self.players.hand_len(id),
                })
                .collect(),
            n_cards_in_pool: self.card_pool.n_cards(),
            current_round: self.current_round.as_ref().map(RoundState::info),
            next_round_at: self.next_round_at,
        }
    }

    /// the player who starts the next round: the remembered starter if still seated, else random
    pub fn take_starter(&mut self, rng: &mut impl Rng) -> Option<PlayerId> {
        match self.next_starter.take() {
            Some(player) if self.players.contains(&player) => Some(player),
            _ => self.players.order.choose(rng).copied(),
        }
    }

    /// Ends the current round: broadcasts `RoundEnded`, moves cards and picks the next starter.
    /// Voided rounds are handled by `void_round` instead.
    pub fn end_round(
        &mut self,
        termination: RoundTerminationType,
        broadcaster: &LobbyBroadcaster,
        settings: &ActiveGameSettings,
        rng: &mut impl Rng,
    ) -> RoundOutcome {
        let Some(round) = self.current_round.take() else {
            return RoundOutcome::MatchContinues {
                starts_next: Vec::new(),
            };
        };
        broadcaster.broadcast(ServerMessage::RoundEnded(termination.clone()));

        if let RoundTerminationType::PlayerWonMatch(winner) = termination {
            return RoundOutcome::MatchWon(winner);
        }
        // (whoever made a mistake too has no reward coming: it is what they would have lost)
        if let RoundTerminationType::ErrorReported { reporter, errors } = &termination
            && settings.cards_removed_at_correct_error_report > 0
            && errors.iter().all(|error| error.player != *reporter)
        {
            let cards = self
                .players
                .take_cards(reporter, settings.cards_removed_at_correct_error_report);
            if !cards.is_empty() {
                broadcaster.broadcast(ServerMessage::PlayerGotRidOfCardsToPool {
                    player_id: *reporter,
                    n_cards: cards.len(),
                });
                self.card_pool.add_cards(cards.into_iter());
            }
        }

        let losers: Vec<PlayerId> = termination
            .losers()
            .into_iter()
            .filter(|player| self.players.contains(player))
            .collect();
        // starting the next round makes up for picking up the pile: where there was none but what
        // was laid by mistake, whoever started this one starts again
        let had_pile = round.has_right_card();
        let mut revealed: Vec<Card> = round.revealed_card_stacks.into_values().flatten().collect();
        revealed.shuffle(rng);

        // deal round-robin, each loser capped at the pickup limit; leftovers go to the pool
        let cap = match settings.max_cards_picked_up_when_losing {
            MaxCardsPickedUpWhenLosing::Finite(n) => n,
            MaxCardsPickedUpWhenLosing::Unlimited => usize::MAX,
        };
        // a loser always takes back at least the cards they laid by mistake (anti-dump)
        let limits: Vec<usize> = losers
            .iter()
            .map(|loser| cap.max(round.action_chain.wrong_cards(|player| player == *loser)))
            .collect();
        let mut picked: Vec<Vec<Card>> = vec![Vec::new(); losers.len()];
        let mut leftovers = Vec::new();
        let mut next = 0;
        for card in revealed {
            // round-robin over the losers that still have room
            let open = (0..losers.len())
                .map(|k| (next + k) % losers.len())
                .find(|&i| picked[i].len() < limits[i]);
            match open {
                Some(i) => {
                    picked[i].push(card);
                    next = i + 1;
                }
                None => leftovers.push(card),
            }
        }
        for (loser, cards) in losers.iter().zip(picked) {
            broadcaster.broadcast(ServerMessage::PlayerPickedUpRevealedCards {
                player_id: *loser,
                n_cards: cards.len(),
            });
            self.players.add_cards_to_bottom(loser, cards);
        }
        self.card_pool.add_cards(leftovers.into_iter());

        let starts_next = if had_pile {
            losers
        } else {
            vec![round.starting_player]
        };
        self.next_starter = starts_next.choose(rng).copied();
        RoundOutcome::MatchContinues { starts_next }
    }

    /// A seated player left mid-round: nobody loses. Their hand and revealed cards go to the pool,
    /// everyone else's revealed cards go back to the bottom of their own pile, and they leave the seat.
    pub fn remove_player(&mut self, player: &PlayerId, broadcaster: &LobbyBroadcaster) {
        let Some(hand) = self.players.remove(player) else {
            return;
        };
        self.card_pool.add_cards(hand.into_iter());
        let Some(round) = self.current_round.take() else {
            return;
        };
        for (owner, stack) in round.revealed_card_stacks {
            if self.players.contains(&owner) {
                self.players.add_cards_to_bottom(&owner, stack);
            } else {
                self.card_pool.add_cards(stack.into_iter());
            }
        }
        if round.starting_player != *player {
            self.next_starter = Some(round.starting_player);
        }
        broadcaster.broadcast(ServerMessage::RoundEnded(RoundTerminationType::Voided {
            player_left: *player,
        }));
    }

    /// Breaks the running round off, as if it had not been played: everyone's revealed cards go back to
    /// the bottom of their own pile, and whoever started it will start again.
    pub fn undo_round(&mut self) {
        let Some(round) = self.current_round.take() else {
            return;
        };
        for (owner, stack) in round.revealed_card_stacks {
            self.players.add_cards_to_bottom(&owner, stack);
        }
        self.next_starter = Some(round.starting_player);
    }

    /// every card is always somewhere: hands, revealed stacks or the pool
    pub fn total_cards(&self) -> usize {
        let in_hands: usize = self.players.hands.values().map(Vec::len).sum();
        let revealed: usize = self
            .current_round
            .as_ref()
            .map(|round| round.revealed_card_stacks.values().map(Vec::len).sum())
            .unwrap_or(0);
        in_hands + revealed + self.card_pool.n_cards()
    }
}

/// is sent when a new match starts, or a connection is acquired to a lobby with an existing match
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct MatchInfo {
    /// in seat order (the same for every client); the next player sits to your left
    players: Vec<MatchPlayerInfo>,
    n_cards_in_pool: usize,
    current_round: Option<RoundInfo>,
    /// set while an automatic round start is pending
    next_round_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct MatchPlayerInfo {
    id: PlayerId,
    /// cards in their hidden pile
    n_cards: usize,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub enum MatchTerminationType {
    PlayerWonMatch(PlayerId),
    /// fewer than 3 players remain, or the host cancelled it
    MatchCancelled,
}

#[derive(Debug, Default)]
pub struct MatchPlayers {
    /// seated players in seat order
    order: Vec<PlayerId>,
    /// the top of a pile is the end of its Vec
    hands: HashMap<PlayerId, Vec<Card>>,
}

impl MatchPlayers {
    /// everyone's cards in seat order, the top one last
    pub fn hands(&self) -> Vec<(PlayerId, Vec<Card>)> {
        self.order
            .iter()
            .map(|player| (*player, self.hands.get(player).cloned().unwrap_or_default()))
            .collect()
    }

    pub fn n_players(&self) -> usize {
        self.order.len()
    }

    pub fn get_player_vec(&self) -> &Vec<PlayerId> {
        &self.order
    }

    pub fn get(&self, index: usize) -> Option<&PlayerId> {
        self.order.get(index)
    }

    pub fn get_index(&self, player: &PlayerId) -> Option<usize> {
        self.order.iter().position(|seated| seated == player)
    }

    pub fn contains(&self, player: &PlayerId) -> bool {
        self.hands.contains_key(player)
    }

    pub fn get_hand(&self, player: &PlayerId) -> Option<&Vec<Card>> {
        self.hands.get(player)
    }

    pub fn hand_len(&self, player: &PlayerId) -> usize {
        self.hands.get(player).map_or(0, Vec::len)
    }

    /// takes the top card of a player's pile
    pub fn take_card(&mut self, player: &PlayerId) -> Option<Card> {
        self.hands.get_mut(player)?.pop()
    }

    /// takes up to n cards from the top of a player's pile
    pub fn take_cards(&mut self, player: &PlayerId, n_cards: usize) -> Vec<Card> {
        let Some(pile) = self.hands.get_mut(player) else {
            return Vec::new();
        };
        let keep = pile.len().saturating_sub(n_cards);
        pile.split_off(keep)
    }

    /// puts cards under a player's pile
    pub fn add_cards_to_bottom(&mut self, player: &PlayerId, mut cards: Vec<Card>) {
        if let Some(pile) = self.hands.get_mut(player) {
            cards.append(pile);
            *pile = cards;
        }
    }

    /// removes a player from the seating, returning their pile
    fn remove(&mut self, player: &PlayerId) -> Option<Vec<Card>> {
        self.order.retain(|seated| seated != player);
        self.hands.remove(player)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::game::round::{
        ActionChain, ActionError, ErrorContext, ErrorReason, ExpectedAction, PlayerActionType,
        PlayerMove, RevealedStacks,
    };
    use crate::{card::TOTAL_CARDS, game::LobbySettings, lobby::PlayerId};
    use rand::{SeedableRng, rngs::StdRng};

    fn ids(n: usize) -> Vec<PlayerId> {
        (0..n).map(PlayerId::from).collect()
    }

    fn settings(cap: MaxCardsPickedUpWhenLosing) -> ActiveGameSettings {
        let mut settings = ActiveGameSettings::from(&LobbySettings::default());
        settings.max_cards_picked_up_when_losing = cap;
        settings
    }

    /// puts `n` cards from player 0's pile onto each player's revealed stack
    fn timeout(losers: Vec<PlayerId>) -> RoundTerminationType {
        let expected = ExpectedAction::Move {
            players: losers.clone(),
            moves: Vec::new(),
        };
        RoundTerminationType::Timeout {
            losers,
            expected,
            unreported: Vec::new(),
        }
    }

    fn reveal(state: &mut MatchState, per_player: usize) {
        let mut round = RoundState::new(PlayerId::from(0), Utc::now());
        for player in state.players.order.clone() {
            let cards = state.players.take_cards(&player, per_player);
            round.revealed_card_stacks.insert(player, cards);
        }
        state.current_round = Some(round);
    }

    #[test]
    fn deals_and_conserves_cards() {
        let mut rng = StdRng::seed_from_u64(1);
        let state = MatchState::new(ids(6), Some(7), &mut rng).unwrap();
        assert_eq!(state.total_cards(), TOTAL_CARDS);
        assert!(state.info().players.iter().all(|p| p.n_cards == 7));
        assert!(MatchState::new(ids(3), Some(0), &mut rng).is_err());
        assert!(MatchState::new(ids(TOTAL_CARDS + 1), None, &mut rng).is_err());
    }

    #[test]
    fn splits_the_whole_deck_evenly_by_default() {
        let mut rng = StdRng::seed_from_u64(2);
        for players in 3..=12 {
            let state = MatchState::new(ids(players), None, &mut rng).unwrap();
            let each = TOTAL_CARDS / players;
            assert!(state.info().players.iter().all(|p| p.n_cards == each));
            assert_eq!(state.info().n_cards_in_pool, TOTAL_CARDS - each * players);
            assert_eq!(state.total_cards(), TOTAL_CARDS);
        }
        // 63 cards, 8 players: 7 each, 7 left on the table
        let state = MatchState::new(ids(8), None, &mut rng).unwrap();
        assert_eq!(state.info().players[0].n_cards, 7);
        assert_eq!(state.info().n_cards_in_pool, 7);
    }

    #[test]
    fn a_cap_above_the_even_share_still_splits_evenly() {
        let mut rng = StdRng::seed_from_u64(3);
        let state = MatchState::new(ids(10), Some(20), &mut rng).unwrap();
        assert!(state.info().players.iter().all(|p| p.n_cards == 6));
        assert_eq!(state.info().n_cards_in_pool, 3);
    }

    #[test]
    fn timeout_splits_round_robin_with_cap() {
        let mut rng = StdRng::seed_from_u64(2);
        let mut state = MatchState::new(ids(4), Some(7), &mut rng).unwrap();
        reveal(&mut state, 3); // 12 revealed
        let losers = vec![PlayerId::from(1), PlayerId::from(2)];
        let outcome = state.end_round(
            timeout(losers.clone()),
            &LobbyBroadcaster::new(),
            &settings(MaxCardsPickedUpWhenLosing::Finite(5)),
            &mut rng,
        );
        let starts_next = losers.clone();
        assert_eq!(outcome, RoundOutcome::MatchContinues { starts_next });
        // each loser had 4 left, picks 5; 2 leftovers to the pool
        assert_eq!(state.players.hand_len(&losers[0]), 9);
        assert_eq!(state.players.hand_len(&losers[1]), 9);
        assert_eq!(state.total_cards(), TOTAL_CARDS);
        assert!(losers.contains(&state.next_starter.unwrap()));
    }

    /// player 0 laid the first `n` of their cards by mistake
    fn mistakes(before: ActionChain, revealed: &RevealedStacks, n: usize) -> ActionChain {
        let player = PlayerId::from(0);
        let error = |card: &Card| ActionError {
            player,
            reason: ErrorReason::MoveOutOfTurn,
            occured: Utc::now(),
            context: Some(ErrorContext {
                action: PlayerActionType::Move(PlayerMove::LayCard(*card)),
                action_number: 1,
                expected: ExpectedAction::ReportError,
                causes: Vec::new(),
            }),
        };
        ActionChain::ReportError {
            errors: revealed[&player].iter().take(n).map(error).collect(),
            chain_before_first_error: Box::new(before),
        }
    }

    /// player 0 lays `dumped` cards by mistake; players 1 and 2 reveal one card each
    fn dump(state: &mut MatchState, dumped: usize) {
        let mut round = RoundState::new(PlayerId::from(0), Utc::now());
        for (player, n) in [(0, dumped), (1, 1), (2, 1)] {
            let player = PlayerId::from(player);
            let cards = state.players.take_cards(&player, n);
            round.revealed_card_stacks.insert(player, cards);
        }
        round.action_chain = mistakes(round.action_chain, &round.revealed_card_stacks, dumped);
        state.current_round = Some(round);
    }

    #[test]
    fn dumping_cards_by_mistake_does_not_pay() {
        let mut rng = StdRng::seed_from_u64(5);
        let mut state = MatchState::new(ids(3), Some(10), &mut rng).unwrap();
        dump(&mut state, 9);
        state.end_round(
            timeout(vec![PlayerId::from(0)]),
            &LobbyBroadcaster::new(),
            &settings(MaxCardsPickedUpWhenLosing::Finite(5)),
            &mut rng,
        );
        // 1 card left in hand + 9 picked up (not just 5): the dump is undone
        assert_eq!(state.players.hand_len(&PlayerId::from(0)), 10);
        assert_eq!(state.total_cards(), TOTAL_CARDS);
    }

    #[test]
    fn a_few_cards_laid_by_mistake_keep_the_normal_cap() {
        let mut rng = StdRng::seed_from_u64(6);
        let mut state = MatchState::new(ids(3), Some(10), &mut rng).unwrap();
        dump(&mut state, 6);
        let round = state.current_round.as_mut().unwrap();
        let before = round.action_chain.without_errors().clone();
        round.action_chain = mistakes(before, &round.revealed_card_stacks, 2);
        state.end_round(
            timeout(vec![PlayerId::from(0)]),
            &LobbyBroadcaster::new(),
            &settings(MaxCardsPickedUpWhenLosing::Finite(5)),
            &mut rng,
        );
        // max(5, 2) = 5 picked up of the 8 revealed
        assert_eq!(state.players.hand_len(&PlayerId::from(0)), 4 + 5);
        assert_eq!(state.total_cards(), TOTAL_CARDS);
    }

    #[test]
    fn unlimited_pickup_takes_everything() {
        let mut rng = StdRng::seed_from_u64(3);
        let mut state = MatchState::new(ids(3), Some(7), &mut rng).unwrap();
        reveal(&mut state, 2); // 6 revealed
        state.end_round(
            RoundTerminationType::HitPileLast(PlayerId::from(0)),
            &LobbyBroadcaster::new(),
            &settings(MaxCardsPickedUpWhenLosing::Unlimited),
            &mut rng,
        );
        assert_eq!(state.players.hand_len(&PlayerId::from(0)), 5 + 6);
        assert_eq!(state.next_starter, Some(PlayerId::from(0)));
        assert_eq!(state.total_cards(), TOTAL_CARDS);
    }

    #[test]
    fn leaving_mid_round_voids_it() {
        let mut rng = StdRng::seed_from_u64(4);
        let mut state = MatchState::new(ids(4), Some(7), &mut rng).unwrap();
        reveal(&mut state, 2);
        let pool_before = state.card_pool.n_cards();
        state.remove_player(&PlayerId::from(3), &LobbyBroadcaster::new());
        assert!(state.current_round.is_none());
        assert_eq!(state.players.n_players(), 3);
        // the leaver's 5 in hand + 2 revealed went to the pool
        assert_eq!(state.card_pool.n_cards(), pool_before + 7);
        // everyone else got their 2 revealed cards back
        for player in ids(3) {
            assert_eq!(state.players.hand_len(&player), 7);
        }
        assert_eq!(state.total_cards(), TOTAL_CARDS);
        // the round's starter (player 0) starts again
        assert_eq!(state.take_starter(&mut rng), Some(PlayerId::from(0)));
    }
}
