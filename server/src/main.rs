use axum::{
    Router,
    extract::{
        FromRequestParts, Query, Request, State, WebSocketUpgrade,
        ws::{self, WebSocket},
    },
    http::header,
    response::{IntoResponse, Response},
    routing::get,
    serve::ListenerExt,
};
use chrono::Utc;
use color_eyre::eyre::eyre;
use crazytime_server::{
    API_VERSION, ClientMessage, ErrorMessage, ServerMessage, ServerPacket, SessionId, admin,
    games::{compare, files},
    session::{CoordinatorConfig, LobbyCoordinatorMessage, lobby_coordinator_task},
    web,
};
use serde::Deserialize;
use std::{
    collections::VecDeque,
    net::SocketAddr,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
    time::Duration,
};
use tokio::{
    select,
    sync::mpsc::{self, UnboundedSender},
    time::{Instant, MissedTickBehavior, interval, sleep},
};
use tower_http::cors::CorsLayer;

#[derive(Clone)]
struct AppState {
    lobby_coordinator_tx: UnboundedSender<LobbyCoordinatorMessage>,
    /// the web client's page, when the server also serves the client (CRAZYTIME_WEB_DIR)
    web_index: Option<PathBuf>,
    /// held by every open connection (nothing is sent on it): shutdown waits until all are gone
    open_connections: mpsc::Sender<()>,
}

static NEXT_CONNECTION_ID: AtomicU64 = AtomicU64::new(1);

/// a connection that has said nothing this long is pinged
const IDLE: Duration = Duration::from_secs(10);
/// and counts as dropped if it does not answer within this
const PONG_WAIT: Duration = Duration::from_secs(5);
/// how often a connection's ping is measured
const PING_EVERY: Duration = Duration::from_secs(5);
/// a connection that takes longer than this to take a message is dead (its buffers are full)
const SEND_WAIT: Duration = Duration::from_secs(5);
/// at shutdown, the connections get this long to be told
const GOODBYE_WAIT: Duration = Duration::from_secs(2);
const MAX_CLIENT_MESSAGE: usize = 16 * 1024;
/// a client may send at most this many messages a second (people and bots send a few); the rest
/// are dropped, so one connection cannot flood its lobby
const MAX_MESSAGES_PER_SECOND: u32 = 40;

/// counts a connection's messages per second
struct RateLimit {
    window: Instant,
    count: u32,
}

impl RateLimit {
    fn new() -> Self {
        Self {
            window: Instant::now(),
            count: 0,
        }
    }

    /// true if one more message is allowed now
    fn allow(&mut self, now: Instant) -> bool {
        if now.duration_since(self.window) >= Duration::from_secs(1) {
            self.window = now;
            self.count = 0;
        }
        self.count += 1;
        self.count <= MAX_MESSAGES_PER_SECOND
    }
}

/// sends on the socket; false if the connection is dead. Never waits long: while it waits, nothing
/// else of this connection is looked after (not even whether it is still alive).
async fn deliver(socket: &mut WebSocket, message: ws::Message) -> bool {
    matches!(
        tokio::time::timeout(SEND_WAIT, socket.send(message)).await,
        Ok(Ok(()))
    )
}

/// Measures how long a message takes to a client and back, with the WebSocket's own pings (a browser
/// answers them by itself). The middle one of the latest few counts: one slow answer says little.
#[derive(Default)]
struct PingMeter {
    asked: u64,
    waiting: Option<Instant>,
    latest: VecDeque<Duration>,
}

impl PingMeter {
    const KEPT: usize = 5;

    fn ask(&mut self, now: Instant) -> ws::Message {
        self.asked += 1;
        self.waiting = Some(now);
        ws::Message::Ping(self.asked.to_be_bytes().to_vec().into())
    }

    /// the ping, if this answers the latest question
    fn answered(&mut self, answer: &[u8], now: Instant) -> Option<Duration> {
        if answer != self.asked.to_be_bytes() {
            return None;
        }
        let asked_at = self.waiting.take()?;
        if self.latest.len() == Self::KEPT {
            self.latest.pop_front();
        }
        self.latest.push_back(now - asked_at);
        let mut sorted: Vec<Duration> = self.latest.iter().copied().collect();
        sorted.sort_unstable();
        Some(sorted[sorted.len() / 2])
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Keepalive {
    Idle,
    AwaitingPong,
}

/// a port from the environment, if there is one. A value that does not read stops the server rather than
/// quietly using the default.
fn port_from(name: &str) -> color_eyre::Result<Option<u16>> {
    let Ok(value) = std::env::var(name) else {
        return Ok(None);
    };
    match value.trim().parse() {
        Ok(port) if port != 0 => Ok(Some(port)),
        _ => Err(eyre!("{name}={value:?} is not a port number (1-65535)")),
    }
}

/// an on/off setting from the environment: 1 or 0
fn switch(name: &str, default: bool) -> color_eyre::Result<bool> {
    match std::env::var(name) {
        Ok(value) => match value.trim() {
            "1" => Ok(true),
            "0" => Ok(false),
            _ => Err(eyre!("{name}={value:?} is neither 1 (on) nor 0 (off)")),
        },
        Err(_) => Ok(default),
    }
}

#[tokio::main]
async fn main() -> color_eyre::Result<()> {
    // errors are for whoever runs the server: what went wrong and what to do, not where in the code
    color_eyre::config::HookBuilder::default()
        .display_location_section(false)
        .display_env_section(false)
        .install()?;
    tracing_subscriber::fmt::init();

    let args: Vec<String> = std::env::args().skip(1).collect();
    let games_dir = files::folder();
    match args.split_first() {
        None => {}
        Some((command, args)) if command == "replay" => {
            let folder = games_dir.ok_or_else(|| eyre!("CRAZYTIME_GAMES_DIR is off"))?;
            print!("{}", compare::run(&folder, args)?);
            return Ok(());
        }
        Some((command, _)) => {
            return Err(eyre!(
                "unknown command {command:?}. Without one the server starts; `replay` judges the \
                 written games again (see README)"
            ));
        }
    }

    let games_folder = games_dir.clone();
    // every round played is written down (a server without a place for it runs as well)
    let (games, games_written) = match games_dir.map(|dir| (files::write(dir.clone()), dir)) {
        Some((Ok((games, written)), dir)) => {
            tracing::info!(dir = %dir.display(), "writing games down");
            (Some(games), Some(written))
        }
        Some((Err(error), dir)) => {
            tracing::warn!(%error, dir = %dir.display(), "cannot write games down");
            (None, None)
        }
        None => (None, None),
    };

    let port = port_from("CRAZYTIME_PORT")?.unwrap_or(1212);

    // the address to listen on: all interfaces by default, or e.g. 127.0.0.1 behind a reverse proxy
    let ip: std::net::IpAddr = match std::env::var("CRAZYTIME_ADDRESS") {
        Ok(value) => value.trim().parse().map_err(|_| {
            eyre!("CRAZYTIME_ADDRESS={value:?} is not an IP address (e.g. 0.0.0.0 or 127.0.0.1)")
        })?,
        Err(_) => std::net::IpAddr::from([0, 0, 0, 0]),
    };
    let addr = SocketAddr::new(ip, port);
    // every message is sent at once: by default a small one waits until the one before it has arrived,
    // so the second of two quick hits would be seen a whole ping late
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .map_err(|error| eyre!(bind_failure(addr, &error)))?
        .tap_io(|stream| {
            if let Err(error) = stream.set_nodelay(true) {
                tracing::warn!(%error, "messages on a connection may be held back");
            }
        });

    let config = CoordinatorConfig {
        bots: switch("CRAZYTIME_BOTS", true)?,
        autopilot: switch("CRAZYTIME_DEV_AUTOPILOT", false)?,
        games,
        kept: files::lobbies(port),
    };
    if config.autopilot {
        tracing::warn!(
            "autopilot enabled (development): players can have their seat played for them"
        );
    }

    let (lobby_coordinator_tx, lobby_coordinator_rx) = mpsc::unbounded_channel();

    // optionally the web client too (a built web/dist), so one process serves the whole game
    let web_dir = std::env::var_os("CRAZYTIME_WEB_DIR").map(PathBuf::from);
    if let Some(dir) = &web_dir {
        if !dir.join("index.html").is_file() {
            color_eyre::eyre::bail!(
                "CRAZYTIME_WEB_DIR={} has no index.html: build the web client first (see README)",
                dir.display()
            );
        }
        tracing::info!(dir = %dir.display(), "serving the web client");
    }
    let (open_connections, mut connections_closed) = mpsc::channel::<()>(1);
    let state = AppState {
        lobby_coordinator_tx: lobby_coordinator_tx.clone(),
        web_index: web_dir.as_ref().map(|dir| dir.join("index.html")),
        open_connections,
    };

    let mut app = Router::new()
        .route("/", get(root_endpoint))
        .route("/generate_token", get(generate_token_endpoint));
    if let Some(dir) = web_dir {
        app = app.fallback_service(web::files(dir));
    }
    let app = app.layer(CorsLayer::permissive()).with_state(state);

    // the admin's page: for this computer only, whatever address the game has
    if let Some(port) = port_from("CRAZYTIME_ADMIN_PORT")? {
        let addr = SocketAddr::from((std::net::Ipv4Addr::LOCALHOST, port));
        // (the game is more important: it runs without the page as well)
        match tokio::net::TcpListener::bind(addr).await {
            Ok(listener) => {
                let page = admin::router(lobby_coordinator_tx.clone(), games_folder);
                tokio::spawn(async move { axum::serve(listener, page).await });
                tracing::info!("the admin's page is on http://localhost:{port}");
            }
            Err(error) => tracing::warn!(%error, %addr, "cannot show the admin's page"),
        }
    }
    // (last, when nothing can go wrong any more: it takes over the lobbies the server before left)
    let lobby_coordinator = tokio::spawn(lobby_coordinator_task(lobby_coordinator_rx, config));
    tracing::info!(%addr, "listening");
    axum::serve(listener, app)
        .with_graceful_shutdown(async move {
            shutdown_signal().await;
            lobby_coordinator_tx
                .send(LobbyCoordinatorMessage::ServerShutdown)
                .ok();
        })
        .await
        .inspect_err(|e| tracing::error!(error = %e, "server error"))
        .ok();
    lobby_coordinator.await?;
    if let Some(written) = games_written {
        tokio::time::timeout(GOODBYE_WAIT, written).await.ok();
    }
    // let every connection send the goodbye before the process ends (a stuck one is not waited for)
    tokio::time::timeout(GOODBYE_WAIT, connections_closed.recv())
        .await
        .ok();
    Ok(())
}

/** what went wrong binding the listening address, and what to change */
fn bind_failure(addr: SocketAddr, error: &std::io::Error) -> String {
    let fix = "Set CRAZYTIME_PORT (and/or CRAZYTIME_ADDRESS) to change it, e.g. \
               CRAZYTIME_PORT=1313; on NixOS: services.crazytime-online.port / .address";
    match error.kind() {
        std::io::ErrorKind::AddrInUse => format!(
            "cannot listen on {addr}: port {} is already in use (another server, or another copy \
             of this one, is running there). {fix}",
            addr.port()
        ),
        std::io::ErrorKind::PermissionDenied => format!(
            "cannot listen on {addr}: not allowed to use port {} (ports below 1024 need extra \
             rights). {fix}",
            addr.port()
        ),
        std::io::ErrorKind::AddrNotAvailable => format!(
            "cannot listen on {addr}: {} is not an address of this machine. {fix}",
            addr.ip()
        ),
        _ => format!("cannot listen on {addr}: {error}. {fix}"),
    }
}

async fn shutdown_signal() {
    let ctrl_c = async {
        tokio::signal::ctrl_c().await.ok();
    };
    #[cfg(unix)]
    let terminate = async {
        match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            Ok(mut signal) => {
                signal.recv().await;
            }
            Err(error) => {
                tracing::error!(%error, "cannot listen for SIGTERM");
                std::future::pending::<()>().await;
            }
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
}

#[derive(Debug, Deserialize)]
struct WsAuthForm {
    session_id: SessionId,
}

async fn generate_token_endpoint() -> impl IntoResponse {
    SessionId::new().to_string()
}

/// "/": a WebSocket upgrade is a game connection; a plain visit gets the web client's page (when
/// the server serves it) or a short note
async fn root_endpoint(State(app_state): State<AppState>, request: Request) -> Response {
    let (mut parts, _) = request.into_parts();
    let upgrade = parts
        .headers
        .get(header::UPGRADE)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| value.eq_ignore_ascii_case("websocket"));
    if upgrade {
        let ws = match WebSocketUpgrade::from_request_parts(&mut parts, &app_state).await {
            Ok(ws) => ws,
            Err(rejection) => return rejection.into_response(),
        };
        let input = match Query::<WsAuthForm>::try_from_uri(&parts.uri) {
            Ok(Query(input)) => input,
            Err(rejection) => return rejection.into_response(),
        };
        return ws_endpoint(app_state, input, ws).await.into_response();
    }
    match &app_state.web_index {
        Some(index) => web::page(index).await,
        None => "Chaoz Time game server. Open the web client to play (or start this server with \
                 CRAZYTIME_WEB_DIR pointing at a built client to serve it here)."
            .into_response(),
    }
}

async fn ws_endpoint(
    app_state: AppState,
    input: WsAuthForm,
    ws: WebSocketUpgrade,
) -> impl IntoResponse {
    // client messages are tiny (the largest is the lobby settings)
    ws.max_message_size(MAX_CLIENT_MESSAGE).on_upgrade(async move |mut socket| {
        let _open = app_state.open_connections;
        let session_id = input.session_id;
        let connection_id = NEXT_CONNECTION_ID.fetch_add(1, Ordering::Relaxed);
        let coordinator = app_state.lobby_coordinator_tx;
        let (connection_tx, mut connection_rx) = mpsc::unbounded_channel();

        // keepalive: after IDLE without a word from the client, ping; no answer within PONG_WAIT
        // counts as a dropped connection
        let mut keepalive = Keepalive::Idle;
        let timer = sleep(IDLE);
        tokio::pin!(timer);
        let mut ping = PingMeter::default();
        let mut ping_timer = interval(PING_EVERY);
        ping_timer.set_missed_tick_behavior(MissedTickBehavior::Delay);
        let mut sequence_id = 0;
        let mut rate = RateLimit::new();

        coordinator
            .send(LobbyCoordinatorMessage::SessionConnected {
                session_id,
                connection_id,
                connection_tx: connection_tx.clone(),
            })
            .ok();
        let disconnected = |why: &str| {
            tracing::info!(connection_id, why, "connection dropped");
            coordinator
                .send(LobbyCoordinatorMessage::SessionDisconnected {
                    session_id,
                    connection_id,
                })
                .ok();
        };
        loop {
            select! {
                _ = &mut timer => match keepalive {
                    Keepalive::Idle => {
                        if !deliver(&mut socket, ws::Message::Ping(bytes::Bytes::new())).await {
                            disconnected("cannot send");
                            break;
                        }
                        keepalive = Keepalive::AwaitingPong;
                        timer.as_mut().reset(Instant::now() + PONG_WAIT);
                    }
                    Keepalive::AwaitingPong => {
                        disconnected("silent");
                        break;
                    }
                },
                _ = ping_timer.tick() => {
                    if !deliver(&mut socket, ping.ask(Instant::now())).await {
                        disconnected("cannot send");
                        break;
                    }
                }
                ws_message = socket.recv() => {
                    // anything from the client shows the connection is alive
                    keepalive = Keepalive::Idle;
                    timer.as_mut().reset(Instant::now() + IDLE);
                    match ws_message {
                        Some(Ok(ws::Message::Text(_))) if !rate.allow(Instant::now()) => {}
                        Some(Ok(ws::Message::Text(text))) => match serde_json::from_str::<ClientMessage>(&text) {
                            Ok(ClientMessage::Ping) => {
                                connection_tx.send(ServerMessage::Pong).ok();
                            }
                            Ok(message) => {
                                coordinator.send(LobbyCoordinatorMessage::ClientMessage { session_id, connection_id, message }).ok();
                            }
                            Err(_) => {
                                connection_tx.send(ServerMessage::Error(ErrorMessage::InvalidClientMessage)).ok();
                            }
                        },
                        // (axum answers pings itself)
                        Some(Ok(ws::Message::Ping(_))) => {}
                        Some(Ok(ws::Message::Pong(answer))) => {
                            if let Some(ping) = ping.answered(&answer, Instant::now()) {
                                tracing::debug!(connection_id, ?ping, "ping measured");
                                coordinator.send(LobbyCoordinatorMessage::PingMeasured { session_id, connection_id, ping }).ok();
                            }
                        }
                        // the client may reconnect later with the same session id and get its seat back
                        Some(Ok(ws::Message::Close(_))) | Some(Err(_)) | None => {
                            disconnected("closed");
                            break;
                        }
                        Some(Ok(ws::Message::Binary(_))) => {
                            connection_tx.send(ServerMessage::Error(ErrorMessage::InvalidClientMessage)).ok();
                        }
                    }
                }
                server_message = connection_rx.recv() => {
                    let Some(message) = server_message else { break };
                    let packet = ServerPacket { api_version: API_VERSION, sequence_id, server_time: Utc::now(), message: &message };
                    sequence_id += 1;
                    let delivered = match serde_json::to_string(&packet) {
                        Ok(json) => deliver(&mut socket, ws::Message::Text(json.into())).await,
                        Err(error) => {
                            tracing::error!(%error, "failed to serialize server message");
                            true
                        }
                    };
                    if let ServerMessage::Error(ErrorMessage::ConnectedElsewhere) | ServerMessage::ServerClosed | ServerMessage::ServerRestarting = message {
                        deliver(&mut socket, ws::Message::Close(None)).await;
                        break;
                    }
                    if !delivered {
                        disconnected("cannot send");
                        break;
                    }
                }
            };
        }
    })
}
