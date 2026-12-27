//! Rounds written down and judged again (`games`).

mod sim;

use crazytime_server::{
    bots::{BotLevel, BotPolicy, BotSkill},
    game::{LobbySettings, round::InputPlayerAction},
    games::{
        Entry, Judged, Round, What,
        compare::{self, difference},
        files::{self, Games},
        fingerprint,
        judge::{Bench, JudgeChoice, JudgeList, JudgeRequest, JudgeStatus},
        replay,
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
    while let Ok(entry) = rx.try_recv() {
        let Entry::Round(round) = entry else { continue };
        assert_eq!(replay(&round).unwrap(), *round);
        ends.push(round.verdict.end.map(|end| format!("{:?}", end.how)));
    }
    let ends: Vec<Option<&str>> = ends.iter().map(Option::as_deref).collect();
    assert_eq!(ends, [Some("PlayerLeft"), Some("FaultyErrorReport"), None]);
}

#[test]
fn the_log_knows_which_rounds_make_a_match_and_who_played_it() {
    let (tx, mut rx) = mpsc::unbounded_channel();
    let mut written = |sim: Sim| -> Vec<Entry> {
        drop(sim);
        std::iter::from_fn(|| rx.try_recv().ok()).collect()
    };
    // a lobby nobody plays in
    let quiet = Sim::writing_games(1, Some(tx.clone()));
    assert!(written(quiet).is_empty());

    let mut sim = Sim::writing_games(1, Some(tx.clone()));
    sim.join("bea");
    sim.join("cid");
    sim.host(HostMessage::AddBot(BotSkill::even(BotLevel::Level3)));
    sim.send("bea", LobbyMessage::SetName("Bea".into()));
    sim.host(HostMessage::StartMatch);
    for _ in 0..2 {
        sim.host(HostMessage::StartRound);
        sim.act("cid", InputPlayerAction::ReportError);
    }
    sim.host(HostMessage::CancelMatch);
    // bea leaves and comes back: another player for the game
    let before = sim.id("bea");
    sim.send("bea", LobbyMessage::LeaveLobby);
    sim.join("bea");
    let after = sim.id("bea");
    assert_ne!(before, after);
    let session = sim.clients["bea"].session;
    sim.host(HostMessage::StartMatch);
    // (a match that is on is not written twice)
    sim.host(HostMessage::StartMatch);
    sim.host(HostMessage::StartRound);
    sim.act("cid", InputPlayerAction::ReportError);
    sim.send("cid", LobbyMessage::LeaveLobby);
    sim.send("bea", LobbyMessage::LeaveLobby);
    let entries = written(sim);

    // as it is read from a file
    let lines = entries.iter().map(|e| serde_json::to_string(e).unwrap());
    let entries: Vec<Entry> = lines.map(|l| serde_json::from_str(&l).unwrap()).collect();
    let short = entries.iter().map(|entry| match entry {
        Entry::Lobby(_) => "lobby".to_owned(),
        Entry::Match(m) => format!("match {} of {}", m.id.number, m.seats.len()),
        Entry::Round(r) => {
            let of = r.part_of.unwrap();
            format!("round {}.{}", of.r#match.number, of.number)
        }
        Entry::MatchEnd(m) => format!("end {} {:?}", m.id.number, m.how),
        _ => "?".to_owned(),
    });
    let short: Vec<String> = short.collect();
    assert_eq!(
        short,
        [
            "lobby",
            "match 1 of 4",
            "round 1.1",
            "round 1.2",
            "end 1 Cancelled",
            "match 2 of 4",
            "round 2.1",
            "end 2 TooFewPlayers",
        ]
    );
    let Entry::Lobby(lobby) = &entries[0] else {
        unreachable!()
    };
    let seat = |entry: &Entry, player| {
        let Entry::Match(started) = entry else {
            unreachable!()
        };
        assert_eq!(started.id.lobby, lobby.id);
        let seat = started.seats.iter().find(|seat| seat.player == player);
        seat.unwrap().clone()
    };
    let first = seat(&entries[1], before);
    assert_eq!(first.name, "Bea");
    // the log shows that it is the same browser, and only here
    let known_by = Some(fingerprint(&session, lobby.id));
    assert_eq!(first.fingerprint, known_by);
    assert_eq!(seat(&entries[5], after).fingerprint, known_by);
    assert_ne!(Some(fingerprint(&session, uuid::Uuid::new_v4())), known_by);
    let Entry::Match(started) = &entries[1] else {
        unreachable!()
    };
    let bots = started.seats.iter().filter(|seat| seat.bot.is_some());
    let bots: Vec<_> = bots.map(|seat| &seat.fingerprint).collect();
    assert_eq!(bots, [&None]);
    // nor are names, or the session itself, where they do not belong
    let text = serde_json::to_string(&entries).unwrap();
    assert!(!text.contains(&session.to_string()));
    for entry in &entries {
        if let Entry::Round(_) = entry {
            assert!(!serde_json::to_string(entry).unwrap().contains("Bea"));
        }
    }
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
    let rounds = |entry: &&Entry| matches!(entry, Entry::Round(_) | Entry::Report(_));
    assert_eq!(entries.iter().filter(rounds).count(), 2);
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

/// Rounds a person has judged (`just judge`) stay judged like that.
#[test]
fn judged_rounds_stay_as_they_were_judged() {
    let file = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/games/judged.jsonl");
    let mut wrong = String::new();
    for case in files::cases(&file).unwrap() {
        let id = case.round.started_at;
        if replay(&case.round).is_err() {
            wrong += &format!("{id}: a rule of it is no more (then take its line out)\n");
        } else if let Some(d) = case.difference() {
            let (kind, was, now, note) = (d.kind, d.was, d.now, &case.note);
            wrong += &format!("{id}: {kind}\n  right: {was}\n  now: {now}\n  why: {note}\n");
        }
    }
    assert!(wrong.is_empty(), "look at them with `just judge`:\n{wrong}");
}

#[test]
fn what_a_person_decides_is_kept_and_tested() {
    let folder = Folder::new("judge");
    let mut rounds = played(5, 4, 3, 60);
    // an older version forgave every wrong card
    let mut open = Vec::new();
    for round in &mut rounds {
        let judged = &mut round.verdict.judged;
        let wrong = |j: &Judged| format!("{:?}", j.mistake) == "Some(InvalidMove)";
        if let Some(first) = judged.iter().position(wrong) {
            judged[first].mistake = None;
            open.push((round.started_at, first));
        }
    }
    assert!(open.len() >= 4, "only {}", open.len());
    let file = folder.0.join("judged.jsonl");
    let games = || Games {
        entries: rounds
            .iter()
            .map(|round| (String::new(), Entry::Round(Box::new(round.clone()))))
            .collect(),
        ..Games::default()
    };
    let bench = Bench::new(vec![games(), games()], file.clone()).unwrap();
    let count =
        |list: &JudgeList, status| list.rounds.iter().filter(|r| r.status == status).count();
    assert_eq!(count(&bench.list().unwrap(), JudgeStatus::Open), open.len());

    let decide = |at: usize, choice, alike| {
        let (round, action) = open[at];
        let request = JudgeRequest {
            round,
            action: Some(action),
            choice,
            note: " because\n".into(),
            alike,
        };
        assert!(bench.decide(&request).unwrap());
        let list = bench.list().unwrap();
        list.rounds.iter().find(|r| r.id == round).unwrap().status
    };
    let status = |expected| count(&bench.list().unwrap(), expected);
    assert_eq!(decide(0, JudgeChoice::Now, false), JudgeStatus::Settled);
    assert_eq!(decide(1, JudgeChoice::Then, false), JudgeStatus::Against);
    assert_eq!(decide(2, JudgeChoice::Neither, false), JudgeStatus::Asked);
    // the others like it, but none that is decided already
    decide(3, JudgeChoice::Now, true);
    assert_eq!(status(JudgeStatus::Against), 1);
    assert_eq!(status(JudgeStatus::Asked), 1);
    assert_eq!(
        status(JudgeStatus::Settled) + status(JudgeStatus::Open),
        open.len() - 2
    );
    assert!(status(JudgeStatus::Settled) >= 2);

    // kept: cut after the action it is about, and there without the file it came from
    let cases = files::cases(&file).unwrap();
    let against = cases
        .iter()
        .find(|c| c.round.started_at == open[1].0)
        .unwrap();
    assert_eq!(against.round.verdict.judged.len(), open[1].1 + 1);
    assert_eq!(against.note, "because");
    // (kept with the code: nothing leads back to who played it)
    assert!(rounds.iter().all(|round| round.part_of.is_some()));
    assert!(cases.iter().all(|case| case.round.part_of.is_none()));
    assert_eq!(against.difference().unwrap().action, Some(open[1].1));
    let later = Bench::new(Vec::new(), file.clone()).unwrap();
    let list = later.list().unwrap();
    assert_eq!(list.rounds.len(), cases.len());
    assert_eq!(count(&list, JudgeStatus::Against), 1);

    // step by step: the older version is right where this one is not
    let shown = bench.round(open[1].0).unwrap();
    let step = shown
        .steps
        .iter()
        .filter(|step| step.then.is_some())
        .nth(open[1].1)
        .unwrap();
    assert!(step.then.as_ref().unwrap().mistake.is_none());
    assert!(step.now.as_ref().unwrap().mistake.is_some());

    // taken back
    assert_eq!(decide(1, JudgeChoice::Undo, false), JudgeStatus::Open);
    assert_eq!(files::cases(&file).unwrap().len(), cases.len() - 1);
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
