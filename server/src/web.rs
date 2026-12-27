//! Serves the web client (a built web/dist), so that browsers keep what they can and still notice an
//! update.
//!
//! The files' dates say nothing: in a Nix package everything is from 1970. A new page then looks just
//! like the old one (same date, same length), and a browser told "not modified" would stay with it.

use axum::{
    Router,
    extract::Request,
    http::{HeaderValue, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::get,
};
use std::path::{Path, PathBuf};
use tower_http::{
    compression::{
        CompressionLayer,
        predicate::{DefaultPredicate, NotForContentType, Predicate},
    },
    services::ServeDir,
};

/// the page itself: small, and always sent whole
pub async fn page(index: &Path) -> Response {
    match tokio::fs::read(index).await {
        Ok(html) => (
            [
                (header::CONTENT_TYPE, "text/html; charset=utf-8"),
                (header::CACHE_CONTROL, "no-cache"),
            ],
            html,
        )
            .into_response(),
        Err(error) => (StatusCode::INTERNAL_SERVER_ERROR, error.to_string()).into_response(),
    }
}

/// everything the page asks for
pub fn files(dir: PathBuf) -> Router {
    let index = dir.join("index.html");
    // (pictures are compressed as they are)
    let compressible = DefaultPredicate::new()
        .and(NotForContentType::const_new("font/"))
        .and(NotForContentType::const_new("audio/"));
    Router::new()
        .route("/index.html", get(async move || page(&index).await))
        .fallback_service(ServeDir::new(dir))
        .layer(middleware::from_fn(keep))
        .layer(CompressionLayer::new().compress_when(compressible))
}

/// says how long a file can be kept without asking again
async fn keep(request: Request, next: Next) -> Response {
    // the build puts a hash of what is in them into these names
    let hashed = request.uri().path().starts_with("/assets/");
    let mut response = next.run(request).await;
    let found = response.status().is_success() || response.status() == StatusCode::NOT_MODIFIED;
    let kept = match (found, hashed) {
        (false, _) => "no-cache",
        (true, true) => "public, max-age=31536000, immutable",
        // pictures and sounds keep their names: a day, then ask
        (true, false) => "public, max-age=86400",
    };
    response
        .headers_mut()
        .entry(header::CACHE_CONTROL)
        .or_insert(HeaderValue::from_static(kept));
    response
}
