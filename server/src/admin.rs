//! A page for whoever looks after the server: is somebody playing right now, and how much has been played.
//! It only shows things, and never names.
//!
//! It has a port of its own that listens on this computer only. (The game's port could not tell who is
//! asking: behind a reverse proxy everybody comes from this computer.)

use crate::{
    API_VERSION,
    lobby::LobbyReport,
    rules::RULES_VERSION,
    session::{CoordinatorReport, LobbyCoordinatorMessage},
};
use axum::{
    Json, Router,
    extract::{Request, State},
    http::{HeaderValue, StatusCode, header},
    middleware::{self, Next},
    response::{Html, IntoResponse, Response},
    routing::get,
};
use chrono::{DateTime, Days, NaiveDate, Utc};
use serde::Serialize;
use std::{
    collections::HashMap,
    fs::File,
    io::{self, BufRead, BufReader},
    path::{Path, PathBuf},
    sync::{Arc, Mutex, PoisonError},
};
use tokio::sync::{mpsc::UnboundedSender, oneshot};

/// how many days the statistics go back
const DAYS: u64 = 14;

#[derive(Clone)]
struct Admin {
    coordinator: UnboundedSender<LobbyCoordinatorMessage>,
    started_at: DateTime<Utc>,
    games: Option<PathBuf>,
    counted: Arc<Mutex<Counted>>,
}

/// what has been counted before: a file is only read again when it has grown
type Counted = HashMap<PathBuf, (u64, Day)>;

#[derive(Serialize)]
struct Report {
    version: &'static str,
    rules_version: u32,
    api_version: u32,
    now: DateTime<Utc>,
    started_at: DateTime<Utc>,
    memory_bytes: Option<u64>,
    #[serde(flatten)]
    table: CoordinatorReport,
    /// the newest first; `None` if the games are not written down
    days: Option<Vec<Day>>,
}

/// what was played on a day (UTC, as the files are named)
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Day {
    pub date: NaiveDate,
    pub lobbies: usize,
    pub matches: usize,
    pub rounds: usize,
    pub reports: usize,
}

pub fn router(
    coordinator: UnboundedSender<LobbyCoordinatorMessage>,
    games: Option<PathBuf>,
) -> Router {
    let admin = Admin {
        coordinator,
        started_at: Utc::now(),
        games,
        counted: Arc::default(),
    };
    Router::new()
        .route("/", get(Html(include_str!("admin.html"))))
        .route("/status", get(status))
        .with_state(admin)
        .layer(middleware::from_fn(only_here))
}

/// Only for requests addressed to this computer by one of its own names: or else any website open in a
/// browser here could have its own name point to 127.0.0.1, and read along.
async fn only_here(request: Request, next: Next) -> Response {
    let host = request.headers().get(header::HOST);
    let host = host.and_then(|host| host.to_str().ok()).unwrap_or_default();
    let name = match host.rsplit_once(':') {
        Some((name, port)) if port.bytes().all(|c| c.is_ascii_digit()) => name,
        _ => host,
    };
    if !["localhost", "127.0.0.1"].contains(&name) {
        return (StatusCode::FORBIDDEN, "only as http://localhost").into_response();
    }
    let mut response = next.run(request).await;
    let headers = response.headers_mut();
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    headers.insert(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
    response
}

async fn status(State(admin): State<Admin>) -> Response {
    let (tx, rx) = oneshot::channel();
    let asked = LobbyCoordinatorMessage::Report(tx);
    admin.coordinator.send(asked).ok();
    let Ok(mut table) = rx.await else {
        return (StatusCode::SERVICE_UNAVAILABLE, "stopping").into_response();
    };
    table.lobbies.sort_by_key(LobbyReport::opened_at);
    let now = Utc::now();
    let Admin { games, counted, .. } = admin;
    let days = tokio::task::spawn_blocking(move || {
        games.map(|folder| {
            let mut counted = counted.lock().unwrap_or_else(PoisonError::into_inner);
            days(&folder, now.date_naive(), &mut counted)
        })
    });
    Json(Report {
        version: env!("CARGO_PKG_VERSION"),
        rules_version: RULES_VERSION,
        api_version: API_VERSION,
        now,
        started_at: admin.started_at,
        memory_bytes: memory(),
        table,
        days: days.await.unwrap_or_default(),
    })
    .into_response()
}

fn days(folder: &Path, today: NaiveDate, counted: &mut Counted) -> Vec<Day> {
    let dates = (0..DAYS).filter_map(|ago| today.checked_sub_days(Days::new(ago)));
    dates
        .map(|date| {
            let file = folder.join(format!("{date}.jsonl"));
            let length = file.metadata().map_or(0, |file| file.len());
            if let Some((known, day)) = counted.get(&file)
                && *known == length
            {
                return day.clone();
            }
            // (no file: nothing was played)
            let day = count(&file, date).unwrap_or(Day {
                date,
                ..Day::default()
            });
            counted.insert(file, (length, day.clone()));
            day
        })
        .collect()
}

/// (what a line is about is its first word, so the rounds need not be read)
pub fn count(file: &Path, date: NaiveDate) -> io::Result<Day> {
    let mut day = Day {
        date,
        ..Day::default()
    };
    for line in BufReader::new(File::open(file)?).split(b'\n') {
        let line = line?;
        match line.split(|c| *c == b'"').nth(1) {
            Some(b"Lobby") => day.lobbies += 1,
            Some(b"Match") => day.matches += 1,
            Some(b"Round") => day.rounds += 1,
            Some(b"Report") => day.reports += 1,
            _ => {}
        }
    }
    Ok(day)
}

/// how much memory the server takes, where the system tells
fn memory() -> Option<u64> {
    let status = std::fs::read_to_string("/proc/self/status").ok()?;
    let line = status
        .lines()
        .find_map(|line| line.strip_prefix("VmRSS:"))?;
    let kilobytes: u64 = line.trim().strip_suffix("kB")?.trim().parse().ok()?;
    Some(kilobytes * 1024)
}
