//! What a reported mistake says about why something else was expected.

use chrono::{TimeZone, Utc};
use crazytime_server::{
    ServerMessage,
    card::{Card, ClockType, TOTAL_CARDS, Time},
    game::{
        GameState, LobbySettings,
        round::{Count, InputPlayerAction, InputPlayerMove, RoundTerminationType},
    },
    lobby::{Ctx, LobbyBroadcaster, PlayerId},
    timers::Timers,
};
use rand::{SeedableRng, rngs::StdRng};

/// Three players lay these cards in turn, each saying what the table expects (the rules every game
/// starts with). Then the next one says something else, and is reported. Returns the rules behind
/// what was expected, each with the number of the move that set it off.
fn causes_after(cards: &[Card]) -> Vec<(usize, usize)> {
    let mut rng = StdRng::seed_from_u64(1);
    let mut timers = Timers::default();
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
    let mut out = LobbyBroadcaster::new();
    let players: Vec<PlayerId> = (0..3).map(PlayerId::from).collect();
    out.add_player_tx(players[0], tx);
    let mut game = GameState::new(&LobbySettings::default(), &mut rng);
    let mut ctx = Ctx {
        now: Utc.with_ymd_and_hms(2026, 1, 1, 12, 0, 0).unwrap(),
        out: &out,
        timers: &mut timers,
        rng: &mut rng,
    };
    game.start_match(&mut ctx, players.clone()).unwrap();
    game.current_match.as_mut().unwrap().next_starter = Some(players[0]);
    game.start_round(&mut ctx).unwrap();

    let filler = Card {
        clock: ClockType::Sun,
        time: Time::Five,
    };
    for (n, card) in cards.iter().chain([&filler]).enumerate() {
        ctx.now += chrono::Duration::milliseconds(1500);
        let player = players[n % 3];
        let state = game.current_match.as_mut().unwrap();
        state.players.take_cards(&player, TOTAL_CARDS);
        state.players.add_cards_to_bottom(&player, vec![*card]);
        let count = if n < cards.len() {
            let expected = serde_json::to_value(
                crazytime_server::game::round::ExpectedAction::from(game.expectation().unwrap()),
            )
            .unwrap();
            serde_json::from_value(expected["Move"]["moves"][0]["CountAndLayCard"].clone()).unwrap()
        } else {
            Count::NineteenThirty
        };
        let lay = InputPlayerMove::CountAndLayCard(count);
        game.handle_action(&mut ctx, player, InputPlayerAction::Move(lay));
    }
    ctx.now += chrono::Duration::milliseconds(2500);
    game.handle_action(&mut ctx, players[0], InputPlayerAction::ReportError);
    while let Ok(message) = rx.try_recv() {
        if let ServerMessage::RoundEnded(RoundTerminationType::ErrorReported { errors, .. }) =
            message
        {
            let context = errors[0].context.as_ref().unwrap();
            assert_eq!(
                context.action_number,
                cards.len() + 1,
                "only the last move was wrong"
            );
            return context
                .causes
                .iter()
                .map(|cause| (cause.rule_id, cause.activated_by.action_number))
                .collect();
        }
    }
    panic!("nothing was reported");
}

const fn machine(time: Time) -> Card {
    Card {
        clock: ClockType::TimeMachine,
        time,
    }
}
const PLAIN: Card = Card {
    clock: ClockType::Sun,
    time: Time::Five,
};
/// the rule about time machines
const REVERSE: usize = 1;

#[test]
fn a_time_machine_is_behind_the_count_for_as_long_as_it_runs_backwards() {
    let m = machine(Time::Seven);
    assert_eq!(causes_after(&[PLAIN, PLAIN]), []);
    assert_eq!(causes_after(&[m]), [(REVERSE, 1)]);
    assert_eq!(causes_after(&[m, PLAIN, PLAIN]), [(REVERSE, 1)]);
    // a second one turns it back: no rule is behind it, right away and later
    assert_eq!(causes_after(&[m, PLAIN, m]), []);
    assert_eq!(causes_after(&[m, m, PLAIN]), []);
    // and a third turns it again
    assert_eq!(causes_after(&[m, m, m, PLAIN]), [(REVERSE, 3)]);
}
