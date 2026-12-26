//! Within the reaction time after a mistake the round goes on as if it had not been made.

use chrono::{TimeZone, Utc};
use crazytime_server::{
    ServerMessage,
    card::{Card, ClockType, TOTAL_CARDS, Time},
    game::{
        GameState, LobbySettings,
        round::{Count, HitType, InputPlayerAction, InputPlayerMove, RoundTerminationType},
    },
    lobby::{Ctx, LobbyBroadcaster, PlayerId},
    timers::Timers,
};
use rand::{SeedableRng, rngs::StdRng};

const PLAIN: Card = Card {
    clock: ClockType::Sun,
    time: Time::Five,
};
/// turns the count around
const MACHINE: Card = Card {
    clock: ClockType::TimeMachine,
    time: Time::Seven,
};

fn lay(count: Count) -> InputPlayerAction {
    InputPlayerAction::Move(InputPlayerMove::CountAndLayCard(count))
}

/// Three players with these hands (top card first) do `actions` (who, how many ms into the round, what), player 0
/// starts. Returns how the round ends.
fn end_of(
    hands: [&[Card]; 3],
    actions: &[(usize, i64, InputPlayerAction)],
) -> RoundTerminationType {
    let mut rng = StdRng::seed_from_u64(1);
    let mut timers = Timers::default();
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
    let mut out = LobbyBroadcaster::new();
    let players: Vec<PlayerId> = (0..3).map(PlayerId::from).collect();
    out.add_player_tx(players[0], tx);
    let mut game = GameState::new(&LobbySettings::default(), &mut rng);
    let start = Utc.with_ymd_and_hms(2026, 1, 1, 12, 0, 0).unwrap();
    let mut ctx = Ctx {
        now: start,
        out: &out,
        timers: &mut timers,
        rng: &mut rng,
    };
    game.start_match(&mut ctx, players.clone()).unwrap();
    let state = game.current_match.as_mut().unwrap();
    state.next_starter = Some(players[0]);
    for (player, hand) in players.iter().zip(hands) {
        state.players.take_cards(player, TOTAL_CARDS);
        state
            .players
            .add_cards_to_bottom(player, hand.iter().rev().copied().collect());
    }
    game.start_round(&mut ctx).unwrap();
    for (player, at, action) in actions {
        ctx.now = start + chrono::Duration::milliseconds(*at);
        game.handle_action(&mut ctx, players[*player], action.clone());
    }
    while let Ok(message) = rx.try_recv() {
        if let ServerMessage::RoundEnded(end) = message {
            return end;
        }
    }
    panic!("the round goes on");
}

#[test]
fn a_last_card_laid_by_mistake_does_not_win() {
    let end = end_of(
        [&[PLAIN], &[PLAIN; 3], &[PLAIN; 3]],
        &[
            (0, 0, lay(Count::Five)),
            (0, 500, InputPlayerAction::DeclareWin),
        ],
    );
    assert!(
        matches!(end, RoundTerminationType::FaultyWinDeclaration(player) if player == PlayerId::from(0)),
        "{end:?}"
    );
}

#[test]
fn a_rightful_win_counts_even_while_a_mistake_of_somebody_else_waits() {
    let end = end_of(
        [&[PLAIN], &[PLAIN; 3], &[PLAIN; 3]],
        &[
            (1, 0, InputPlayerAction::Hit(HitType::Single)),
            (0, 200, lay(Count::One)),
            (1, 400, lay(Count::Two)),
            (2, 600, lay(Count::Three)),
            (0, 800, InputPlayerAction::DeclareWin),
        ],
    );
    assert!(
        matches!(end, RoundTerminationType::PlayerWonMatch(player) if player == PlayerId::from(0)),
        "{end:?}"
    );
}

/// how many mistakes were reported, after player 1's first one, player 0's right card and what
/// player 1 says next
fn mistakes(first: InputPlayerAction, card: Card, says: Count) -> usize {
    let end = end_of(
        [&[card, PLAIN], &[MACHINE, PLAIN, PLAIN], &[PLAIN; 3]],
        &[
            (1, 0, first),
            (0, 200, lay(Count::One)),
            (1, 1200, lay(says)),
            (2, 3000, InputPlayerAction::ReportError),
        ],
    );
    match end {
        RoundTerminationType::ErrorReported { errors, .. } => errors.len(),
        end => panic!("{end:?}"),
    }
}

#[test]
fn a_right_card_triggers_its_rule_while_a_mistake_waits() {
    let wrong_hit = InputPlayerAction::Hit(HitType::Single);
    assert_eq!(mistakes(wrong_hit.clone(), MACHINE, Count::Twelve), 1);
    assert_eq!(mistakes(wrong_hit.clone(), MACHINE, Count::Two), 2);
    assert_eq!(mistakes(wrong_hit, PLAIN, Count::Two), 1);
}

#[test]
fn a_card_laid_by_mistake_triggers_nothing() {
    // player 1's time machine, laid out of turn
    assert_eq!(mistakes(lay(Count::One), PLAIN, Count::Two), 1);
    assert_eq!(mistakes(lay(Count::One), PLAIN, Count::Twelve), 2);
    // nor does it count together with the next one
    assert_eq!(mistakes(lay(Count::One), MACHINE, Count::Twelve), 1);
}
