//! How the web client's files are served (`web`).

use axum::{
    body::{Body, to_bytes},
    http::{Request, Response, StatusCode, header},
};
use crazytime_server::web;
use std::{
    fs::{self, File},
    path::PathBuf,
    time::{Duration, SystemTime},
};
use tower::ServiceExt;

struct Client(PathBuf);
impl Client {
    fn new(name: &str) -> Self {
        let dir = std::env::temp_dir().join(format!("chaoz-web-{name}-{}", std::process::id()));
        fs::create_dir_all(dir.join("assets")).unwrap();
        fs::create_dir_all(dir.join("art")).unwrap();
        Self(dir)
    }
    /// dated 1970, as in a Nix package
    fn write(&self, name: &str, text: &str) {
        let path = self.0.join(name);
        fs::write(&path, text).unwrap();
        let file = File::options().write(true).open(path).unwrap();
        file.set_modified(SystemTime::UNIX_EPOCH + Duration::from_secs(1))
            .unwrap();
    }
    async fn get(&self, path: &str, headers: &[(header::HeaderName, &str)]) -> Response<Body> {
        let mut request = Request::get(path);
        for (name, value) in headers {
            request = request.header(name, *value);
        }
        web::files(self.0.clone())
            .oneshot(request.body(Body::empty()).unwrap())
            .await
            .unwrap()
    }
}
impl Drop for Client {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.0).ok();
    }
}

fn header(response: &Response<Body>, name: header::HeaderName) -> &str {
    let value = response.headers().get(name);
    value.map_or("", |value| value.to_str().unwrap())
}

#[tokio::test]
async fn an_updated_page_is_noticed_whatever_its_date() {
    let client = Client::new("page");
    client.write("index.html", "<script src=index-AAAA.js>");
    let old = client.get("/index.html", &[]).await;
    assert_eq!(header(&old, header::CACHE_CONTROL), "no-cache");
    let etag = header(&old, header::ETAG).to_owned();

    client.write("index.html", "<script src=index-BBBB.js>");
    // what a browser that has the old page sends, also one that got it from an older server
    for etag in [etag.as_str(), "\"1.00000000-1a\""] {
        let asked = [
            (header::IF_NONE_MATCH, etag),
            (header::IF_MODIFIED_SINCE, "Thu, 01 Jan 1970 00:00:01 GMT"),
        ];
        let new = client.get("/index.html", &asked).await;
        assert_eq!(new.status(), StatusCode::OK);
        let html = to_bytes(new.into_body(), 1000).await.unwrap();
        assert!(html.ends_with(b"index-BBBB.js>"));
    }
}

#[tokio::test]
async fn files_are_kept_for_as_long_as_their_names_allow() {
    let client = Client::new("files");
    client.write("assets/index-AAAA.js", "1");
    client.write("art/card.webp", "2");
    let kept = async |path| {
        let response = client.get(path, &[]).await;
        header(&response, header::CACHE_CONTROL).to_owned()
    };
    assert!(kept("/assets/index-AAAA.js").await.ends_with("immutable"));
    assert_eq!(kept("/art/card.webp").await, "public, max-age=86400");
    // one that is gone after an update may come back
    assert_eq!(kept("/assets/index-BBBB.js").await, "no-cache");
}

#[tokio::test]
async fn code_is_sent_compressed_and_pictures_as_they_are() {
    let client = Client::new("gzip");
    client.write("assets/index-AAAA.js", &"play();".repeat(1000));
    client.write("art/card.webp", &"picture".repeat(1000));
    client.write("assets/letters.woff2", &"letters".repeat(1000));
    let asked = [(header::ACCEPT_ENCODING, "gzip, deflate, br, zstd")];
    let code = client.get("/assets/index-AAAA.js", &asked).await;
    assert_eq!(header(&code, header::CONTENT_ENCODING), "gzip");
    let sent = to_bytes(code.into_body(), 10_000).await.unwrap();
    assert!(sent.len() < 1000, "{} bytes", sent.len());
    for path in ["/art/card.webp", "/assets/letters.woff2"] {
        let response = client.get(path, &asked).await;
        assert_eq!(header(&response, header::CONTENT_ENCODING), "", "{path}");
    }
    // a browser that cannot read it gets it plain
    let plain = client.get("/assets/index-AAAA.js", &[]).await;
    assert_eq!(header(&plain, header::CONTENT_ENCODING), "");
}
