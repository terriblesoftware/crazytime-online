//! The page for whoever looks after the server.

use axum::{
    body::{Body, to_bytes},
    http::{Request, StatusCode},
};
use crazytime_server::{
    ClientMessage, SessionId, admin,
    session::{CoordinatorConfig, LobbyCoordinatorMessage, lobby_coordinator_task},
};
use serde_json::Value;
use std::fs;
use tokio::sync::mpsc;
use tower::ServiceExt;

async fn get(router: &axum::Router, host: &str, path: &str) -> (StatusCode, String) {
    let request = Request::get(path).header("host", host);
    let request = request.body(Body::empty()).unwrap();
    let response = router.clone().oneshot(request).await.unwrap();
    let status = response.status();
    let body = to_bytes(response.into_body(), 1 << 20).await.unwrap();
    (status, String::from_utf8(body.to_vec()).unwrap())
}

#[tokio::test]
async fn it_shows_the_lobbies_and_what_was_played_and_no_names() {
    let folder = std::env::temp_dir().join(format!("chaoz-admin-{}", std::process::id()));
    fs::create_dir_all(&folder).unwrap();
    let today = folder.join(format!("{}.jsonl", chrono::Utc::now().date_naive()));
    let lines = [
        r#"{"Lobby":{"Match":1}}"#,
        r#"{"Match":{}}"#,
        r#"{"Round":{"moves":["Match"]}}"#,
        r#"{"Round":{}}"#,
        r#"{"MatchEnd":{}}"#,
        r#"{"Report":{}}"#,
    ];
    fs::write(&today, lines.join("\n")).unwrap();

    let (tx, rx) = mpsc::unbounded_channel();
    tokio::spawn(lobby_coordinator_task(rx, CoordinatorConfig::default()));
    let session_id = SessionId::new();
    let (connection_tx, _connection) = mpsc::unbounded_channel();
    tx.send(LobbyCoordinatorMessage::SessionConnected {
        session_id,
        connection_id: 1,
        connection_tx,
    })
    .unwrap();
    let router = admin::router(tx.clone(), Some(folder.clone()));
    let status = async || {
        let (code, body) = get(&router, "localhost:1213", "/status").await;
        assert_eq!(code, StatusCode::OK);
        serde_json::from_str::<Value>(&body).unwrap()
    };

    let empty = status().await;
    assert_eq!(empty["connections"], 1);
    assert_eq!(empty["lobbies"].as_array().unwrap().len(), 0);
    let day = &empty["days"][0];
    let counted = ["lobbies", "matches", "rounds", "reports"].map(|what| day[what].as_u64());
    assert_eq!(counted, [1, 1, 2, 1].map(Some));
    // (a day nothing was played on is there too)
    assert_eq!(empty["days"][1]["rounds"], 0);

    tx.send(LobbyCoordinatorMessage::ClientMessage {
        session_id,
        connection_id: 1,
        message: ClientMessage::HostLobby,
    })
    .unwrap();
    // it is read again once it has grown
    fs::write(
        &today,
        [&lines[..], &[r#"{"Round":{}}"#]].concat().join("\n"),
    )
    .unwrap();
    let hosted = status().await;
    let lobby = &hosted["lobbies"][0];
    assert_eq!(
        (&lobby["people"], &lobby["people_online"]),
        (&1.into(), &1.into())
    );
    assert_eq!(
        (&lobby["bots"], &lobby["in_match"]),
        (&0.into(), &false.into())
    );
    assert_eq!(hosted["days"][0]["rounds"], 3);
    assert!(!hosted.to_string().contains("Player #"));
    fs::remove_dir_all(&folder).unwrap();
}

/// a website whose own name points to 127.0.0.1 gets nothing
#[tokio::test]
async fn it_only_answers_to_this_computers_own_names() {
    let (tx, _rx) = mpsc::unbounded_channel();
    let router = admin::router(tx, None);
    for host in ["localhost:1213", "127.0.0.1:1213", "localhost"] {
        assert_eq!(get(&router, host, "/").await.0, StatusCode::OK, "{host}");
    }
    for host in [
        "evil.example:1213",
        "localhost.evil.example",
        "",
        "evil:localhost",
    ] {
        for path in ["/", "/status"] {
            let (code, _) = get(&router, host, path).await;
            assert_eq!(code, StatusCode::FORBIDDEN, "{host}");
        }
    }
}
