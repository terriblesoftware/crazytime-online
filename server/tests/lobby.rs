mod sim;

use crazytime_server::{
    ErrorMessage, ServerMessage,
    bots::{BotLevel, BotPolicy, BotSkill},
    game::{
        LobbySettings,
        r#match::MatchTerminationType,
        round::{
            Count, ErrorReason, ExpectedAction, InputPlayerAction, InputPlayerMove,
            RoundTerminationType,
        },
    },
    lobby::{HostMessage, LeftLobbyReason, LobbyMessage, LobbyStatus, PlayerId},
    rules::ChosenRule,
    timers::TimerKey,
};
use sim::Sim;
use std::time::Duration;

fn has(log: &[ServerMessage], predicate: impl Fn(&ServerMessage) -> bool) -> bool {
    log.iter().any(predicate)
}

fn three_players() -> Sim {
    let mut sim = Sim::new(1);
    sim.join("bea");
    sim.join("cid");
    sim
}

fn manual_settings() -> LobbySettings {
    LobbySettings {
        auto_start_round: None,
        auto_start_match: None,
        ..LobbySettings::default()
    }
}

fn start_round(sim: &mut Sim) {
    sim.host(HostMessage::SetSettings(manual_settings()));
    sim.host(HostMessage::StartMatch);
    sim.host(HostMessage::StartRound);
}

#[test]
fn players_get_default_names_and_can_rename() {
    let mut sim = three_players();
    let snapshot = sim.log("cid").iter().find_map(|m| match m {
        ServerMessage::ConnectedToLobby(info) => Some(serde_json::to_value(info).unwrap()),
        _ => None,
    });
    let names: Vec<String> = snapshot.unwrap()["players"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p["name"].as_str().unwrap().to_string())
        .collect();
    assert_eq!(names, ["Player #1", "Player #2", "Player #3"]);

    sim.send("bea", LobbyMessage::SetName("  Bea  ".into()));
    assert!(has(
        sim.log("host"),
        |m| matches!(m, ServerMessage::PlayerRenamed { name, .. } if name == "Bea")
    ));
    sim.send("cid", LobbyMessage::SetName("bea".into()));
    assert!(has(sim.log("cid"), |m| matches!(
        m,
        ServerMessage::Error(ErrorMessage::NameTaken)
    )));
    sim.send("cid", LobbyMessage::SetName("x".repeat(21)));
    assert!(has(sim.log("cid"), |m| matches!(
        m,
        ServerMessage::Error(ErrorMessage::InvalidName)
    )));
    sim.send("cid", LobbyMessage::SetName("   ".into()));
    assert_eq!(
        sim.log("cid")
            .iter()
            .filter(|m| matches!(m, ServerMessage::Error(ErrorMessage::InvalidName)))
            .count(),
        2
    );
}

#[test]
fn longest_staying_player_becomes_host() {
    let mut sim = three_players();
    let bea = sim.id("bea");
    sim.send("host", LobbyMessage::LeaveLobby);
    assert!(has(sim.log("host"), |m| matches!(
        m,
        ServerMessage::LeftLobby(LeftLobbyReason::Left)
    )));
    assert!(has(
        sim.log("cid"),
        |m| matches!(m, ServerMessage::HostChanged(id) if *id == bea)
    ));
    assert_eq!(sim.lobby.host(), bea);
}

#[test]
fn last_human_leaving_closes_the_lobby() {
    let mut sim = Sim::new(2);
    sim.host(HostMessage::AddBot(BotSkill::even(BotLevel::Tenths(27))));
    sim.send("host", LobbyMessage::LeaveLobby);
    assert_eq!(sim.status, LobbyStatus::Closed);
    assert!(has(sim.log("host"), |m| matches!(
        m,
        ServerMessage::LeftLobby(_)
    )));
}

#[test]
fn host_only_messages_are_rejected_for_others() {
    let mut sim = three_players();
    sim.send("bea", LobbyMessage::Host(HostMessage::StartMatch));
    assert!(has(sim.log("bea"), |m| matches!(
        m,
        ServerMessage::Error(ErrorMessage::InsufficientPermissions)
    )));
    assert!(sim.lobby.game().current_match.is_none());
}

#[test]
fn kick_removes_the_player() {
    let mut sim = three_players();
    let bea = sim.id("bea");
    sim.host(HostMessage::KickPlayer(bea));
    assert!(has(sim.log("bea"), |m| matches!(
        m,
        ServerMessage::LeftLobby(LeftLobbyReason::KickedByHost)
    )));
    assert!(has(
        sim.log("cid"),
        |m| matches!(m, ServerMessage::PlayerLeft { player_id, .. } if *player_id == bea)
    ));
    let host = sim.id("host");
    sim.host(HostMessage::KickPlayer(host));
    assert!(has(sim.log("host"), |m| matches!(
        m,
        ServerMessage::Error(ErrorMessage::CannotKickSelf)
    )));
}

#[test]
fn lobby_full_rejects_joiners() {
    let mut sim = three_players();
    sim.host(HostMessage::SetSettings(LobbySettings {
        max_players: 3,
        ..LobbySettings::default()
    }));
    sim.join("dan");
    assert!(has(sim.log("dan"), |m| matches!(
        m,
        ServerMessage::Error(ErrorMessage::LobbyFull)
    )));
}

#[test]
fn invalid_settings_are_rejected() {
    let mut sim = Sim::new(3);
    sim.host(HostMessage::SetSettings(LobbySettings {
        action_timeout_rate: Duration::from_millis(10),
        ..LobbySettings::default()
    }));
    assert!(has(sim.log("host"), |m| matches!(
        m,
        ServerMessage::Error(ErrorMessage::InvalidSettings(_))
    )));
}

#[test]
fn disconnected_players_keep_their_seat_for_the_grace_period() {
    let mut sim = three_players();
    let bea = sim.id("bea");
    sim.disconnect("bea");
    assert!(has(
        sim.log("host"),
        |m| matches!(m, ServerMessage::PlayerOffline(id) if *id == bea)
    ));
    sim.reconnect("bea");
    assert!(has(
        sim.log("host"),
        |m| matches!(m, ServerMessage::PlayerBackOnline(id) if *id == bea)
    ));
    assert!(!sim.has_timer(TimerKey::Disconnect(sim.clients["bea"].session)));

    sim.disconnect("cid");
    let cid_session = sim.clients["cid"].session;
    assert!(sim.fire(TimerKey::Disconnect(cid_session)));
    assert!(has(sim.log("host"), |m| matches!(
        m,
        ServerMessage::PlayerLeft {
            reason: LeftLobbyReason::Disconnected,
            ..
        }
    )));
}

#[test]
fn timeout_makes_the_expected_player_lose() {
    let mut sim = three_players();
    start_round(&mut sim);
    // the first move takes as long as it likes
    assert!(!sim.has_timer(TimerKey::ActionTimeout));
    // (only one of them starts: whoever it is does what is right)
    let starter = sim
        .log("host")
        .iter()
        .find_map(|m| match m {
            ServerMessage::RoundStarted(round) => Some(round.starting_player),
            _ => None,
        })
        .unwrap();
    let name = ["host", "bea", "cid"]
        .into_iter()
        .find(|name| sim.id(name) == starter)
        .unwrap();
    sim.act(
        name,
        InputPlayerAction::Move(InputPlayerMove::CountAndLayCard(Count::One)),
    );
    assert!(sim.fire(TimerKey::ActionTimeout));
    let ended = sim.log("host").iter().find_map(|m| match m {
        ServerMessage::RoundEnded(RoundTerminationType::Timeout {
            losers,
            expected,
            unreported,
        }) => {
            assert!(unreported.is_empty());
            Some((losers.clone(), expected.clone()))
        }
        _ => None,
    });
    let (losers, expected) = ended.expect("the round ended");
    assert_eq!(losers.len(), 1);
    // and everyone hears what they should have done
    assert!(matches!(expected, ExpectedAction::Move { players, .. } if players == losers));
}

#[test]
fn unreported_error_times_out_for_everyone() {
    let mut sim = three_players();
    start_round(&mut sim);
    // a hit when nobody should hit is an error
    sim.act(
        "bea",
        InputPlayerAction::Hit(crazytime_server::game::round::HitType::Single),
    );
    assert!(sim.fire(TimerKey::ActionTimeout));
    let losers = sim.log("host").iter().find_map(|m| match m {
        ServerMessage::RoundEnded(RoundTerminationType::Timeout {
            losers,
            expected: ExpectedAction::ReportError,
            unreported,
        }) => {
            // and now everyone hears what the mistake was
            let [mistake] = unreported.as_slice() else {
                panic!("{unreported:?}")
            };
            assert_eq!(mistake.player, sim.id("bea"));
            assert_eq!(mistake.reason, ErrorReason::InvalidHit);
            assert!(mistake.context.is_some());
            Some(losers.len())
        }
        _ => None,
    });
    assert_eq!(losers, Some(3));
}

#[test]
fn reporting_without_an_error_loses() {
    let mut sim = three_players();
    start_round(&mut sim);
    let cid = sim.id("cid");
    sim.act("cid", InputPlayerAction::ReportError);
    assert!(has(
        sim.log("host"),
        |m| matches!(m, ServerMessage::RoundEnded(RoundTerminationType::FaultyErrorReport(id)) if *id == cid)
    ));
}

#[test]
fn leaving_mid_round_voids_it_and_cancels_below_three() {
    let mut sim = three_players();
    start_round(&mut sim);
    let bea = sim.id("bea");
    sim.send("bea", LobbyMessage::LeaveLobby);
    assert!(has(
        sim.log("host"),
        |m| matches!(m, ServerMessage::RoundEnded(RoundTerminationType::Voided { player_left }) if *player_left == bea)
    ));
    assert!(has(sim.log("host"), |m| matches!(
        m,
        ServerMessage::MatchEnded(MatchTerminationType::MatchCancelled)
    )));
}

#[test]
fn pause_holds_the_next_round() {
    let mut sim = three_players();
    sim.host(HostMessage::SetSettings(LobbySettings {
        auto_start_round: Some(Duration::from_secs(3)),
        auto_start_match: None,
        ..LobbySettings::default()
    }));
    sim.host(HostMessage::StartMatch);
    assert!(has(sim.log("bea"), |m| matches!(
        m,
        ServerMessage::RoundScheduled { .. }
    )));
    sim.host(HostMessage::SetAutoStartPaused(true));
    assert!(has(sim.log("bea"), |m| matches!(
        m,
        ServerMessage::AutoStartPausedChanged(true)
    )));
    assert!(!sim.has_timer(TimerKey::AutoStartRound));
    sim.clear_logs();
    sim.host(HostMessage::SetAutoStartPaused(false));
    assert!(has(sim.log("bea"), |m| matches!(
        m,
        ServerMessage::RoundScheduled { .. }
    )));
    assert!(sim.fire(TimerKey::AutoStartRound));
    assert!(has(sim.log("bea"), |m| matches!(
        m,
        ServerMessage::RoundStarted(_)
    )));
}

#[test]
fn reconnect_gets_a_fresh_snapshot() {
    let mut sim = three_players();
    start_round(&mut sim);
    sim.clear_logs();
    sim.disconnect("cid");
    sim.reconnect("cid");
    let snapshot = sim.log("cid").iter().find_map(|m| match m {
        ServerMessage::ConnectedToLobby(info) => Some(serde_json::to_value(info).unwrap()),
        _ => None,
    });
    let snapshot = snapshot.expect("snapshot after reconnect");
    assert!(snapshot["game"]["current_match"]["current_round"].is_object());
}

/// Bots (and an autopilot host) play matches back to back with automatic starts. Every event checks
/// card conservation; the run must finish every match without stalling.
fn soak(seed: u64, matches: usize, players: usize, all_rules: bool, level: BotLevel) {
    let mut sim = Sim::new(seed);
    for _ in 1..players {
        sim.host(HostMessage::AddBot(BotSkill::even(level)));
    }
    let host = sim.id("host");
    sim.lobby.set_autopilot(host, Some(BotPolicy::even(level)));
    sim.host(HostMessage::SetSettings(LobbySettings {
        auto_start_round: Some(Duration::from_secs(1)),
        auto_start_match: Some(Duration::from_secs(2)),
        ..LobbySettings::default()
    }));
    if all_rules {
        for _ in 0..30 {
            sim.host(HostMessage::AddNewRule);
        }
    }
    sim.host(HostMessage::StartMatch);
    let finished = sim.run_until(3_000_000, |sim| sim.lobby.game().matches_played >= matches);
    let game = sim.lobby.game();
    eprintln!(
        "seed {seed}: {} matches, {} events, {} rules, sim time {}",
        game.matches_played,
        sim.events,
        game.rule_manager.active_rules_info().len(),
        sim.now
    );
    assert!(
        finished,
        "seed {seed}: only {} of {matches} matches finished after {} events",
        sim.lobby.game().matches_played,
        sim.events
    );
}

#[test]
fn soak_100_matches_with_bots() {
    let levels = [
        BotLevel::Tenths(18),
        BotLevel::Tenths(27),
        BotLevel::Tenths(36),
        BotLevel::Tenths(45),
    ];
    for seed in 0..5 {
        soak(seed, 20, 6, false, levels[seed as usize % levels.len()]);
    }
}

#[test]
fn soak_with_every_rule_active() {
    for seed in 10..13 {
        soak(seed, 5, 5, true, BotLevel::Tenths(36));
    }
}

#[test]
fn soak_small_and_large_tables() {
    soak(20, 5, 3, false, BotLevel::Tenths(18));
    soak(21, 5, 9, false, BotLevel::Tenths(45));
}

#[test]
fn autopilot_plays_a_seat_on_dev_servers() {
    let mut sim = Sim::new(30);
    for _ in 0..3 {
        sim.host(HostMessage::AddBot(BotSkill::even(BotLevel::Tenths(45))));
    }
    sim.send(
        "host",
        LobbyMessage::SetAutopilot(Some(BotLevel::Tenths(45))),
    );
    sim.host(HostMessage::SetSettings(LobbySettings {
        auto_start_round: Some(Duration::from_secs(1)),
        auto_start_match: None,
        ..LobbySettings::default()
    }));
    sim.host(HostMessage::StartMatch);
    assert!(sim.run_until(200_000, |sim| { sim.lobby.game().matches_played >= 1 }));
    let host = sim.id("host");
    assert!(sim.log("host").iter().any(|m| matches!(m, ServerMessage::ActionPerformed(a) if serde_json::to_value(a).unwrap()["player_id"] == serde_json::json!(host))));
}

fn starter(sim: &Sim) -> crazytime_server::lobby::PlayerId {
    sim.log("host")
        .iter()
        .rev()
        .find_map(|m| match m {
            ServerMessage::RoundStarted(info) => Some(info.starting_player),
            _ => None,
        })
        .expect("a round started")
}

fn laid(log: &[ServerMessage]) -> usize {
    log.iter()
        .filter(|m| matches!(m, ServerMessage::ActionPerformed(_)))
        .count()
}

#[test]
fn laying_is_limited_to_one_card_per_second() {
    use crazytime_server::game::round::InputPlayerMove;
    let mut sim = three_players();
    start_round(&mut sim);
    sim.act("bea", InputPlayerAction::Move(InputPlayerMove::LayCard));
    sim.act("bea", InputPlayerAction::Move(InputPlayerMove::LayCard));
    assert_eq!(
        laid(sim.log("host")),
        1,
        "the second lay within a second is refused"
    );
    assert!(has(sim.log("bea"), |m| matches!(
        m,
        ServerMessage::Error(ErrorMessage::LayingTooFast)
    )));
    sim.now += chrono::Duration::milliseconds(1000);
    sim.act("bea", InputPlayerAction::Move(InputPlayerMove::LayCard));
    assert_eq!(laid(sim.log("host")), 2, "a second later it is fine");
}

#[test]
fn hitting_is_limited_to_once_per_second() {
    use crazytime_server::game::round::{HitType, PlayerActionType};
    let hits = |log: &[ServerMessage]| {
        log.iter()
            .filter(|m| {
                matches!(m, ServerMessage::ActionPerformed(a) if matches!(a.r#type, PlayerActionType::Hit(_)))
            })
            .count()
    };
    let mut sim = three_players();
    start_round(&mut sim);
    sim.act("bea", InputPlayerAction::Hit(HitType::Single));
    sim.act("bea", InputPlayerAction::Hit(HitType::Single));
    assert_eq!(
        hits(sim.log("host")),
        1,
        "a second hit within a second is refused"
    );
    assert!(has(sim.log("bea"), |m| matches!(
        m,
        ServerMessage::Error(ErrorMessage::HittingTooFast)
    )));
}

#[test]
fn dumping_cards_out_of_turn_gets_them_all_back() {
    use crazytime_server::game::round::InputPlayerMove;
    let mut sim = three_players();
    start_round(&mut sim);
    let first = starter(&sim);
    let (dumper, reporter) = if sim.id("bea") == first {
        ("cid", "host")
    } else {
        (
            "bea",
            if sim.id("cid") == first {
                "host"
            } else {
                "cid"
            },
        )
    };
    for _ in 0..8 {
        sim.act(dumper, InputPlayerAction::Move(InputPlayerMove::LayCard));
        sim.now += chrono::Duration::milliseconds(1100);
    }
    sim.act(reporter, InputPlayerAction::ReportError);
    let id = sim.id(dumper);
    let picked = sim.log("host").iter().find_map(|m| match m {
        ServerMessage::PlayerPickedUpRevealedCards { player_id, n_cards } if *player_id == id => {
            Some(*n_cards)
        }
        _ => None,
    });
    // the pickup cap is 5, but all 8 dumped cards come back
    assert_eq!(picked, Some(8));
    sim.check_invariants();
}

#[test]
fn players_get_skins_and_bots_get_robot_hands() {
    use crazytime_server::lobby::{HandAccessory, HandSkin};
    let mut sim = three_players();
    let mitts = HandSkin::Human {
        tone: 3,
        accessory: Some(HandAccessory::OvenMitt),
    };
    sim.send("bea", LobbyMessage::SetSkin(mitts));
    let bea = sim.id("bea");
    assert!(has(sim.log("host"), |m| matches!(
        m,
        ServerMessage::PlayerSkinChanged { player_id, skin } if *player_id == bea && *skin == mitts
    )));
    // robot hands are reserved for bots; out-of-range palettes are refused
    sim.send("cid", LobbyMessage::SetSkin(HandSkin::Robot));
    sim.send(
        "cid",
        LobbyMessage::SetSkin(HandSkin::Human {
            tone: 99,
            accessory: None,
        }),
    );
    let refused = sim
        .log("cid")
        .iter()
        .filter(|m| matches!(m, ServerMessage::Error(ErrorMessage::InvalidSkin)))
        .count();
    assert_eq!(refused, 2);
}

#[test]
fn the_host_can_reset_added_rules() {
    let mut sim = three_players();
    sim.host(HostMessage::AddNewRule);
    sim.host(HostMessage::AddNewRule);
    assert_eq!(sim.lobby.game().rule_manager.active_rules_info().len(), 4);
    sim.host(HostMessage::ResetRules);
    // the two default rules stay
    assert_eq!(sim.lobby.game().rule_manager.active_rules_info().len(), 2);
    let removed = sim
        .log("host")
        .iter()
        .filter(|m| matches!(m, ServerMessage::RuleRemoved(_)))
        .count();
    assert_eq!(removed, 2);
}

#[test]
fn the_host_can_change_how_well_a_bot_plays() {
    let mut sim = Sim::new(3);
    sim.host(HostMessage::AddBot(BotSkill::even(BotLevel::Tenths(18))));
    let bot = sim
        .log("host")
        .iter()
        .find_map(|m| match m {
            ServerMessage::PlayerJoined(info) => serde_json::to_value(info).ok(),
            _ => None,
        })
        .expect("a bot joined");
    let id: crazytime_server::lobby::PlayerId = serde_json::from_value(bot["id"].clone()).unwrap();
    // both levels, set apart: slow, and never wrong
    let skill = BotSkill {
        accuracy: BotLevel::Infinite,
        speed: BotLevel::Tenths(18),
    };
    sim.host(HostMessage::SetBotSkill(id, skill));
    assert!(has(sim.log("host"), |m| matches!(
        m,
        ServerMessage::BotSkillChanged { skill: now, .. } if *now == skill
    )));
    // humans are not bots
    let host = sim.id("host");
    sim.host(HostMessage::SetBotSkill(host, skill));
    assert!(has(sim.log("host"), |m| matches!(
        m,
        ServerMessage::Error(ErrorMessage::UnknownPlayer)
    )));
}

#[test]
fn reported_errors_explain_what_was_expected() {
    use crazytime_server::game::round::InputPlayerMove;
    let mut sim = three_players();
    start_round(&mut sim);
    let first = starter(&sim);
    let (wrong, reporter) = if sim.id("bea") == first {
        ("cid", "host")
    } else {
        (
            "bea",
            if sim.id("cid") == first {
                "host"
            } else {
                "cid"
            },
        )
    };
    sim.act(wrong, InputPlayerAction::Move(InputPlayerMove::LayCard));
    sim.now += chrono::Duration::milliseconds(2500);
    sim.act(reporter, InputPlayerAction::ReportError);
    let errors = sim
        .log("host")
        .iter()
        .find_map(|m| match m {
            ServerMessage::RoundEnded(end @ RoundTerminationType::ErrorReported { .. }) => {
                Some(serde_json::to_value(end).unwrap())
            }
            _ => None,
        })
        .expect("the error was reported");
    let context = &errors["ErrorReported"]["errors"][0]["context"];
    assert_eq!(context["action_number"], 1);
    assert_eq!(
        context["expected"]["Move"]["players"],
        serde_json::json!([first])
    );
    assert!(context["causes"].as_array().is_some_and(Vec::is_empty));
}

/// a second mistake before anyone could react to the first is judged as if that had not happened,
/// so that is what its explanation says too; after that, there was a mistake to report
#[test]
fn a_mistake_after_another_says_what_was_really_expected() {
    use crazytime_server::game::round::{ErrorReason, HitType};
    let mut sim = three_players();
    start_round(&mut sim);
    let hit = InputPlayerAction::Hit(HitType::Single);
    sim.act("bea", hit.clone());
    sim.now += chrono::Duration::milliseconds(700);
    sim.act("cid", hit.clone());
    sim.now += chrono::Duration::milliseconds(2500);
    sim.act("host", hit);
    sim.act("bea", InputPlayerAction::ReportError);
    let errors = sim
        .log("host")
        .iter()
        .find_map(|m| match m {
            ServerMessage::RoundEnded(RoundTerminationType::ErrorReported { errors, .. }) => {
                Some(errors.clone())
            }
            _ => None,
        })
        .expect("the errors were reported");
    let expected = |i: usize| errors[i].context.as_ref().unwrap().expected.clone();
    assert!(matches!(expected(0), ExpectedAction::Move { .. }));
    assert!(matches!(expected(1), ExpectedAction::Move { .. }));
    assert!(matches!(expected(2), ExpectedAction::ReportError));
    assert_eq!(errors[1].reason, ErrorReason::InvalidHit);
    assert_eq!(errors[2].reason, ErrorReason::HitAfterError);
}

/// a lobby full of bots plays `seed`'s matches; everything the host saw
fn bot_matches(seed: u64) -> String {
    let mut sim = Sim::new(seed);
    sim.send(
        "host",
        LobbyMessage::SetAutopilot(Some(BotLevel::Tenths(18))),
    );
    for level in [
        BotLevel::Tenths(18),
        BotLevel::Tenths(27),
        BotLevel::Tenths(36),
        BotLevel::Tenths(45),
    ] {
        sim.host(HostMessage::AddBot(BotSkill::even(level)));
    }
    sim.host(HostMessage::SetSettings(LobbySettings {
        n_cards_per_player: Some(6),
        auto_start_match: Some(Duration::from_secs(2)),
        cards_removed_at_correct_error_report: 1,
        ..LobbySettings::default()
    }));
    for _ in 0..6 {
        sim.host(HostMessage::AddNewRule);
    }
    sim.host(HostMessage::StartMatch);
    sim.run_until(4000, |_| false);
    sim.log("host")
        .iter()
        .map(|message| format!("{message:?}\n"))
        .collect()
}

#[test]
fn the_same_seed_plays_the_same_game() {
    // the lobby is a deterministic state machine: nothing may depend on hash order or the clock
    for seed in 0..4 {
        let first = bot_matches(seed);
        assert!(first.contains("RoundEnded"), "the bots played");
        assert_eq!(first, bot_matches(seed), "seed {seed}");
    }
}

#[test]
fn a_spectator_is_not_dealt_in_and_does_not_count() {
    let mut sim = three_players();
    sim.join("dan");
    let dan = sim.id("dan");
    sim.send("dan", LobbyMessage::SetSpectating(true));
    assert!(has(sim.log("host"), |m| matches!(
        m,
        ServerMessage::SpectatingChanged { player_id, spectating: true } if *player_id == dan
    )));
    start_round(&mut sim);
    let seated = |sim: &Sim, id| {
        sim.lobby
            .game()
            .current_match
            .as_ref()
            .is_some_and(|m| m.players.contains(&id))
    };
    assert!(!seated(&sim, dan), "a spectator is not dealt in");
    assert_eq!(
        sim.lobby
            .game()
            .current_match
            .as_ref()
            .map(|m| m.players.n_players()),
        Some(3)
    );
    // playing again: dealt into the next match, not this one
    sim.send("dan", LobbyMessage::SetSpectating(false));
    assert!(!seated(&sim, dan));
    sim.host(HostMessage::CancelMatch);
    sim.host(HostMessage::StartMatch);
    assert!(seated(&sim, dan));
}

#[test]
fn watching_mid_round_gives_up_the_seat_like_leaving() {
    let mut sim = three_players();
    sim.join("dan");
    start_round(&mut sim);
    let dan = sim.id("dan");
    sim.send("dan", LobbyMessage::SetSpectating(true));
    // the round is voided and the seat is gone, but dan is still in the lobby, watching
    assert!(has(
        sim.log("host"),
        |m| matches!(m, ServerMessage::RoundEnded(RoundTerminationType::Voided { player_left }) if *player_left == dan)
    ));
    let current = sim
        .lobby
        .game()
        .current_match
        .as_ref()
        .expect("three still play");
    assert!(!current.players.contains(&dan));
    assert_eq!(current.total_cards(), crazytime_server::card::TOTAL_CARDS);
    assert!(sim.lobby.player_of(&sim.clients["dan"].session).is_some());
    // spectators do not count: down to two players, the next match cannot start
    sim.send("cid", LobbyMessage::SetSpectating(true));
    assert!(has(sim.log("host"), |m| matches!(
        m,
        ServerMessage::MatchEnded(MatchTerminationType::MatchCancelled)
    )));
    sim.host(HostMessage::StartMatch);
    assert!(has(sim.log("host"), |m| matches!(
        m,
        ServerMessage::Error(ErrorMessage::TooFewPlayers)
    )));
}

#[test]
fn bots_are_bot_n_and_people_are_player_n() {
    let mut sim = Sim::new(5);
    let names = |sim: &Sim| -> Vec<String> {
        let snapshot = sim.log("host").iter().rev().find_map(|m| match m {
            ServerMessage::ConnectedToLobby(info) => Some(serde_json::to_value(info).unwrap()),
            _ => None,
        });
        let mut names: Vec<String> = snapshot.unwrap()["players"]
            .as_array()
            .unwrap()
            .iter()
            .map(|p| p["name"].as_str().unwrap().to_string())
            .collect();
        names.sort();
        names
    };
    // each kind counts on its own, whatever order they come in
    sim.host(HostMessage::AddBot(BotSkill::even(BotLevel::Tenths(27))));
    sim.join("bea");
    sim.host(HostMessage::AddBot(BotSkill::even(BotLevel::Tenths(36))));
    sim.send("host", LobbyMessage::FetchLobbyInfo);
    assert_eq!(names(&sim), ["Bot #1", "Bot #2", "Player #1", "Player #2"]);
    // a leaver's number is given to the next one of their kind
    let first_bot = sim
        .log("host")
        .iter()
        .rev()
        .find_map(|m| match m {
            ServerMessage::ConnectedToLobby(info) => Some(serde_json::to_value(info).unwrap()),
            _ => None,
        })
        .and_then(|info| {
            info["players"].as_array().and_then(|players| {
                players
                    .iter()
                    .find(|p| p["name"] == "Bot #1")
                    .and_then(|p| p["id"].as_u64())
            })
        })
        .expect("Bot #1 is here");
    sim.host(HostMessage::KickPlayer(PlayerId::from(first_bot as usize)));
    sim.host(HostMessage::AddBot(BotSkill::even(BotLevel::Tenths(18))));
    sim.send("host", LobbyMessage::FetchLobbyInfo);
    assert_eq!(names(&sim), ["Bot #1", "Bot #2", "Player #1", "Player #2"]);
    // nobody can pass for a bot
    for name in ["Bot #7", "bot#2", "BOT # 12"] {
        sim.send("bea", LobbyMessage::SetName(name.into()));
    }
    let refused = sim
        .log("bea")
        .iter()
        .filter(|m| matches!(m, ServerMessage::Error(ErrorMessage::NameReserved)))
        .count();
    assert_eq!(refused, 3);
    // but a name merely starting with "Bot" is fine
    sim.send("bea", LobbyMessage::SetName("Botanist".into()));
    assert!(has(
        sim.log("host"),
        |m| matches!(m, ServerMessage::PlayerRenamed { name, .. } if name == "Botanist")
    ));
}

#[test]
fn level_infinity_never_makes_a_mistake() {
    for seed in 0..6 {
        let mut sim = Sim::new(100 + seed);
        sim.send("host", LobbyMessage::SetAutopilot(Some(BotLevel::Infinite)));
        for _ in 0..4 {
            sim.host(HostMessage::AddBot(BotSkill::even(BotLevel::Infinite)));
        }
        sim.host(HostMessage::SetSettings(LobbySettings {
            n_cards_per_player: Some(8),
            auto_start_match: Some(Duration::from_secs(2)),
            ..LobbySettings::default()
        }));
        // plenty of rules, so there is plenty to get wrong
        for _ in 0..10 {
            sim.host(HostMessage::AddNewRule);
        }
        sim.host(HostMessage::StartMatch);
        sim.run_until(6000, |_| false);
        let log = sim.log("host");
        let rounds = log
            .iter()
            .filter(|m| matches!(m, ServerMessage::RoundEnded(_)))
            .count();
        assert!(
            rounds > 10,
            "seed {seed}: the bots played ({rounds} rounds)"
        );
        for message in log {
            match message {
                ServerMessage::RoundEnded(
                    end @ (RoundTerminationType::ErrorReported { .. }
                    | RoundTerminationType::FaultyErrorReport(_)
                    | RoundTerminationType::FaultyWinDeclaration(_)
                    | RoundTerminationType::Timeout { .. }),
                ) => panic!("seed {seed}: level ∞ slipped: {end:?}"),
                ServerMessage::Error(error) => panic!("seed {seed}: refused: {error:?}"),
                _ => {}
            }
        }
    }
}

#[test]
fn the_host_can_choose_the_cards_of_a_new_rule() {
    let mut sim = three_players();
    let choose = |criteria: &str| HostMessage::AddChosenRule {
        criteria: criteria.into(),
        rule: "next player is skipped in turn".into(),
    };
    let rules = |sim: &Sim| {
        serde_json::to_value(sim.lobby.game().rule_manager.active_rules_info()).unwrap()
    };
    let refused = |sim: &Sim| {
        sim.log("host")
            .iter()
            .filter(|m| matches!(m, ServerMessage::Error(ErrorMessage::RuleCardUnavailable)))
            .count()
    };
    let sun = "When the revealed card is of type Sun";
    sim.host(choose(sun));
    assert_eq!(rules(&sim)[2]["criteria"]["english"], sun);
    assert_eq!(
        rules(&sim)[2]["rule"]["english"],
        "next player is skipped in turn"
    );

    // a card in play, a default rule's card and one that does not exist: refused, nothing used up
    sim.host(choose("When the revealed card is of type Watch"));
    sim.host(HostMessage::AddChosenRule {
        criteria: sun.into(),
        rule: "next player should count 01:00".into(),
    });
    sim.host(choose("When the revealed card is of type TimeMachine"));
    sim.host(choose("When it rains"));
    assert_eq!(refused(&sim), 4);
    assert_eq!(rules(&sim).as_array().unwrap().len(), 3);

    // removed, both cards are free again (and nobody but the host can choose)
    sim.host(HostMessage::RemoveRule(2));
    sim.host(choose("When the revealed card is of type Watch"));
    assert_eq!(rules(&sim).as_array().unwrap().len(), 3);
    assert_eq!(refused(&sim), 4);
}

#[test]
fn the_host_can_bring_in_a_whole_set_of_rules() {
    let mut sim = three_players();
    let set = |rules: &[(&str, &str)]| {
        HostMessage::SetRules(
            rules
                .iter()
                .map(|(criteria, rule)| ChosenRule {
                    criteria: (*criteria).into(),
                    rule: (*rule).into(),
                })
                .collect(),
        )
    };
    let rules = |sim: &Sim| -> Vec<(String, String)> {
        let info = serde_json::to_value(sim.lobby.game().rule_manager.active_rules_info()).unwrap();
        let text = |v: &serde_json::Value| v["english"].as_str().unwrap().to_owned();
        info.as_array()
            .unwrap()
            .iter()
            .map(|r| (text(&r["criteria"]), text(&r["rule"])))
            .collect()
    };
    let refused = |sim: &Sim| {
        sim.log("host")
            .iter()
            .filter(|m| matches!(m, ServerMessage::Error(ErrorMessage::RuleCardUnavailable)))
            .count()
    };
    let (sun, watch) = (
        "When the revealed card is of type Sun",
        "When the revealed card is of type Watch",
    );
    let (skip, one) = (
        "next player is skipped in turn",
        "next player should count 01:00",
    );
    let owned = |(a, b): (&str, &str)| (a.to_owned(), b.to_owned());

    sim.host(HostMessage::AddNewRule);
    sim.host(HostMessage::AddNewRule);
    let defaults = rules(&sim)[..2].to_vec();
    let default_rule = (defaults[0].0.clone(), defaults[0].1.clone());
    // the added rules go, these come, in this order; everyone hears all of it at once
    sim.host(set(&[(watch, skip), (sun, one)]));
    let mut expected = defaults.clone();
    expected.extend([owned((watch, skip)), owned((sun, one))]);
    assert_eq!(rules(&sim), expected);
    assert!(has(
        sim.log("bea"),
        |m| matches!(m, ServerMessage::RulesReplaced(all) if all.len() == 4)
    ));

    // the same cards again, paired the other way: they were free, being replaced themselves
    sim.host(set(&[(watch, one), (sun, skip)]));
    assert_eq!(rules(&sim)[2], owned((watch, one)));
    let before = rules(&sim);

    // a card twice, one that does not exist, a default rule's: refused, and nothing changes
    sim.host(set(&[(watch, one), (watch, skip)]));
    sim.host(set(&[(sun, one), ("When it rains", skip)]));
    sim.host(set(&[(&default_rule.0, &default_rule.1)]));
    assert_eq!(refused(&sim), 3);
    assert_eq!(rules(&sim), before);

    // no rules is a set too
    sim.host(set(&[]));
    assert_eq!(rules(&sim), defaults);
}

#[test]
fn a_reconnect_after_the_seat_is_gone_gets_no_new_seat() {
    let mut sim = three_players();
    sim.disconnect("bea");
    let session = sim.clients["bea"].session;
    assert!(sim.fire(TimerKey::Disconnect(session)));
    sim.clear_logs();
    // the new connection was already on its way to the lobby when the seat was given up
    sim.reconnect("bea");
    assert!(has(sim.log("bea"), |m| matches!(
        m,
        ServerMessage::Error(ErrorMessage::NotInLobby)
    )));
    assert!(sim.lobby.player_of(&session).is_none());
    assert!(!has(sim.log("host"), |m| matches!(
        m,
        ServerMessage::PlayerJoined(_)
    )));
}

#[test]
fn a_match_that_cannot_start_by_itself_is_called_off() {
    let mut sim = three_players();
    sim.host(HostMessage::SetSettings(LobbySettings {
        auto_start_match: Some(Duration::from_secs(5)),
        ..LobbySettings::default()
    }));
    // pausing and resuming between matches starts the countdown
    sim.host(HostMessage::SetAutoStartPaused(true));
    sim.host(HostMessage::SetAutoStartPaused(false));
    assert!(has(sim.log("cid"), |m| matches!(
        m,
        ServerMessage::MatchScheduled { .. }
    )));
    sim.send("bea", LobbyMessage::LeaveLobby);
    assert!(sim.fire(TimerKey::AutoStartMatch));
    assert!(has(sim.log("cid"), |m| matches!(
        m,
        ServerMessage::MatchNotStarted
    )));
}

#[test]
fn laying_and_hitting_do_not_wait_for_each_other() {
    use crazytime_server::game::round::{HitType, InputPlayerMove};
    let mut sim = three_players();
    start_round(&mut sim);
    sim.act("bea", InputPlayerAction::Move(InputPlayerMove::LayCard));
    sim.act("bea", InputPlayerAction::Hit(HitType::Single));
    assert_eq!(laid(sim.log("host")), 2, "a hit right after laying is fine");
    assert!(!has(sim.log("bea"), |m| matches!(
        m,
        ServerMessage::Error(_)
    )));
}

#[test]
fn bots_hit_right_after_laying_but_never_twice_at_once() {
    use crazytime_server::game::round::{PlayerActionType, PlayerMove};
    use std::collections::HashMap;
    let mut sim = Sim::new(7);
    for _ in 0..4 {
        sim.host(HostMessage::AddBot(BotSkill::even(BotLevel::Infinite)));
    }
    sim.send("host", LobbyMessage::SetSpectating(true));
    sim.host(HostMessage::SetSettings(LobbySettings {
        auto_start_match: Some(Duration::from_secs(2)),
        ..LobbySettings::default()
    }));
    for _ in 0..10 {
        sim.host(HostMessage::AddNewRule);
    }
    sim.host(HostMessage::StartMatch);
    sim.run_until(4000, |_| false);
    let second = chrono::Duration::seconds(1);
    let (mut lays, mut hits) = (HashMap::new(), HashMap::new());
    // from a move to the first hand on it (bots this quick have all laid a card within the second)
    let mut first_hands = Vec::new();
    let mut last_move = None;
    for message in sim.log("host") {
        let ServerMessage::ActionPerformed(action) = message else {
            continue;
        };
        let (player, at) = (action.player_id, action.time);
        if let PlayerActionType::Move(_) = action.r#type {
            last_move = Some(at);
        }
        match action.r#type {
            PlayerActionType::Move(PlayerMove::CountAndLayCard { .. } | PlayerMove::LayCard(_)) => {
                if let Some(last) = lays.insert(player, at) {
                    assert!(at - last >= second, "two cards within a second");
                }
            }
            PlayerActionType::Hit(_) => {
                if let Some(last) = hits.insert(player, at) {
                    assert!(at - last >= second, "two hits within a second");
                }
                first_hands.extend(last_move.take().map(|moved| at - moved));
            }
            _ => {}
        }
    }
    assert!(first_hands.len() > 10, "only {} hits", first_hands.len());
    let slowest = first_hands.iter().max().unwrap();
    assert!(*slowest < second / 4, "a first hand took {slowest}");
}

/// three players, ten cards each, one card off for a correct report; the round has begun.
/// Whose turn it is comes first.
fn table_with_reward() -> (Sim, [&'static str; 3]) {
    let mut sim = three_players();
    sim.host(HostMessage::SetSettings(LobbySettings {
        n_cards_per_player: Some(10),
        cards_removed_at_correct_error_report: 1,
        ..manual_settings()
    }));
    sim.host(HostMessage::StartMatch);
    sim.host(HostMessage::StartRound);
    let names = ["host", "bea", "cid"];
    let first = names
        .iter()
        .position(|name| sim.id(name) == starter(&sim))
        .unwrap();
    let order = [0, 1, 2].map(|i| names[(first + i) % 3]);
    (sim, order)
}

/// starting the next round makes up for picking up cards: a mistake before anybody has laid one
/// rightly does not take the turn
#[test]
fn a_mistake_before_the_first_card_does_not_steal_the_turn() {
    use crazytime_server::game::round::{Count, HitType, InputPlayerMove};
    let lay = |count| InputPlayerAction::Move(InputPlayerMove::CountAndLayCard(count));
    let next_starter = |right_card: bool, mistake: Option<InputPlayerAction>| {
        let (mut sim, [first, thief, _]) = table_with_reward();
        if right_card {
            sim.act(first, lay(Count::One));
        }
        if let Some(mistake) = mistake {
            sim.act(thief, mistake);
        }
        sim.act(thief, InputPlayerAction::ReportError);
        sim.host(HostMessage::StartRound);
        (starter(&sim), sim.id(first), sim.id(thief))
    };
    for mistake in [
        None,
        Some(InputPlayerAction::Hit(HitType::Single)),
        Some(lay(Count::One)),
    ] {
        let (starts, first, _) = next_starter(false, mistake.clone());
        assert_eq!(starts, first, "{mistake:?}");
    }
    // with a card to pick up, the turn is theirs as always
    let (starts, _, thief) = next_starter(true, Some(InputPlayerAction::Hit(HitType::Double)));
    assert_eq!(starts, thief);
}

/// a correct report throws cards away, unless the reporter made a mistake as well
#[test]
fn only_a_faultless_reporter_throws_cards_away() {
    use crazytime_server::game::round::HitType;
    let rewarded = |wrong: &[usize], reporter: usize| {
        let (mut sim, order) = table_with_reward();
        for player in wrong {
            sim.act(order[*player], InputPlayerAction::Hit(HitType::Double));
        }
        sim.act(order[reporter], InputPlayerAction::ReportError);
        let id = sim.id(order[reporter]);
        has(sim.log("host"), |m| {
            matches!(m, ServerMessage::PlayerGotRidOfCardsToPool { player_id, n_cards: 1 }
                if *player_id == id)
        })
    };
    assert!(rewarded(&[1], 0));
    assert!(!rewarded(&[1], 1), "their own mistake");
    assert!(!rewarded(&[1, 2], 1), "a mistake before the loser's");
    assert!(rewarded(&[1, 2], 0));
}

/// a bot sees a card when the slowest player at the table does, up to a limit
#[test]
fn bots_react_as_late_as_the_slowest_player() {
    // how long the bot thinks about its hit after a card everybody must hit on: the same seed, so
    // only the ping differs
    let first_bot_act = |level: BotLevel, pings: &[(&'static str, u64)]| {
        let mut sim = three_players();
        sim.join("dan");
        sim.send("dan", LobbyMessage::SetSpectating(true));
        sim.host(HostMessage::AddBot(BotSkill::even(level)));
        for (name, ms) in pings {
            sim.ping(name, Duration::from_millis(*ms));
        }
        start_round(&mut sim);
        let bot = sim.pending_bot();
        for name in ["host", "bea", "cid"] {
            if bot.is_none() && sim.pending_bot().is_none() && starter(&sim) == sim.id(name) {
                sim.act(
                    name,
                    InputPlayerAction::Move(InputPlayerMove::CountAndLayCard(Count::One)),
                );
            }
        }
        sim.pending_bot()
    };
    let level = BotLevel::Tenths(45);
    let near = first_bot_act(level, &[]).expect("a bot is about to act");
    let with = |pings: &[(&'static str, u64)]| first_bot_act(level, pings).unwrap() - near;
    assert_eq!(with(&[("bea", 80), ("cid", 40)]), Duration::from_millis(80));
    assert_eq!(with(&[("bea", 5000)]), Duration::from_millis(300));
    assert_eq!(with(&[("dan", 80)]), Duration::ZERO, "only watching");
    assert_eq!(
        first_bot_act(BotLevel::Infinite, &[("bea", 80)]),
        first_bot_act(BotLevel::Infinite, &[]),
        "not human"
    );
}
