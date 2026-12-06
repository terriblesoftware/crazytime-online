use axum::{
    Router,
    extract::{Query, State, WebSocketUpgrade, ws},
    response::IntoResponse,
    routing::get,
};
use chrono::Utc;
use crazytime_server::{
    ClientMessage, ErrorMessage, ServerMessage, ServerPacket, SessionId,
    session::{CoordinatorConfig, LobbyCoordinatorMessage, lobby_coordinator_task},
};
use serde::Deserialize;
use std::{
    net::SocketAddr,
    pin::Pin,
    sync::atomic::{AtomicU64, Ordering},
    time::Duration,
};
use tokio::{
    select,
    sync::mpsc::{self, UnboundedSender},
    time::{Instant, Sleep, sleep},
};
use tower_http::cors::CorsLayer;

#[derive(Clone)]
struct AppState {
    lobby_coordinator_tx: UnboundedSender<LobbyCoordinatorMessage>,
}

static NEXT_CONNECTION_ID: AtomicU64 = AtomicU64::new(1);

#[tokio::main]
async fn main() -> color_eyre::Result<()> {
    color_eyre::install()?;
    tracing_subscriber::fmt::init();

    let config = CoordinatorConfig {
        dev_bots: std::env::var("CRAZYTIME_DEV_BOTS").is_ok_and(|value| value == "1"),
    };
    if config.dev_bots {
        tracing::warn!("dev bots enabled: hosts can add computer players");
    }

    let (lobby_coordinator_tx, lobby_coordinator_rx) = mpsc::unbounded_channel();
    let lobby_coordinator = tokio::spawn(lobby_coordinator_task(lobby_coordinator_rx, config));
    let state = AppState {
        lobby_coordinator_tx: lobby_coordinator_tx.clone(),
    };

    let app = Router::new()
        .route("/", get(ws_endpoint))
        .route("/generate_token", get(generate_token_endpoint))
        .layer(CorsLayer::permissive())
        .with_state(state);

    let port: u16 = std::env::var("CRAZYTIME_PORT")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(1212);

    // the address to listen on: all interfaces by default, or e.g. 127.0.0.1 behind a reverse proxy
    let ip: std::net::IpAddr = std::env::var("CRAZYTIME_ADDRESS")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(std::net::IpAddr::from([0, 0, 0, 0]));
    let addr = SocketAddr::new(ip, port);
    let listener = tokio::net::TcpListener::bind(addr).await?;
    tracing::info!(%addr, "listening");
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .inspect_err(|e| tracing::error!(error = %e, "server error"))
        .ok();
    lobby_coordinator_tx
        .send(LobbyCoordinatorMessage::ServerShutdown)
        .ok();
    lobby_coordinator.await?;
    Ok(())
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

async fn ws_endpoint(
    State(app_state): State<AppState>,
    Query(input): Query<WsAuthForm>,
    ws: WebSocketUpgrade,
) -> impl IntoResponse {
    ws.on_upgrade(async move |mut socket| {
        let session_id = input.session_id;
        let connection_id = NEXT_CONNECTION_ID.fetch_add(1, Ordering::Relaxed);
        let coordinator = app_state.lobby_coordinator_tx;
        let (connection_tx, mut connection_rx) = mpsc::unbounded_channel();

        let idle_duration = Duration::from_secs(10);
        let pong_wait_duration = Duration::from_secs(5);
        let idle_timer = sleep(idle_duration);
        tokio::pin!(idle_timer);
        let mut pong_wait_timer: Option<Pin<Box<Sleep>>> = None;
        let mut sequence_id = 0;

        coordinator
            .send(LobbyCoordinatorMessage::SessionConnected {
                session_id,
                connection_id,
                connection_tx: connection_tx.clone(),
            })
            .ok();
        let disconnected = || {
            coordinator
                .send(LobbyCoordinatorMessage::SessionDisconnected {
                    session_id,
                    connection_id,
                })
                .ok();
        };
        loop {
            select! {
                _ = &mut idle_timer, if pong_wait_timer.is_none() => {
                    socket.send(ws::Message::Ping(bytes::Bytes::new())).await.ok();
                    pong_wait_timer = Some(Box::pin(sleep(pong_wait_duration)));
                }
                // no pong in time: treat as a dropped connection
                Some(()) = async { match pong_wait_timer.as_mut() { Some(timer) => { timer.await; Some(()) } None => None } }, if pong_wait_timer.is_some() => {
                    disconnected();
                    break;
                }
                ws_message = socket.recv() => {
                    idle_timer.as_mut().reset(Instant::now() + idle_duration);
                    match ws_message {
                        Some(Ok(ws::Message::Text(text))) => match serde_json::from_str::<ClientMessage>(&text) {
                            Ok(message) => {
                                coordinator.send(LobbyCoordinatorMessage::ClientMessage { session_id, connection_id, message }).ok();
                            }
                            Err(_) => {
                                connection_tx.send(ServerMessage::Error(ErrorMessage::InvalidClientMessage)).ok();
                            }
                        },
                        Some(Ok(ws::Message::Ping(_))) => {
                            socket.send(ws::Message::Pong(bytes::Bytes::new())).await.ok();
                        }
                        Some(Ok(ws::Message::Pong(_))) => {
                            pong_wait_timer = None;
                        }
                        // the client may reconnect later with the same session id and get its seat back
                        Some(Ok(ws::Message::Close(_))) | Some(Err(_)) | None => {
                            disconnected();
                            break;
                        }
                        Some(Ok(ws::Message::Binary(_))) => {
                            connection_tx.send(ServerMessage::Error(ErrorMessage::InvalidClientMessage)).ok();
                        }
                    }
                }
                server_message = connection_rx.recv() => {
                    let Some(message) = server_message else { break };
                    let packet = ServerPacket { sequence_id, server_time: Utc::now(), message: &message };
                    sequence_id += 1;
                    match serde_json::to_string(&packet) {
                        Ok(json) => { socket.send(ws::Message::Text(json.into())).await.ok(); }
                        Err(error) => tracing::error!(%error, "failed to serialize server message"),
                    }
                    if let ServerMessage::Error(ErrorMessage::ConnectedElsewhere) = message {
                        socket.send(ws::Message::Close(None)).await.ok();
                        break;
                    }
                }
            };
        }
    })
}
