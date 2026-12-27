//! Rounds for a person to judge (`just judge`): each step of them, how it was judged when it was
//! played and how it is judged now. What the person decides is kept with the code as a `Case`,
//! which the tests judge again from then on.

use super::{
    Case, End, Entry, Judged, Round, Verdict, What, clean_note,
    compare::{Difference, difference},
    files::{self, Games},
    replay, replay_watched,
};
use crate::{
    card::Card,
    game::{
        GameState,
        round::{InputPlayerAction, RuleCause},
    },
    lobby::PlayerId,
    rules::{RULES_VERSION, RuleInfo},
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    io,
    path::PathBuf,
};
use ts_rs::TS;

/// all rounds there are to look at
#[derive(Debug, Serialize, TS)]
#[ts(export, export_to = "judge/")]
pub struct JudgeList {
    pub rules_version: u32,
    pub rounds: Vec<JudgeRow>,
    /// rounds with a rule that is no more, and lines that cannot be read
    pub left_out: Vec<String>,
}

#[derive(Debug, Serialize, TS)]
#[ts(export, export_to = "judge/")]
pub struct JudgeRow {
    pub id: DateTime<Utc>,
    /// it was judged by, when it was played
    pub rules_version: u32,
    pub actions: usize,
    pub status: JudgeStatus,
    /// where the two part, if they do
    pub difference: Option<JudgeDifference>,
    pub decision: Option<JudgeDecision>,
    /// what players wrote who found something odd about it
    pub reports: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "judge/")]
pub enum JudgeStatus {
    /// judged differently now, and nobody has said which is right
    Open,
    /// judged as it was, and nobody has said anything about it
    Same,
    /// judged as a person said it should be
    Settled,
    /// a person said something else: the rules have to change
    Against,
    /// a person found neither right, and wrote down why
    Asked,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "judge/")]
pub struct JudgeDifference {
    /// the action it is about (the first is 0); null: the end of the round
    pub action: Option<usize>,
    /// the same text for all rounds where the same thing changed
    pub kind: String,
}

#[derive(Debug, Serialize, TS)]
#[ts(export, export_to = "judge/")]
pub struct JudgeDecision {
    pub action: Option<usize>,
    /// what is right there (null: neither was, or it is about the end)
    pub right: Option<Judged>,
    pub note: String,
}

/// one round, step by step
#[derive(Debug, Serialize, TS)]
#[ts(export, export_to = "judge/")]
pub struct JudgeRound {
    pub id: DateTime<Utc>,
    pub starter: PlayerId,
    /// the rules it began with
    pub rules: Vec<RuleInfo>,
    /// as the cards were dealt
    pub start: JudgeBoard,
    pub steps: Vec<JudgeStep>,
    pub ended_then: Option<End>,
    pub ends_now: Option<End>,
}

#[derive(Debug, Serialize, TS)]
#[ts(export, export_to = "judge/")]
pub struct JudgeStep {
    /// after the start of the round
    pub ms: i32,
    pub event: JudgeEvent,
    /// for an action: how it was judged when it was played, and how it is now (null: the round was
    /// over by then)
    pub then: Option<Judged>,
    pub now: Option<Judged>,
    /// the table afterwards, by the rules as they are now
    pub board: JudgeBoard,
}

#[derive(Debug, Serialize, TS)]
#[ts(export, export_to = "judge/")]
pub enum JudgeEvent {
    Action {
        /// among the actions (the first is 0)
        index: usize,
        player: PlayerId,
        action: InputPlayerAction,
        /// the card it laid
        card: Option<Card>,
    },
    TimeUp,
    Left(PlayerId),
    /// the host changed settings or rules
    Changed,
}

#[derive(Debug, Clone, Default, Serialize, TS)]
#[ts(export, export_to = "judge/")]
pub struct JudgeBoard {
    pub seats: Vec<JudgeSeat>,
    pub pool: usize,
    /// the rules behind what is expected next (and any that cancelled out), latest first
    pub causes: Vec<RuleCause>,
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "judge/")]
pub struct JudgeSeat {
    pub player: PlayerId,
    pub hidden: usize,
    /// their revealed cards, the latest last
    pub revealed: Vec<Card>,
}

/// what a person says about a round
#[derive(Debug, Clone, Deserialize, TS)]
#[ts(export, export_to = "judge/")]
pub struct JudgeRequest {
    pub round: DateTime<Utc>,
    /// the action it is about (null: the end of the round)
    pub action: Option<usize>,
    pub choice: JudgeChoice,
    pub note: String,
    /// the same for every undecided round of the same kind
    pub alike: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, TS)]
#[ts(export, export_to = "judge/")]
pub enum JudgeChoice {
    /// it should be judged as it is now
    Now,
    /// as it was when it was played
    Then,
    Neither,
    /// takes back what was said
    Undo,
}

/// a written round and what the rules now make of it (they do not change while this runs)
struct Known {
    round: Round,
    now: Verdict,
    difference: Option<Difference>,
}

pub struct Bench {
    rounds: Vec<Known>,
    reports: HashMap<DateTime<Utc>, Vec<String>>,
    left_out: Vec<String>,
    /// where decisions are kept
    cases: PathBuf,
}

impl Bench {
    pub fn new(mut games: Vec<Games>, cases: PathBuf) -> io::Result<Self> {
        // rounds judged earlier are there even if nobody has the file they came from anymore: as they
        // should be judged, against how they are
        games.push(Games {
            entries: files::cases(&cases)?
                .into_iter()
                .map(|case| ("judged".into(), Entry::Round(Box::new(case.round))))
                .collect(),
            ..Games::default()
        });
        let mut bench = Self {
            rounds: Vec::new(),
            reports: HashMap::new(),
            left_out: Vec::new(),
            cases,
        };
        // (the same round can be in several places: a copy from the server, a local file)
        let mut seen = HashSet::new();
        for games in games {
            bench.left_out.extend(games.unreadable);
            for (place, entry) in games.entries {
                match entry {
                    // (a table that closed before anyone did anything)
                    Entry::Round(round) if round.events.is_empty() => {}
                    Entry::Round(round) if seen.insert(round.started_at) => match replay(&round) {
                        Ok(again) => bench.rounds.push(Known {
                            difference: difference(&round, &round.verdict, &again.verdict),
                            now: again.verdict,
                            round: *round,
                        }),
                        Err(_) => bench.left_out.push(format!("{place}: a rule is no more")),
                    },
                    Entry::Report(report) => {
                        bench
                            .reports
                            .entry(report.round)
                            .or_default()
                            .push(report.note);
                    }
                    _ => {}
                }
            }
        }
        bench.rounds.sort_by_key(|known| known.round.started_at);
        Ok(bench)
    }

    pub fn list(&self) -> io::Result<JudgeList> {
        let cases = files::cases(&self.cases)?;
        let rounds = self.rounds.iter().map(|known| {
            let round = &known.round;
            let case = cases
                .iter()
                .find(|c| c.round.started_at == round.started_at);
            JudgeRow {
                id: round.started_at,
                rules_version: round.rules_version,
                actions: round.verdict.judged.len(),
                status: match case {
                    None if known.difference.is_some() => JudgeStatus::Open,
                    None => JudgeStatus::Same,
                    Some(case) if case.open => JudgeStatus::Asked,
                    Some(case) if case.difference().is_some() => JudgeStatus::Against,
                    Some(_) => JudgeStatus::Settled,
                },
                difference: known.difference.as_ref().map(|d| JudgeDifference {
                    action: d.action,
                    kind: d.kind.clone(),
                }),
                decision: case.map(|case| JudgeDecision {
                    action: case.action,
                    right: case
                        .action
                        .filter(|_| !case.open)
                        .and_then(|i| case.round.verdict.judged.get(i).cloned()),
                    note: case.note.clone(),
                }),
                reports: self
                    .reports
                    .get(&round.started_at)
                    .cloned()
                    .unwrap_or_default(),
            }
        });
        Ok(JudgeList {
            rules_version: RULES_VERSION,
            rounds: rounds.collect(),
            left_out: self.left_out.clone(),
        })
    }

    pub fn round(&self, id: DateTime<Utc>) -> Option<JudgeRound> {
        let known = self.known(id)?;
        let round = &known.round;
        let mut boards: Vec<JudgeBoard> = Vec::new();
        let mut rules = None;
        replay_watched(round, |game| {
            rules.get_or_insert_with(|| game.rule_manager.active_rules_info());
            // (the end of a round clears the table: it is shown as it was before)
            let board = board(game).or_else(|| boards.last().cloned());
            boards.push(board.unwrap_or_default());
        })
        .ok()?;
        let mut boards = boards.into_iter();
        let start = boards.next()?;
        let mut before = start.clone();
        let mut index = 0;
        let steps = round.events.iter().zip(boards).map(|(event, board)| {
            let mut step = JudgeStep {
                ms: (event.at - round.started_at).num_milliseconds() as i32,
                event: match &event.what {
                    What::Action { player, action } => JudgeEvent::Action {
                        index,
                        player: *player,
                        action: action.clone(),
                        card: laid(&before, &board, *player),
                    },
                    What::TimeUp => JudgeEvent::TimeUp,
                    What::Left(player) => JudgeEvent::Left(*player),
                    What::Settings(_) | What::Rules(_) => JudgeEvent::Changed,
                },
                then: None,
                now: None,
                board,
            };
            if let JudgeEvent::Action { .. } = step.event {
                step.then = round.verdict.judged.get(index).cloned();
                step.now = known.now.judged.get(index).cloned();
                index += 1;
            }
            before = step.board.clone();
            step
        });
        Some(JudgeRound {
            id,
            starter: round.starter,
            rules: rules.unwrap_or_default(),
            steps: steps.collect(),
            start,
            ended_then: round.verdict.end.clone(),
            ends_now: known.now.end.clone(),
        })
    }

    /// keeps what a person says about a round; false if there is no such round or action
    pub fn decide(&self, request: &JudgeRequest) -> io::Result<bool> {
        let Some(known) = self.known(request.round) else {
            return Ok(false);
        };
        let mut cases = files::cases(&self.cases)?;
        let decided: HashSet<DateTime<Utc>> = cases.iter().map(|c| c.round.started_at).collect();
        let mut about = vec![(known, request.action)];
        if request.alike
            && let Some(Difference { kind, .. }) = &known.difference
        {
            about.extend(self.rounds.iter().filter_map(|other| {
                let theirs = other.difference.as_ref()?;
                let id = other.round.started_at;
                (theirs.kind == *kind && id != request.round && !decided.contains(&id))
                    .then_some((other, theirs.action))
            }));
        }
        for (known, action) in about {
            let id = known.round.started_at;
            cases.retain(|case| case.round.started_at != id);
            if request.choice != JudgeChoice::Undo {
                let Some(case) = known.case(action, request) else {
                    return Ok(false);
                };
                cases.push(case);
            }
        }
        files::keep_cases(&self.cases, &cases)?;
        Ok(true)
    }

    fn known(&self, id: DateTime<Utc>) -> Option<&Known> {
        self.rounds
            .iter()
            .find(|known| known.round.started_at == id)
    }
}

impl Known {
    /// the round up to that action, with the verdict that is right
    fn case(&self, action: Option<usize>, request: &JudgeRequest) -> Option<Case> {
        let mut round = self.round.clone();
        // (kept with the code, so without a way back to who played it)
        round.part_of = None;
        if let Some(action) = action {
            let mut actions = 0;
            let last = round.events.iter().position(|event| {
                actions += usize::from(matches!(event.what, What::Action { .. }));
                actions == action + 1
            })?;
            // what came after says nothing about it (but what ended the round there belongs to it)
            if last + 1 < round.events.len() {
                round.events.truncate(last + 1);
                round.verdict.judged.truncate(action + 1);
                round.verdict.end = None;
            }
        }
        if request.choice == JudgeChoice::Now {
            round.verdict = replay(&round).ok()?.verdict;
            round.rules_version = RULES_VERSION;
        }
        Some(Case {
            round,
            action,
            open: request.choice == JudgeChoice::Neither,
            note: clean_note(&request.note),
        })
    }
}

impl Case {
    /// where the rules now judge it otherwise than the person who decided (never for an open one)
    pub fn difference(&self) -> Option<Difference> {
        if self.open {
            return None;
        }
        let Ok(now) = replay(&self.round) else {
            return None;
        };
        difference(&self.round, &self.round.verdict, &now.verdict)
    }
}

/// the table, while a round is on
fn board(game: &GameState) -> Option<JudgeBoard> {
    let table = game.current_match.as_ref()?;
    let round = table.current_round.as_ref()?;
    let seats = table.players.hands().into_iter().map(|(player, hand)| {
        let revealed = round.revealed_card_stacks.get(&player);
        JudgeSeat {
            player,
            hidden: hand.len(),
            revealed: revealed.cloned().unwrap_or_default(),
        }
    });
    Some(JudgeBoard {
        seats: seats.collect(),
        pool: table.card_pool.cards().len(),
        causes: round.expectation_causes.clone(),
    })
}

/// the card a player laid between two looks at the table
fn laid(before: &JudgeBoard, after: &JudgeBoard, player: PlayerId) -> Option<Card> {
    let pile = |board: &JudgeBoard| {
        let seat = board.seats.iter().find(|seat| seat.player == player);
        seat.map_or(Vec::new(), |seat| seat.revealed.clone())
    };
    let (before, after) = (pile(before), pile(after));
    (after.len() > before.len())
        .then(|| after.last().copied())
        .flatten()
}
