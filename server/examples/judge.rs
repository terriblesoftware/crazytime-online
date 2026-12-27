//! `just judge`: serves the page for judging rounds (web/judge.html) with the written ones, on this
//! computer only. Not part of the server that is rolled out.
//!
//! usage: judge <file for the decisions> <folder or file with rounds>...

use axum::{
    Json, Router,
    extract::{Path as UrlPath, State},
    http::StatusCode,
    routing::{get, post},
};
use chrono::{DateTime, Utc};
use color_eyre::eyre::{WrapErr, bail};
use crazytime_server::games::{
    files::{self, Games},
    judge::{Bench, JudgeList, JudgeRequest, JudgeRound},
};
use std::{
    net::{Ipv4Addr, SocketAddr},
    path::{Path, PathBuf},
    sync::{Arc, Mutex, PoisonError},
};

const PORT: u16 = 1299;

type Failure = (StatusCode, String);
fn failed(error: std::io::Error) -> Failure {
    (StatusCode::INTERNAL_SERVER_ERROR, error.to_string())
}

/// everything written in a folder and the folders in it, or in one file
fn read(path: &Path, all: &mut Vec<Games>) -> std::io::Result<()> {
    if path.is_file() {
        let mut games = Games::default();
        files::read_file(path, &mut games)?;
        all.push(games);
        return Ok(());
    }
    let mut inside: Vec<PathBuf> = std::fs::read_dir(path)?
        .map(|entry| Ok(entry?.path()))
        .collect::<std::io::Result<_>>()?;
    inside.sort();
    inside.iter().try_for_each(|path| read(path, all))
}

#[tokio::main]
async fn main() -> color_eyre::Result<()> {
    let mut args = std::env::args_os().skip(1).map(PathBuf::from);
    let Some(cases) = args.next() else {
        bail!("usage: judge <file for the decisions> <folder or file with rounds>...");
    };
    let mut games = Vec::new();
    for path in args {
        read(&path, &mut games).wrap_err_with(|| format!("cannot read {}", path.display()))?;
    }
    let bench = Arc::new(Mutex::new(Bench::new(games, cases)?));

    type Shared = State<Arc<Mutex<Bench>>>;
    let list = async |State(bench): Shared| -> Result<Json<JudgeList>, Failure> {
        let bench = bench.lock().unwrap_or_else(PoisonError::into_inner);
        bench.list().map(Json).map_err(failed)
    };
    let round = async |State(bench): Shared,
                       UrlPath(id): UrlPath<DateTime<Utc>>|
           -> Result<Json<JudgeRound>, StatusCode> {
        let bench = bench.lock().unwrap_or_else(PoisonError::into_inner);
        bench.round(id).map(Json).ok_or(StatusCode::NOT_FOUND)
    };
    let decide = async |State(bench): Shared,
                        Json(request): Json<JudgeRequest>|
           -> Result<Json<JudgeList>, Failure> {
        let bench = bench.lock().unwrap_or_else(PoisonError::into_inner);
        if !bench.decide(&request).map_err(failed)? {
            return Err((StatusCode::NOT_FOUND, "no such round or action".into()));
        }
        bench.list().map(Json).map_err(failed)
    };
    let app = Router::new()
        .route("/judge/api/rounds", get(list))
        .route("/judge/api/rounds/{id}", get(round))
        .route("/judge/api/decide", post(decide))
        .with_state(bench);
    let listener = tokio::net::TcpListener::bind(SocketAddr::from((Ipv4Addr::LOCALHOST, PORT)))
        .await
        .wrap_err_with(|| format!("port {PORT} is taken: is this running already?"))?;
    println!("rounds to judge: http://localhost:5199/judge.html");
    axum::serve(listener, app).await?;
    Ok(())
}
