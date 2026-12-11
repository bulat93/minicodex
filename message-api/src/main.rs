use axum::{
    body::{Body, Bytes},
    extract::Json,
    http::{Request, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
    Router,
};
use serde::{Deserialize, Serialize};
use std::{convert::Infallible, net::SocketAddr, time::Instant};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    net::TcpStream,
    sync::mpsc,
};

async fn log_request(request: Request<axum::body::Body>, next: Next) -> Response {
    let method = request.method().clone();
    let path = request.uri().path().to_owned();
    let started_at = Instant::now();

    tracing::info!(%method, %path, "request received");
    let response = next.run(request).await;
    tracing::info!(
        %method,
        %path,
        status = response.status().as_u16(),
        elapsed_ms = started_at.elapsed().as_millis(),
        "request completed"
    );

    response
}

#[derive(Deserialize, Serialize)]
struct ConversationMessage {
    role: String,
    content: String,
}

#[derive(Deserialize)]
struct MessageRequest {
    message: String,
    #[serde(default)]
    history: Vec<ConversationMessage>,
}

#[derive(Serialize)]
struct ErrorResponse {
    error: String,
}

async fn connect_agent_runtime(
    message: &str,
    history: &[ConversationMessage],
) -> Result<BufReader<TcpStream>, String> {
    let address =
        std::env::var("AGENT_RUNTIME_ADDR").unwrap_or_else(|_| "127.0.0.1:8090".to_owned());
    let mut stream = TcpStream::connect(&address)
        .await
        .map_err(|error| format!("cannot connect to agent runtime at {address}: {error}"))?;
    let body = serde_json::json!({"message": message, "history": history}).to_string();
    let request = format!(
        "POST /messages HTTP/1.1\r\nHost: {address}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    stream
        .write_all(request.as_bytes())
        .await
        .map_err(|error| format!("cannot send request to agent runtime: {error}"))?;
    let mut reader = BufReader::new(stream);
    let mut status_line = String::new();
    reader
        .read_line(&mut status_line)
        .await
        .map_err(|error| format!("cannot read agent runtime status: {error}"))?;
    if !status_line.contains(" 200 ") {
        let mut details = Vec::new();
        reader
            .read_to_end(&mut details)
            .await
            .map_err(|error| format!("cannot read agent runtime error: {error}"))?;
        let payload: serde_json::Value =
            serde_json::from_slice(&details).unwrap_or_else(|_| serde_json::json!({}));
        return Err(payload
            .get("error")
            .and_then(|value| value.as_str())
            .unwrap_or("agent runtime request failed")
            .to_owned());
    }

    let mut chunked = false;
    loop {
        let mut header = String::new();
        reader
            .read_line(&mut header)
            .await
            .map_err(|error| format!("cannot read agent runtime headers: {error}"))?;
        if header == "\r\n" || header == "\n" {
            break;
        }
        if let Some((name, value)) = header.split_once(':') {
            if name.eq_ignore_ascii_case("transfer-encoding")
                && value.to_ascii_lowercase().contains("chunked")
            {
                chunked = true;
            }
        }
    }
    if !chunked {
        return Err("agent runtime response is not chunked".to_owned());
    }
    Ok(reader)
}

async fn forward_chunked_sse(
    mut reader: BufReader<TcpStream>,
    sender: mpsc::Sender<Result<Bytes, Infallible>>,
) {
    loop {
        let mut size_line = String::new();
        let size_result = reader.read_line(&mut size_line).await;
        if let Err(error) = size_result {
            send_stream_error(&sender, format!("agent runtime stream failed: {error}")).await;
            return;
        }
        let size = match usize::from_str_radix(size_line.trim().split(';').next().unwrap_or(""), 16)
        {
            Ok(size) => size,
            Err(_) => {
                send_stream_error(&sender, "agent runtime sent an invalid chunk".to_owned()).await;
                return;
            }
        };
        if size == 0 {
            return;
        }
        if size > 1_000_000 {
            send_stream_error(&sender, "agent runtime chunk exceeds 1 MB".to_owned()).await;
            return;
        }

        let mut chunk = vec![0; size];
        if let Err(error) = reader.read_exact(&mut chunk).await {
            send_stream_error(&sender, format!("incomplete agent runtime chunk: {error}")).await;
            return;
        }
        let mut terminator = [0; 2];
        if let Err(error) = reader.read_exact(&mut terminator).await {
            send_stream_error(&sender, format!("incomplete agent runtime chunk: {error}")).await;
            return;
        }
        if sender.send(Ok(Bytes::from(chunk))).await.is_err() {
            return;
        }
    }
}

async fn send_stream_error(sender: &mpsc::Sender<Result<Bytes, Infallible>>, error: String) {
    let data = serde_json::json!({"type": "error", "error": error});
    let event = format!("data: {data}\n\n");
    let _ = sender.send(Ok(Bytes::from(event))).await;
}

async fn health() -> &'static str {
    "ok"
}

async fn create_message(Json(payload): Json<MessageRequest>) -> Response {
    let message = payload.message.trim();
    if message.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(ErrorResponse {
                error: "message must not be empty".to_owned(),
            }),
        )
            .into_response();
    }

    let runtime_stream = match connect_agent_runtime(message, &payload.history).await {
        Ok(stream) => stream,
        Err(error) => {
            return (StatusCode::BAD_GATEWAY, Json(ErrorResponse { error })).into_response();
        }
    };

    let (sender, receiver) = mpsc::channel(8);
    tokio::spawn(forward_chunked_sse(runtime_stream, sender));
    let stream = futures_util::stream::unfold(receiver, |mut receiver| async {
        receiver.recv().await.map(|item| (item, receiver))
    });
    Response::builder()
        .status(StatusCode::OK)
        .header("content-type", "text/event-stream; charset=utf-8")
        .header("cache-control", "no-cache")
        .header("x-accel-buffering", "no")
        .body(Body::from_stream(stream))
        .expect("valid streaming response")
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_target(false)
        .with_timer(tracing_subscriber::fmt::time::uptime())
        .init();

    let address: SocketAddr = std::env::var("MESSAGE_API_ADDR")
        .unwrap_or_else(|_| "127.0.0.1:8080".to_owned())
        .parse()
        .expect("MESSAGE_API_ADDR must be a valid socket address");

    let app = Router::new()
        .route("/health", get(health))
        .route("/messages", post(create_message))
        .layer(middleware::from_fn(log_request));

    let listener = tokio::net::TcpListener::bind(address)
        .await
        .expect("failed to bind message API listener");
    println!("MiniCodex Message API listening on http://{address}");

    axum::serve(listener, app)
        .await
        .expect("message API server failed");
}
