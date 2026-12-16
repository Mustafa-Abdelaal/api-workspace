// Minimal helper for size/start-up comparison (same contract as the Go one).
use axum::{extract::ws::{Message, WebSocket, WebSocketUpgrade}, http::{HeaderMap, StatusCode}, response::{IntoResponse, Response}, routing::get, Router};
use futures::stream::{self, StreamExt};
use std::time::Instant;
#[derive(serde::Deserialize)] struct Batch { n: usize, url: String, concurrency: usize }
async fn v0(h: HeaderMap, ws: WebSocketUpgrade) -> Response {
    let host = h.get("host").and_then(|v| v.to_str().ok()).unwrap_or("");
    let origin = h.get("origin").and_then(|v| v.to_str().ok()).unwrap_or("");
    if host != "127.0.0.1:47301" || origin != "https://postboy.example.com" { return StatusCode::FORBIDDEN.into_response(); }
    ws.on_upgrade(run)
}
async fn run(mut s: WebSocket) {
    let c = reqwest::Client::builder().pool_max_idle_per_host(1000).build().unwrap();
    while let Some(Ok(Message::Text(t))) = s.recv().await {
        let b: Batch = match serde_json::from_str(&t) { Ok(b) => b, Err(_) => return };
        let t0 = Instant::now();
        let ok = stream::iter(0..b.n).map(|_| { let c = c.clone(); let u = b.url.clone(); async move { match c.get(u).send().await { Ok(r) => r.bytes().await.is_ok(), Err(_) => false } } })
            .buffer_unordered(b.concurrency.max(1)).filter(|x| futures::future::ready(*x)).count().await;
        let _ = s.send(Message::Text(serde_json::json!({"ok": ok, "wallMs": t0.elapsed().as_millis()}).to_string().into())).await;
    }
}
#[tokio::main]
async fn main() {
    let l = tokio::net::TcpListener::bind("127.0.0.1:47301").await.unwrap();
    println!("listening");
    axum::serve(l, Router::new().route("/v0", get(v0))).await.unwrap();
}
