//! The page's tutorial plays a prepared match (web/src/director/tutorial/script.ts). Here the real
//! game plays the same match, and has to send the very same messages: the tutorial must never
//! teach something the game would not do. `tutorial.json` is written by the page's own tests.

use chrono::{TimeZone, Utc};
use crazytime_server::{
    card::{Card, TOTAL_CARDS},
    game::{GameState, LobbySettings, MaxCardsPickedUpWhenLosing, round::InputPlayerAction},
    lobby::{Ctx, LobbyBroadcaster, PlayerId},
    timers::Timers,
};
use rand::{SeedableRng, rngs::StdRng};
use serde_json::{Value, json};

const N_CARDS: usize = 3;

/// without the times of day: those are the only thing that may differ
fn timeless(mut message: Value) -> Value {
    match &mut message {
        Value::Object(fields) => {
            for key in ["time", "started_at", "occured"] {
                // (a card's own "time" stays)
                if !fields.contains_key("clock") {
                    fields.remove(key);
                }
            }
            for field in fields.values_mut() {
                *field = timeless(field.take());
            }
        }
        Value::Array(items) => {
            for item in items {
                *item = timeless(item.take());
            }
        }
        _ => {}
    }
    message
}

fn is(card: &Card, scripted: &Value) -> bool {
    json!(card) == *scripted
}

/// the player and the card laid, if the message is about one
fn laid(message: &Value) -> Option<(usize, &Value)> {
    let action = message.get("ActionPerformed")?;
    let card = action["type"]
        .get("Move")?
        .get("CountAndLayCard")?
        .get("card")?;
    Some((action["player_id"].as_u64()? as usize, card))
}

#[test]
fn a_real_game_goes_like_the_tutorial() {
    let script: Vec<Value> = serde_json::from_str(include_str!("tutorial.json")).unwrap();
    let mut rng = StdRng::seed_from_u64(1);
    let mut timers = Timers::default();
    let mut now = Utc.with_ymd_and_hms(2026, 1, 1, 12, 0, 0).unwrap();
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
    let mut out = LobbyBroadcaster::new();
    out.add_player_tx(PlayerId::from(0), tx);

    let settings = LobbySettings {
        n_cards_per_player: Some(N_CARDS),
        max_cards_picked_up_when_losing: MaxCardsPickedUpWhenLosing::Finite(5),
        auto_start_match: None,
        auto_start_round: None,
        ..LobbySettings::default()
    };
    let mut game = GameState::new(&settings, &mut rng);
    let mut ctx = Ctx {
        now,
        out: &out,
        timers: &mut timers,
        rng: &mut rng,
    };
    let players: Vec<PlayerId> = (0..3).map(PlayerId::from).collect();
    game.start_match(&mut ctx, players.clone()).unwrap();

    // everyone is dealt the first three cards they lay
    let state = game.current_match.as_mut().unwrap();
    let mut deck: Vec<Card> = players
        .iter()
        .flat_map(|player| state.players.take_cards(player, N_CARDS))
        .collect();
    let left = state.card_pool.n_cards();
    deck.extend(state.card_pool.take_cards(left));
    assert_eq!(deck.len(), TOTAL_CARDS);
    for (seat, player) in players.iter().enumerate() {
        let own = script.iter().filter_map(laid).filter(|(by, _)| *by == seat);
        for (_, card) in own.take(N_CARDS) {
            let at = deck.iter().position(|c| is(c, card));
            let card = deck.remove(at.unwrap_or_else(|| panic!("{card} is dealt already")));
            state.players.add_cards_to_bottom(player, vec![card]);
        }
        assert_eq!(state.players.hand_len(player), N_CARDS);
    }
    state.card_pool.add_cards(deck.into_iter());

    for (n, message) in script.iter().enumerate() {
        now += chrono::Duration::milliseconds(1500);
        ctx.now = now;
        if let Some(round) = message.get("RoundStarted") {
            let starter = PlayerId::from(round["starting_player"].as_u64().unwrap() as usize);
            let state = game.current_match.as_mut().unwrap();
            // (who starts the first round is up to chance)
            let next = *state.next_starter.get_or_insert(starter);
            assert_eq!(next, starter, "message {n}: starts the round");
            game.start_round(&mut ctx).unwrap();
        } else if let Some(action) = message.get("ActionPerformed") {
            let player = PlayerId::from(action["player_id"].as_u64().unwrap() as usize);
            if let Some((_, card)) = laid(message) {
                // picked up cards are shuffled: the one the script wants may be any of them
                let players = &mut game.current_match.as_mut().unwrap().players;
                let mut hand = players.take_cards(&player, TOTAL_CARDS);
                let at = hand.iter().position(|c| is(c, card));
                let top = hand.remove(at.unwrap_or_else(|| panic!("message {n}: has no {card}")));
                hand.push(top);
                players.add_cards_to_bottom(&player, hand);
            }
            let input = match action["type"].get("Move") {
                Some(laid) => {
                    json!({ "Move": { "CountAndLayCard": laid["CountAndLayCard"]["count"] } })
                }
                None => action["type"].clone(),
            };
            let input: InputPlayerAction = serde_json::from_value(input).unwrap();
            game.handle_action(&mut ctx, player, input);
        }
        let sent = json!(
            rx.try_recv()
                .unwrap_or_else(|_| panic!("message {n} is not sent: {message}"))
        );
        assert_eq!(timeless(sent), timeless(message.clone()), "message {n}");
    }
    assert_eq!(game.last_match_winner, Some(PlayerId::from(0)));
}
