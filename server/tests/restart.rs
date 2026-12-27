//! A server is stopped and another one started: lobbies, seats and matches are still there.

mod sim;

use crazytime_server::{
    ClientMessage, ServerMessage, SessionId,
    bots::{BotLevel, BotSkill},
    game::LobbySettings,
    games::{Entry, MatchEnd},
    lobby::{HostMessage, LobbyMessage, LobbyStatus, PlayerId, RESTART_WAIT},
    rules::ChosenRule,
    session::{CoordinatorConfig, LobbyCoordinatorMessage, lobby_coordinator_task},
    timers::TimerKey,
};
use serde_json::Value;
use sim::Sim;
use std::{fs, path::PathBuf, time::Duration};
use tokio::sync::mpsc::{self, UnboundedReceiver, UnboundedSender};

/// the host, a guest and a bot, with rules, in the middle of a round
fn table() -> Sim {
    let mut sim = Sim::new(7);
    sim.join("guest");
    sim.send("guest", LobbyMessage::SetName("Ada".into()));
    sim.host(HostMessage::AddBot(BotSkill::even(BotLevel::Infinite)));
    sim.host(HostMessage::AddNewRule);
    sim.host(HostMessage::AddNewRule);
    sim.host(HostMessage::SetSettings(LobbySettings {
        cards_removed_at_correct_error_report: 2,
        ..LobbySettings::default()
    }));
    sim.host(HostMessage::StartMatch);
    assert!(sim.fire(TimerKey::AutoStartRound));
    assert!(in_round(&sim));
    sim
}

fn in_round(sim: &Sim) -> bool {
    let current_match = sim.lobby.game().current_match.as_ref();
    current_match.is_some_and(|m| m.current_round.is_some())
}

fn rules(sim: &Sim) -> Vec<ChosenRule> {
    sim.lobby.game().rule_manager.added()
}

/// what a client was told last about the lobby as a whole
fn snapshot(sim: &Sim, name: &str) -> Value {
    let mut log = sim.log(name).iter().rev();
    let info = log.find_map(|message| match message {
        ServerMessage::ConnectedToLobby(info) => Some(serde_json::to_value(info).unwrap()),
        _ => None,
    });
    info.expect("a snapshot")
}

#[test]
fn everyone_comes_back_to_the_same_table() {
    let mut sim = table();
    let (code, ada, before) = (sim.lobby.code().clone(), sim.id("guest"), rules(&sim));
    sim.restart(None);
    assert_eq!(sim.lobby.code(), &code);
    assert_eq!(rules(&sim), before);
    // the round is not played on, and the match waits for its players
    assert!(!in_round(&sim) && sim.lobby.game().current_match.is_some());

    sim.reconnect("guest");
    let info = snapshot(&sim, "guest");
    let player = |i: usize| &info["players"][i];
    assert_eq!(info["you"], serde_json::to_value(ada).unwrap());
    assert_eq!(player(0)["online"], false);
    assert_eq!(player(1)["name"], "Ada");
    assert_eq!(player(1)["online"], true);
    assert_eq!(player(2)["bot"]["speed"], "Infinite");
    assert_eq!(player(2)["online"], true);
    assert_eq!(info["host"], player(0)["id"]);
    assert_eq!(info["settings"]["cards_removed_at_correct_error_report"], 2);

    // with the last one back it goes on as after any round
    sim.reconnect("host");
    let started = sim.now;
    assert!(sim.fire(TimerKey::AutoStartRound));
    assert_eq!((sim.now - started).num_seconds(), 3);
    assert!(in_round(&sim));
}

#[test]
fn a_match_does_not_wait_forever_and_who_stays_away_loses_their_seat() {
    let mut sim = table();
    sim.join("third");
    sim.restart(None);
    let start = sim.now;
    sim.reconnect("guest");
    sim.reconnect("third");
    assert!(sim.fire(TimerKey::AutoStartRound));
    assert_eq!((sim.now - start).to_std().unwrap(), RESTART_WAIT);
    assert!(in_round(&sim));
    let (host, ada) = (sim.clients["host"].session, sim.id("guest"));
    assert!(sim.fire(TimerKey::Disconnect(host)));
    assert_eq!(sim.lobby.player_of(&host), None);
    assert_eq!(sim.lobby.host(), ada);
    // a newcomer is nobody who was there before
    sim.join("late");
    assert_eq!(sim.id("late"), PlayerId::from(4));
}

#[test]
fn a_lobby_nobody_comes_back_to_closes() {
    let mut sim = table();
    sim.restart(None);
    for name in ["host", "guest"] {
        let session = sim.clients[name].session;
        assert!(sim.fire(TimerKey::Disconnect(session)));
    }
    assert_eq!(sim.status, LobbyStatus::Closed);
}

/// stopped at any moment, again and again, no card is lost and matches still come to an end
#[test]
fn restarts_at_any_moment_do_no_harm() {
    for seed in 0..20 {
        let mut sim = Sim::new(seed);
        for _ in 0..3 {
            sim.host(HostMessage::AddBot(BotSkill::even(BotLevel::Infinite)));
        }
        sim.host(HostMessage::SetSettings(LobbySettings {
            n_cards_per_player: Some(4),
            ..LobbySettings::default()
        }));
        sim.send("host", LobbyMessage::SetSpectating(true));
        sim.host(HostMessage::StartMatch);
        for _ in 0..5 {
            for _ in 0..seed * 3 + 1 {
                sim.step();
            }
            sim.restart(None);
            sim.reconnect("host");
        }
        let over = |sim: &Sim| sim.lobby.game().current_match.is_none();
        assert!(sim.run_until(20_000, over), "seed {seed}");
    }
}

#[test]
fn the_log_tells_that_the_match_was_cut_off() {
    let (tx, mut written) = mpsc::unbounded_channel();
    let mut sim = Sim::writing_games(3, Some(tx.clone()));
    sim.join("guest");
    sim.join("third");
    sim.host(HostMessage::StartMatch);
    assert!(sim.fire(TimerKey::AutoStartRound));
    sim.restart(Some(tx));
    let mut entries = Vec::new();
    while let Ok(entry) = written.try_recv() {
        entries.push(entry);
    }
    assert!(matches!(
        &entries[..],
        [
            Entry::Lobby(_),
            Entry::Match(_),
            Entry::Round(_),
            Entry::MatchEnd(ended),
            Entry::Lobby(_),
            Entry::Match(again),
        ] if ended.how == MatchEnd::ServerStopped && again.seats.len() == 3
    ));
}

// ---- the whole server

struct Server(UnboundedSender<LobbyCoordinatorMessage>);

impl Server {
    fn start(kept: Option<PathBuf>) -> Self {
        let (tx, rx) = mpsc::unbounded_channel();
        let config = CoordinatorConfig {
            kept,
            ..CoordinatorConfig::default()
        };
        tokio::spawn(lobby_coordinator_task(rx, config));
        Self(tx)
    }

    fn connect(&self, session_id: SessionId) -> UnboundedReceiver<ServerMessage> {
        let (connection_tx, rx) = mpsc::unbounded_channel();
        let connected = LobbyCoordinatorMessage::SessionConnected {
            session_id,
            connection_id: 1,
            connection_tx,
        };
        self.0.send(connected).unwrap();
        rx
    }

    fn host(&self, session_id: SessionId) {
        let message = LobbyCoordinatorMessage::ClientMessage {
            session_id,
            connection_id: 1,
            message: ClientMessage::HostLobby,
        };
        self.0.send(message).unwrap();
    }

    fn stop(&self) {
        self.0
            .send(LobbyCoordinatorMessage::ServerShutdown)
            .unwrap();
    }
}

async fn next(rx: &mut UnboundedReceiver<ServerMessage>) -> ServerMessage {
    let message = tokio::time::timeout(Duration::from_secs(5), rx.recv());
    message.await.expect("silence").expect("hung up")
}

async fn lobby(rx: &mut UnboundedReceiver<ServerMessage>) -> String {
    loop {
        if let ServerMessage::ConnectedToLobby(info) = next(rx).await {
            let info = serde_json::to_value(info).unwrap();
            return info["lobby_code"].as_str().unwrap().to_string();
        }
    }
}

fn file(name: &str) -> PathBuf {
    let folder = std::env::temp_dir().join(format!("chaoz-kept-{name}-{}", std::process::id()));
    fs::create_dir_all(&folder).unwrap();
    folder.join("lobbies.json")
}

#[tokio::test]
async fn a_lobby_is_there_again_on_the_next_server() {
    let file = file("next");
    let me = SessionId::new();
    let server = Server::start(Some(file.clone()));
    let mut connection = server.connect(me);
    server.host(me);
    let code = lobby(&mut connection).await;
    server.stop();
    let goodbye = next(&mut connection).await;
    assert!(matches!(goodbye, ServerMessage::ServerRestarting));
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = fs::metadata(&file).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600, "others can read the sessions");
    }

    let server = Server::start(Some(file.clone()));
    let mut connection = server.connect(me);
    assert_eq!(lobby(&mut connection).await, code);
    // it is opened once only
    assert!(!file.exists());
    fs::remove_dir_all(file.parent().unwrap()).unwrap();
}

#[tokio::test]
async fn without_a_place_to_keep_them_the_lobbies_are_gone() {
    let me = SessionId::new();
    let server = Server::start(None);
    let mut connection = server.connect(me);
    server.host(me);
    lobby(&mut connection).await;
    server.stop();
    let goodbye = next(&mut connection).await;
    assert!(matches!(goodbye, ServerMessage::ServerClosed));
}

#[test]
fn a_lobby_that_cannot_be_read_does_not_cost_the_others() {
    use crazytime_server::keep;
    let file = file("damaged");
    let mut sim = table();
    let (tx, mut rx) = tokio::sync::oneshot::channel();
    let stops = crazytime_server::lobby::LobbyEvent::ServerStops(tx);
    sim.lobby.handle(sim.now, stops);
    let kept = rx.try_recv().unwrap();
    let twice = [kept.clone(), kept];
    let write = || keep::write(&file, &twice, sim.now).unwrap();

    write();
    let mut json: Value = serde_json::from_slice(&fs::read(&file).unwrap()).unwrap();
    json["lobbies"][0]["players"] = "?".into();
    fs::write(&file, json.to_string()).unwrap();
    assert_eq!(keep::take(&file, sim.now).len(), 1);
    assert!(!file.exists());

    fs::write(&file, "half a fi").unwrap();
    assert!(keep::take(&file, sim.now).is_empty() && !file.exists());
    // from last week
    write();
    let later = sim.now + chrono::Duration::days(7);
    assert!(keep::take(&file, later).is_empty() && !file.exists());
    assert!(keep::take(&file, sim.now).is_empty());
    fs::remove_dir_all(file.parent().unwrap()).unwrap();
}
