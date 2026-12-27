//! Where the rounds are kept: one file a day, one entry a line (JSON). Files are only added to.

use super::{Case, Entry};
use chrono::{DateTime, Utc};
use std::{
    fs::{self, File, OpenOptions},
    io::{self, BufRead, BufReader, Write},
    path::{Path, PathBuf},
};
use tokio::sync::{mpsc, oneshot};

/// what `accept` decided is kept apart from what was played
const ACCEPTED: &str = "accepted.jsonl";

/// The folder from `CRAZYTIME_GAMES_DIR` (`off`: none), else the service's own state folder, else
/// the user's.
pub fn folder() -> Option<PathBuf> {
    if let Some(chosen) = path("CRAZYTIME_GAMES_DIR") {
        return (chosen.as_os_str() != "off").then_some(chosen);
    }
    state().map(|state| state.join("games"))
}

/// what a person has decided about rounds (`just judge`)
pub fn judged() -> Option<PathBuf> {
    state().map(|state| state.join("judged.jsonl"))
}

/// where the lobbies wait while the server restarts (every server on a computer has its own port)
pub fn lobbies(port: u16) -> Option<PathBuf> {
    state().map(|state| state.join(format!("lobbies-{port}.json")))
}

fn state() -> Option<PathBuf> {
    path("STATE_DIRECTORY")
        .or_else(|| path("XDG_STATE_HOME").map(|state| state.join("crazytime-online")))
        .or_else(|| path("HOME").map(|home| home.join(".local/state/crazytime-online")))
}

/// a path from the environment
fn path(name: &str) -> Option<PathBuf> {
    std::env::var_os(name)
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
}

/// Writes down what comes in, on a thread of its own, until every sender is gone; the receiver
/// then hears that all of it is written. A full or read-only disk costs the log, never the game.
pub fn write(folder: PathBuf) -> io::Result<(mpsc::UnboundedSender<Entry>, oneshot::Receiver<()>)> {
    fs::create_dir_all(&folder)?;
    let (tx, mut rx) = mpsc::unbounded_channel();
    let (done, written) = oneshot::channel();
    std::thread::Builder::new()
        .name("games".into())
        .spawn(move || {
            let mut failing = false;
            while let Some(entry) = rx.blocking_recv() {
                let today = format!("{}.jsonl", Utc::now().format("%Y-%m-%d"));
                let result = append(&folder.join(today), &entry);
                if let Err(error) = &result
                    && !failing
                {
                    tracing::warn!(%error, folder = %folder.display(), "cannot write games down");
                }
                failing = result.is_err();
            }
            done.send(()).ok();
        })?;
    Ok((tx, written))
}

fn append(file: &Path, entry: &Entry) -> io::Result<()> {
    let mut line = serde_json::to_string(entry)?;
    line.push('\n');
    // in one piece, so that two servers can share a folder
    OpenOptions::new()
        .create(true)
        .append(true)
        .open(file)?
        .write_all(line.as_bytes())
}

pub fn accept(folder: &Path, entry: &Entry) -> io::Result<()> {
    append(&folder.join(ACCEPTED), entry)
}

#[derive(Debug, Default)]
pub struct Games {
    /// with where each one is written
    pub entries: Vec<(String, Entry)>,
    /// lines this version cannot read, and why
    pub unreadable: Vec<String>,
}

/// everything written in a folder
pub fn read(folder: &Path) -> io::Result<Games> {
    let mut files: Vec<PathBuf> = fs::read_dir(folder)?
        .collect::<Result<Vec<_>, _>>()?
        .into_iter()
        .map(|file| file.path())
        .filter(|path| path.extension().is_some_and(|end| end == "jsonl"))
        .collect();
    files.sort();
    let mut games = Games::default();
    for path in files {
        read_file(&path, &mut games)?;
    }
    Ok(games)
}

/// adds everything written in one file
pub fn read_file(path: &Path, games: &mut Games) -> io::Result<()> {
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    for (number, line) in (1..).zip(BufReader::new(File::open(path)?).lines()) {
        let place = format!("{name}:{number}");
        match serde_json::from_str(&line?) {
            Ok(entry) => games.entries.push((place, entry)),
            Err(error) => games.unreadable.push(format!("{place}: {error}")),
        }
    }
    Ok(())
}

/// what people have decided about rounds (none yet: no file)
pub fn cases(file: &Path) -> io::Result<Vec<Case>> {
    let mut games = Games::default();
    match read_file(file, &mut games) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        read => read?,
    }
    // (it is written anew with every decision, so nothing in it may be passed over)
    if let Some(line) = games.unreadable.first() {
        return Err(io::Error::new(io::ErrorKind::InvalidData, line.clone()));
    }
    let cases = games
        .entries
        .into_iter()
        .filter_map(|(_, entry)| match entry {
            Entry::Case(case) => Some(*case),
            _ => None,
        });
    Ok(cases.collect())
}

/// writes them all, in the order they were played
pub fn keep_cases(file: &Path, cases: &[Case]) -> io::Result<()> {
    let mut cases: Vec<&Case> = cases.iter().collect();
    cases.sort_by_key(|case| case.round.started_at);
    let mut text = String::new();
    for case in cases {
        text += &serde_json::to_string(&Entry::Case(Box::new(case.clone())))?;
        text.push('\n');
    }
    if let Some(folder) = file.parent() {
        fs::create_dir_all(folder)?;
    }
    // in one piece: never half a file
    let new = file.with_extension("new");
    fs::write(&new, text)?;
    fs::rename(new, file)
}

impl Games {
    /// the round that started then
    pub fn round(&self, started_at: DateTime<Utc>) -> Option<(&str, &super::Round)> {
        self.entries.iter().find_map(|(place, entry)| match entry {
            Entry::Round(round) if round.started_at == started_at => Some((&**place, &**round)),
            _ => None,
        })
    }
}
