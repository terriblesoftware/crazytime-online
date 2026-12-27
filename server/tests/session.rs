//! The coordinator: which connection belongs to which lobby, through reconnects and closing lobbies.

use crazytime_server::{
    ClientMessage, ErrorMessage, ServerMessage, SessionId,
    session::{CoordinatorConfig, LobbyCoordinatorMessage, lobby_coordinator_task},
};
use std::time::Duration;
use tokio::sync::mpsc::{self, UnboundedReceiver, UnboundedSender};

struct Server {
    tx: UnboundedSender<LobbyCoordinatorMessage>,
    next_connection: u64,
}

struct Connection {
    session_id: SessionId,
    connection_id: u64,
    rx: UnboundedReceiver<ServerMessage>,
}

impl Server {
    fn start() -> Self {
        let (tx, rx) = mpsc::unbounded_channel();
        tokio::spawn(lobby_coordinator_task(rx, CoordinatorConfig::default()));
        Self {
            tx,
            next_connection: 0,
        }
    }

    fn connect(&mut self, session_id: SessionId) -> Connection {
        self.next_connection += 1;
        let connection_id = self.next_connection;
        let (connection_tx, rx) = mpsc::unbounded_channel();
        self.tx
            .send(LobbyCoordinatorMessage::SessionConnected {
                session_id,
                connection_id,
                connection_tx,
            })
            .unwrap();
        Connection {
            session_id,
            connection_id,
            rx,
        }
    }

    fn send(&self, from: &Connection, message: ClientMessage) {
        self.tx
            .send(LobbyCoordinatorMessage::ClientMessage {
                session_id: from.session_id,
                connection_id: from.connection_id,
                message,
            })
            .unwrap();
    }
}

impl Connection {
    async fn next(&mut self) -> ServerMessage {
        tokio::time::timeout(Duration::from_secs(5), self.rx.recv())
            .await
            .expect("the server says nothing")
            .expect("the server dropped the connection")
    }

    /// the code of the lobby this connection is told it is in
    async fn lobby(&mut self) -> String {
        loop {
            if let ServerMessage::ConnectedToLobby(info) = self.next().await {
                let info = serde_json::to_value(info).unwrap();
                return info["lobby_code"].as_str().unwrap().to_string();
            }
        }
    }
}

fn join(code: &str) -> ClientMessage {
    serde_json::from_value(serde_json::json!({ "JoinLobby": code })).unwrap()
}

#[tokio::test]
async fn a_new_connection_takes_the_seat_over_from_a_silent_one() {
    let mut server = Server::start();
    let mut host = server.connect(SessionId::new());
    server.send(&host, ClientMessage::HostLobby);
    let code = host.lobby().await;

    // the old connection has not been noticed to be dead yet
    let mut again = server.connect(host.session_id);
    assert_eq!(again.lobby().await, code);
    assert!(matches!(
        host.next().await,
        ServerMessage::Error(ErrorMessage::ConnectedElsewhere)
    ));
    // what still arrives from it, its end included, changes nothing
    server.send(&host, ClientMessage::LeaveLobby);
    server
        .tx
        .send(LobbyCoordinatorMessage::SessionDisconnected {
            session_id: host.session_id,
            connection_id: host.connection_id,
        })
        .unwrap();
    server.send(&again, ClientMessage::FetchLobbyInfo);
    assert_eq!(again.lobby().await, code);
}

#[tokio::test]
async fn leaving_and_reconnecting_at_once_leaves_no_ghost() {
    // both on their way together: whichever way the race goes, the session must end up nowhere
    for _ in 0..200 {
        let mut server = Server::start();
        let mut host = server.connect(SessionId::new());
        server.send(&host, ClientMessage::HostLobby);
        let code = host.lobby().await;
        let mut guest = server.connect(SessionId::new());
        server.send(&guest, join(&code));
        guest.lobby().await;

        server.send(&guest, ClientMessage::LeaveLobby);
        let _again = server.connect(guest.session_id);
        // the host hears of one player coming and going, and of nobody after that
        loop {
            if let ServerMessage::PlayerLeft { .. } = host.next().await {
                break;
            }
        }
        server.send(&host, ClientMessage::FetchLobbyInfo);
        match host.next().await {
            ServerMessage::ConnectedToLobby(info) => {
                let info = serde_json::to_value(info).unwrap();
                assert_eq!(info["players"].as_array().unwrap().len(), 1);
            }
            other => panic!("a ghost: {other:?}"),
        }
    }
}

#[tokio::test]
async fn joining_a_lobby_that_is_just_closing_is_always_answered() {
    for _ in 0..200 {
        let mut server = Server::start();
        let mut host = server.connect(SessionId::new());
        server.send(&host, ClientMessage::HostLobby);
        let code = host.lobby().await;
        let mut guest = server.connect(SessionId::new());
        server.send(&host, ClientMessage::LeaveLobby);
        server.send(&guest, join(&code));
        assert!(matches!(
            guest.next().await,
            ServerMessage::Error(ErrorMessage::LobbyDoesNotExist)
        ));
    }
}

/// what a client goes by when it follows an invite while it is in a lobby
#[tokio::test]
async fn joining_from_another_lobby_tells_whether_that_one_is_there() {
    let mut server = Server::start();
    let mut host = server.connect(SessionId::new());
    server.send(&host, ClientMessage::HostLobby);
    let code = host.lobby().await;
    let mut other = server.connect(SessionId::new());
    server.send(&other, ClientMessage::HostLobby);
    let own = other.lobby().await;

    server.send(&other, join(&code));
    assert!(matches!(
        other.next().await,
        ServerMessage::Error(ErrorMessage::AlreadyInLobby)
    ));
    server.send(&host, ClientMessage::LeaveLobby);
    loop {
        server.send(&other, join(&code));
        match other.next().await {
            ServerMessage::Error(ErrorMessage::AlreadyInLobby) => tokio::task::yield_now().await,
            ServerMessage::Error(ErrorMessage::LobbyDoesNotExist) => break,
            wrong => panic!("{wrong:?}"),
        }
    }
    // either way it is still in its own
    server.send(&other, ClientMessage::FetchLobbyInfo);
    assert_eq!(other.lobby().await, own);
}
