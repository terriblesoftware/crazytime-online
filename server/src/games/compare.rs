//! `crazytime-server replay`: which of the written rounds would be judged differently now.

use super::{
    End, Entry, How, Judged, Report, Round, Verdict, What,
    files::{self, Games},
    replay,
};
use crate::{
    card::{Card, Time},
    game::round::{Count, ExpectedAction, HitType, InputPlayerAction, InputPlayerMove},
    lobby::PlayerId,
};
use chrono::{DateTime, Utc};
use color_eyre::eyre::{bail, eyre};
use std::{
    collections::{BTreeMap, HashMap},
    fmt::{Debug, Write},
    path::Path,
};

/// The first point where two verdicts on the same round part. (What comes after says nothing: the
/// players went on from what they were told then.)
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Difference {
    /// the action it is about; `None`: the end of the round
    pub action: Option<usize>,
    /// the same for every round where the same thing changed
    pub kind: String,
    pub was: String,
    pub now: String,
}

/// `old` and `new` are verdicts on `round`
pub fn difference(round: &Round, old: &Verdict, new: &Verdict) -> Option<Difference> {
    let actions: Vec<&InputPlayerAction> = actions(round).map(|(_, action, _)| action).collect();
    for (i, was) in old.judged.iter().enumerate() {
        let doing = actions.get(i).map_or("does something", |a| in_general(a));
        let Some(now) = new.judged.get(i) else {
            let now = new.end.as_ref().map_or("refused", |end| ending(end.how));
            return Some(Difference {
                action: Some(i),
                kind: format!("before a player {doing}: the round went on, now {now}"),
                was: "the round went on".into(),
                now: now.into(),
            });
        };
        if was != now {
            let short = if was.mistake != now.mistake {
                let of = |judged: &Judged| match &judged.mistake {
                    None => "right".to_owned(),
                    Some(reason) => format!("a mistake ({reason:?})"),
                };
                format!("was {}, now {}", of(was), of(now))
            } else {
                let of = |judged: &Judged| match judged.expected {
                    ExpectedAction::Move { .. } => "a move",
                    ExpectedAction::Hit { .. } => "a hit",
                    ExpectedAction::ReportError => "a report",
                };
                format!("expected {}, now {} (not the same)", of(was), of(now))
            };
            return Some(Difference {
                action: Some(i),
                kind: format!("a player {doing}: {short}"),
                was: judgement(was),
                now: judgement(now),
            });
        }
    }
    let how = |end: &Option<End>| {
        end.as_ref()
            .map_or("the round goes on", |end| ending(end.how))
    };
    let (was, now) = (how(&old.end), how(&new.end));
    let at_the_end = |kind: String, was: String, now: String| {
        Some(Difference {
            action: None,
            kind,
            was,
            now,
        })
    };
    let (Some(a), Some(b)) = (&old.end, &new.end) else {
        // (a round that was broken off has no end to compare)
        return if old.end.is_none() || was == now {
            None
        } else {
            at_the_end(format!("the end: {was}, now {now}"), was.into(), now.into())
        };
    };
    if a.how != b.how {
        return at_the_end(format!("the end: {was}, now {now}"), was.into(), now.into());
    }
    if a.losers != b.losers {
        let kind = format!("{was}: somebody else loses");
        return at_the_end(kind, players(&a.losers), players(&b.losers));
    }
    if a.cards != b.cards {
        let kind = format!("{was}: other numbers of cards afterwards");
        return at_the_end(kind, cards(&a.cards), cards(&b.cards));
    }
    if a.starts_next != b.starts_next {
        let kind = format!("{was}: somebody else starts the next round");
        return at_the_end(kind, players(&a.starts_next), players(&b.starts_next));
    }
    None
}

/// what each player did, and the card they laid
fn actions(round: &Round) -> impl Iterator<Item = (PlayerId, &InputPlayerAction, Option<Card>)> {
    let mut hands: HashMap<PlayerId, Vec<Card>> = round.hands.iter().cloned().collect();
    round
        .events
        .iter()
        .filter_map(move |event| match &event.what {
            What::Action { player, action } => {
                let card = action
                    .lays_card()
                    .then(|| hands.get_mut(player)?.pop())
                    .flatten();
                Some((*player, action, card))
            }
            What::TimeUp | What::Left(_) | What::Settings(_) | What::Rules(_) => None,
        })
}

fn in_general(action: &InputPlayerAction) -> &'static str {
    match action {
        InputPlayerAction::Move(InputPlayerMove::Count(_)) => "says a time",
        InputPlayerAction::Move(InputPlayerMove::CountAndLayCard(_) | InputPlayerMove::LayCard) => {
            "lays a card"
        }
        InputPlayerAction::Hit(_) => "hits",
        InputPlayerAction::ReportError => "reports a mistake",
        InputPlayerAction::DeclareWin => "declares a win",
    }
}

fn ending(how: How) -> &'static str {
    match how {
        How::ErrorReported => "it ends with a reported mistake",
        How::FaultyErrorReport => "it ends with a false report",
        How::HitPileLast => "it ends with the last to hit",
        How::FaultyWinDeclaration => "it ends with a false win",
        How::Timeout => "the time runs out",
        How::Won => "the match is won",
        How::PlayerLeft => "a player left",
    }
}

fn clock(half_hours: usize) -> String {
    let minutes = if half_hours % 2 == 1 { "30" } else { "00" };
    format!("{}:{minutes}", half_hours / 2)
}

fn said(count: Count) -> String {
    match count {
        Count::NameOfThisRule => "\"the name of this rule\"".into(),
        time => clock(time as usize),
    }
}

fn card_name(card: Card) -> String {
    // (Time::One is 2 half hours after 00:00)
    let time: Time = card.time;
    format!("{:?} {}", card.clock, clock(time.get_index() + 2))
}

fn hand(hit: HitType) -> &'static str {
    match hit {
        HitType::Single => "one hand",
        HitType::Double => "both hands",
        HitType::UpsideDown => "one hand upside down",
    }
}

fn in_words(action: &InputPlayerAction, card: Option<Card>) -> String {
    let card = card.map_or("a card".into(), card_name);
    match action {
        InputPlayerAction::Move(InputPlayerMove::Count(count)) => format!("says {}", said(*count)),
        InputPlayerAction::Move(InputPlayerMove::CountAndLayCard(count)) => {
            format!("says {} and lays {card}", said(*count))
        }
        InputPlayerAction::Move(InputPlayerMove::LayCard) => format!("lays {card}, saying nothing"),
        InputPlayerAction::Hit(hit) => format!("hits with {}", hand(*hit)),
        InputPlayerAction::ReportError => "reports a mistake".into(),
        InputPlayerAction::DeclareWin => "declares a win".into(),
    }
}

fn expected(expected: &ExpectedAction) -> String {
    match expected {
        ExpectedAction::Move {
            players: who,
            moves,
        } => {
            let moves: Vec<String> = moves
                .iter()
                .map(|m| match m {
                    InputPlayerMove::CountAndLayCard(count) => said(*count),
                    InputPlayerMove::Count(count) => format!("{} without a card", said(*count)),
                    InputPlayerMove::LayCard => "a card without a word".into(),
                })
                .collect();
            // (a rule can allow every time but one)
            let more = moves.len().saturating_sub(4);
            let mut listed = moves[..moves.len() - more].join(" or ");
            if more > 0 {
                write!(listed, " or {more} more").ok();
            }
            format!("{} to play {listed}", players(who))
        }
        ExpectedAction::Hit {
            players: who,
            hit_type,
        } => {
            format!("{} to hit with {}", players(who), hand(*hit_type))
        }
        ExpectedAction::ReportError => "a report".into(),
    }
}

fn judgement(judged: &Judged) -> String {
    let expected = expected(&judged.expected);
    match &judged.mistake {
        None => format!("right (expected {expected})"),
        Some(reason) => format!("a mistake, {reason:?} (expected {expected})"),
    }
}

fn players(ids: &[PlayerId]) -> String {
    if ids.is_empty() {
        return "nobody".into();
    }
    let names: Vec<String> = ids.iter().map(PlayerId::to_string).collect();
    names.join(", ")
}

fn cards(hands: &[(PlayerId, usize)]) -> String {
    let hands: Vec<String> = hands.iter().map(|(p, n)| format!("{p} {n}")).collect();
    hands.join(", ")
}

/// a round for a person to read, up to the action it is about
fn story(place: &str, round: &Round, verdict: &Verdict, until: Option<usize>) -> String {
    let mut text = format!(
        "  {place}, {}, rules {}\n",
        round
            .started_at
            .with_timezone(&chrono::Local)
            .format("%Y-%m-%d %H:%M"),
        round.rules_version
    );
    for rule in &round.rules {
        writeln!(text, "    rule: {} -> {}", rule.criteria, rule.rule).ok();
    }
    writeln!(
        text,
        "    {} play, {} starts",
        players(&round.hands.iter().map(|(p, _)| *p).collect::<Vec<_>>()),
        round.starter
    )
    .ok();
    let times = round
        .events
        .iter()
        .filter(|event| matches!(event.what, What::Action { .. }))
        .map(|event| (event.at - round.started_at).as_seconds_f64());
    for (i, ((player, action, card), at)) in actions(round).zip(times).enumerate() {
        if until.is_some_and(|until| i > until) {
            break;
        }
        let mistake = verdict.judged.get(i).and_then(|j| j.mistake.as_ref());
        let mark = mistake.map_or(String::new(), |reason| format!("  (mistake: {reason:?})"));
        writeln!(
            text,
            "    {at:7.2} s  {player} {}{mark}",
            in_words(action, card)
        )
        .ok();
    }
    if until.is_none()
        && let Some(end) = &verdict.end
    {
        let losers = players(&end.losers);
        writeln!(text, "    then {}; loses: {losers}", ending(end.how)).ok();
    }
    text
}

/// a short name for a kind of difference, the same every time (FNV-1a)
fn short(kind: &str) -> String {
    let hash = kind.bytes().fold(0xcbf2_9ce4_8422_2325_u64, |hash, byte| {
        (hash ^ u64::from(byte)).wrapping_mul(0x0100_0000_01b3)
    });
    format!("{:05x}", hash & 0xf_ffff)
}

/// a round with the verdict that counts for it (the latest accepted one, or as it was played), and
/// how it is judged now
struct Again<'a> {
    place: &'a str,
    round: &'a Round,
    verdict: &'a Verdict,
    now: Verdict,
    difference: Option<Difference>,
}

struct Replayed<'a> {
    rounds: Vec<Again<'a>>,
    /// rounds with a rule that is no more
    impossible: Vec<&'a str>,
}

fn replay_all(games: &Games) -> Replayed<'_> {
    let accepted: HashMap<DateTime<Utc>, &Verdict> = games
        .entries
        .iter()
        .filter_map(|(_, entry)| match entry {
            Entry::Accepted { round, verdict } => Some((*round, verdict)),
            Entry::Round(_) | Entry::Report(_) => None,
        })
        .collect();
    let mut replayed = Replayed {
        rounds: Vec::new(),
        impossible: Vec::new(),
    };
    for (place, entry) in &games.entries {
        let Entry::Round(round) = entry else { continue };
        let verdict = accepted
            .get(&round.started_at)
            .copied()
            .unwrap_or(&round.verdict);
        match replay(round) {
            Ok(again) => replayed.rounds.push(Again {
                place,
                round,
                verdict,
                difference: difference(round, verdict, &again.verdict),
                now: again.verdict,
            }),
            Err(_) => replayed.impossible.push(place),
        }
    }
    replayed
}

/// Runs `replay [accept <kind> | anomalies]` on a folder. Returns what to tell.
pub fn run(folder: &Path, args: &[String]) -> color_eyre::Result<String> {
    let games = files::read(folder)
        .map_err(|error| eyre!("no games to read in {}: {error}", folder.display()))?;
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    match args.as_slice() {
        [] => Ok(overview(&games)),
        ["anomalies"] => Ok(anomalies(&games)),
        ["accept", kind] => accept(folder, &games, kind),
        _ => Err(eyre!("usage: replay [accept <kind> | anomalies]")),
    }
}

fn overview(games: &Games) -> String {
    let replayed = replay_all(games);
    let mut kinds: BTreeMap<&str, Vec<&Again>> = BTreeMap::new();
    for again in &replayed.rounds {
        if let Some(difference) = &again.difference {
            kinds.entry(&difference.kind).or_default().push(again);
        }
    }
    let different: usize = kinds.values().map(Vec::len).sum();
    let mut text = format!(
        "{} rounds judged again: {} the same, {different} different\n",
        replayed.rounds.len(),
        replayed.rounds.len() - different
    );
    let listed = |text: &mut String, what: &str, places: Vec<&str>| {
        if let Some(first) = places.first() {
            writeln!(text, "{} {what}, e.g. {first}", places.len()).ok();
        }
    };
    listed(
        &mut text,
        "rounds have a rule that does not exist anymore",
        replayed.impossible.clone(),
    );
    listed(
        &mut text,
        "lines cannot be read by this version",
        games.unreadable.iter().map(String::as_str).collect(),
    );
    let mut kinds: Vec<_> = kinds.into_iter().collect();
    kinds.sort_by_key(|(_, rounds)| std::cmp::Reverse(rounds.len()));
    for (kind, rounds) in &kinds {
        let id = short(kind);
        writeln!(text, "\n[{id}] {} x {kind}", rounds.len()).ok();
        // the shortest one is the easiest to judge
        let example = rounds.iter().min_by_key(|again| {
            let difference = again.difference.as_ref();
            difference
                .and_then(|d| d.action)
                .unwrap_or(again.verdict.judged.len())
        });
        if let Some(again) = example
            && let Some(difference) = &again.difference
        {
            text += &story(again.place, again.round, again.verdict, difference.action);
            writeln!(
                text,
                "    was: {}\n    now: {}",
                difference.was, difference.now
            )
            .ok();
        }
        writeln!(text, "  As it should be? replay accept {id}").ok();
    }
    let anomalies = reports(games).count();
    if anomalies > 0 {
        writeln!(
            text,
            "\n{anomalies} anomalies reported by players: replay anomalies"
        )
        .ok();
    }
    text
}

fn reports(games: &Games) -> impl Iterator<Item = &Report> {
    games.entries.iter().filter_map(|(_, entry)| match entry {
        Entry::Report(report) => Some(report),
        Entry::Round(_) | Entry::Accepted { .. } => None,
    })
}

fn anomalies(games: &Games) -> String {
    let mut text = String::new();
    for report in reports(games) {
        let note = if report.note.is_empty() {
            "(no note)"
        } else {
            &report.note
        };
        writeln!(text, "{}: {note}", report.player).ok();
        match games.round(report.round) {
            Some((place, round)) => text += &story(place, round, &round.verdict, None),
            None => text += "  (that round is not in this folder)\n",
        }
        text.push('\n');
    }
    if text.is_empty() {
        text += "No anomalies have been reported.\n";
    }
    text
}

fn accept(folder: &Path, games: &Games, id: &str) -> color_eyre::Result<String> {
    let mut n = 0;
    for again in replay_all(games).rounds {
        if again.difference.is_some_and(|d| short(&d.kind) == id) {
            let (round, verdict) = (again.round.started_at, again.now);
            files::accept(folder, &Entry::Accepted { round, verdict })?;
            n += 1;
        }
    }
    if n == 0 {
        bail!("no difference is called {id}");
    }
    Ok(format!("{n} rounds: judged as they are now from here on\n"))
}
