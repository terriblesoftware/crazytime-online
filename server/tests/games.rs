//! Rounds written down and judged again (`games`).

mod sim;

use crazytime_server::{
    bots::{BotLevel, BotPolicy, BotSkill},
    game::{LobbySettings, round::InputPlayerAction},
    games::{
        Entry, Round, What,
        compare::{self, difference},
        files, replay,
    },
    lobby::{HostMessage, LobbyMessage},
};
use sim::Sim;
use std::{
    path::{Path, PathBuf},
    time::Duration,
};
use tokio::sync::mpsc;

/// a table of bots that make mistakes plays on, with `rules` more rules, while the host keeps
/// changing things
fn played(seed: u64, players: usize, rules: usize, rounds: usize) -> Vec<Round> {
    let (tx, mut rx) = mpsc::unbounded_channel();
    let mut sim = Sim::writing_games(seed, Some(tx));
    for _ in 1..players {
        sim.host(HostMessage::AddBot(BotSkill::even(BotLevel::Level1)));
    }
    let host = sim.id("host");
    sim.lobby
        .set_autopilot(host, Some(BotPolicy::even(BotLevel::Level1)));
    let settings = |reward| LobbySettings {
        auto_start_round: Some(Duration::from_secs(1)),
        auto_start_match: Some(Duration::from_secs(2)),
        cards_removed_at_correct_error_report: reward,
        ..LobbySettings::default()
    };
    sim.host(HostMessage::SetSettings(settings(1)));
    for _ in 0..rules {
        sim.host(HostMessage::AddNewRule);
    }
    sim.host(HostMessage::StartMatch);
    let mut written: Vec<Round> = Vec::new();
    for turn in 0.. {
        let until = sim.events + 37;
        sim.run_until(1000, |sim| sim.events >= until);
        match turn % 5 {
            0 => sim.host(HostMessage::AddNewRule),
            1 => sim.host(HostMessage::SetSettings(settings(turn % 3))),
            2 => {
                let last = sim.lobby.game().rule_manager.active_rules_info();
                sim.host(HostMessage::RemoveRule(last.last().unwrap().id));
            }
            _ => {}
        }
        while let Ok(entry) = rx.try_recv() {
            if let Entry::Round(round) = entry {
                written.push(*round);
            }
        }
        if written.len() >= rounds {
            break;
        }
    }
    written
}

#[test]
fn every_round_is_judged_the_same_again() {
    let mut mistakes = 0;
    let mut changed = 0;
    for (seed, players, rules) in [(1, 3, 0), (2, 5, 4), (3, 8, 12), (4, 4, 30)] {
        for round in played(seed, players, rules, 150) {
            // as it is read from a file
            let line = serde_json::to_string(&round).unwrap();
            let round: Round = serde_json::from_str(&line).unwrap();
            let again = replay(&round).unwrap();
            assert_eq!(again, round, "seed {seed}, {}", round.started_at);
            assert_eq!(difference(&round, &round.verdict, &again.verdict), None);
            mistakes += round
                .verdict
                .judged
                .iter()
                .filter(|judged| judged.mistake.is_some())
                .count();
            changed += round
                .events
                .iter()
                .filter(|event| matches!(event.what, What::Settings(_) | What::Rules(_)))
                .count();
        }
    }
    assert!(mistakes > 100, "only {mistakes} mistakes to compare");
    assert!(changed > 20, "changed only {changed} times during a round");
}

#[test]
fn leaving_and_closing_leave_a_round_behind_too() {
    let (tx, mut rx) = mpsc::unbounded_channel();
    let mut sim = Sim::writing_games(1, Some(tx));
    for name in ["bea", "cid", "dan"] {
        sim.join(name);
    }
    sim.host(HostMessage::StartMatch);
    sim.host(HostMessage::StartRound);
    sim.send("dan", LobbyMessage::LeaveLobby);
    sim.host(HostMessage::StartRound);
    sim.act("bea", InputPlayerAction::ReportError);
    sim.host(HostMessage::StartRound);
    drop(sim);
    let mut ends = Vec::new();
    while let Ok(Entry::Round(round)) = rx.try_recv() {
        assert_eq!(replay(&round).unwrap(), *round);
        ends.push(round.verdict.end.map(|end| format!("{:?}", end.how)));
    }
    let ends: Vec<Option<&str>> = ends.iter().map(Option::as_deref).collect();
    assert_eq!(ends, [Some("PlayerLeft"), Some("FaultyErrorReport"), None]);
}

struct Folder(PathBuf);
impl Folder {
    fn new(name: &str) -> Self {
        let path = std::env::temp_dir().join(format!("chaoz-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&path).unwrap();
        Self(path)
    }
    fn write(&self, entries: &[Entry]) {
        let lines: Vec<String> = entries
            .iter()
            .map(|entry| serde_json::to_string(entry).unwrap() + "\n")
            .collect();
        std::fs::write(self.0.join("2026-01-01.jsonl"), lines.concat()).unwrap();
    }
    fn run(&self, args: &[&str]) -> String {
        let args: Vec<String> = args.iter().map(ToString::to_string).collect();
        compare::run(&self.0, &args).unwrap()
    }
}
impl Drop for Folder {
    fn drop(&mut self) {
        std::fs::remove_dir_all(&self.0).ok();
    }
}

#[test]
fn a_changed_judgement_is_shown_until_it_is_accepted() {
    let folder = Folder::new("changed");
    let mut rounds = played(5, 4, 3, 40);
    // an older version forgave every wrong card
    let mut forgiven = 0;
    for round in &mut rounds {
        for judged in &mut round.verdict.judged {
            if format!("{:?}", judged.mistake) == "Some(InvalidMove)" {
                judged.mistake = None;
                forgiven += 1;
            }
        }
    }
    assert!(forgiven > 0);
    let entries: Vec<Entry> = rounds
        .into_iter()
        .map(|round| Entry::Round(Box::new(round)))
        .collect();
    folder.write(&entries);
    let shown = folder.run(&[]);
    let kind = "a player lays a card: was right, now a mistake (InvalidMove)";
    assert!(shown.contains(kind), "{shown}");
    // (a call without a card may be among them: a kind of its own)
    for id in shown.lines().filter_map(|line| line.strip_prefix('[')) {
        folder.run(&["accept", &id[..5]]);
    }
    assert!(folder.run(&[]).contains(" 0 different"));
}

#[test]
fn a_player_can_report_a_round_of_their_table_once() {
    let folder = Folder::new("anomaly");
    let (tx, mut rx) = mpsc::unbounded_channel();
    let mut sim = Sim::writing_games(1, Some(tx));
    sim.join("bea");
    sim.join("cid");
    sim.host(HostMessage::StartMatch);
    sim.host(HostMessage::StartRound);
    sim.act("bea", InputPlayerAction::ReportError);
    let started_at = sim.now;
    let report = |started_at, note: &str| LobbyMessage::ReportAnomaly {
        started_at,
        note: note.into(),
    };
    sim.send("cid", report(started_at, " that was\x1b[2J right "));
    sim.send("cid", report(started_at, "again"));
    sim.send("bea", report(started_at + chrono::Duration::hours(1), "?"));
    let mut entries = Vec::new();
    while let Ok(entry) = rx.try_recv() {
        entries.push(entry);
    }
    assert_eq!(entries.len(), 2);
    folder.write(&entries);
    let shown = folder.run(&["anomalies"]);
    assert!(shown.contains(": that was [2J right\n"), "{shown}");
    assert!(shown.contains("it ends with a false report"), "{shown}");
}

/// Rounds kept with the code (`tests/games`). If one is judged differently, a change did that:
/// see README, "Written games". It also shows that rounds written by older versions still read.
#[test]
fn the_kept_rounds_are_judged_as_before() {
    let folder = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/games");
    let games = files::read(&folder).unwrap();
    assert!(!games.entries.is_empty());
    assert_eq!(games.unreadable, Vec::<String>::new());
    let shown = compare::run(&folder, &[]).unwrap();
    assert!(
        shown.contains(" 0 different"),
        "meant to be? Then raise RULES_VERSION (README, \"Versions\")\n{shown}"
    );
    assert!(!shown.contains("does not exist anymore"), "{shown}");
}

/// writes some rounds of bots into `KEEP_GAMES` (run by hand)
#[test]
#[ignore]
fn write_rounds_of_bots() {
    let file = std::env::var("KEEP_GAMES").expect("a file to write");
    let lines: Vec<String> = [(1, 3, 2), (2, 5, 8)]
        .into_iter()
        .flat_map(|(seed, players, rules)| played(seed, players, rules, 12))
        .map(|round| serde_json::to_string(&Entry::Round(Box::new(round))).unwrap() + "\n")
        .collect();
    std::fs::write(file, lines.concat()).unwrap();
}
