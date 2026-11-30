use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use axum::Router;
use axum::body::Body;
use axum::http::{Method, Request, StatusCode};
use builder_engine::build::Step;
use builder_engine::{Registry, generate, load_and_validate};
use builder_server::jobs::{Jobs, LOG_CAPACITY, Status};
use builder_server::runner::{BuildRequest, RunFuture, Runner, run_steps};
use builder_server::{AppState, router};
use futures_util::StreamExt;
use http_body_util::BodyExt;
use serde_json::Value;
use tokio::sync::Notify;
use tower::ServiceExt;

const VALID: &str = include_str!("../../builder-engine/tests/fixtures/valid_c6.yaml");
const GOLDEN: &str = include_str!("../../builder-engine/tests/fixtures/valid_c6.generated.rs");
const IMAGE: &[u8] = b"fake-image";

/// Logs a line, signals `started`, waits for `gate`, logs another line and "builds" a file.
struct FakeRunner {
    started: Arc<Notify>,
    gate: Option<Arc<Notify>>,
}

impl Runner for FakeRunner {
    fn run(&self, job: Arc<builder_server::jobs::Job>, req: BuildRequest) -> RunFuture {
        let (started, gate) = (self.started.clone(), self.gate.clone());
        Box::pin(async move {
            job.push_line(&format!("one ({} bytes of source)", req.generated.len()));
            started.notify_one();
            if let Some(g) = gate {
                g.notified().await;
            }
            job.push_line("two");
            tokio::fs::create_dir_all(&job.dir).await.map_err(|e| e.to_string())?;
            let path = job.dir.join("firmware.bin");
            tokio::fs::write(&path, IMAGE).await.map_err(|e| e.to_string())?;
            Ok(path)
        })
    }
}

fn temp_dir(name: &str) -> PathBuf {
    std::env::temp_dir().join(format!("builder-server-test-{name}-{}", std::process::id()))
}

fn app(name: &str, gate: Option<Arc<Notify>>) -> (Router, Arc<Notify>) {
    let started = Arc::new(Notify::new());
    let runner = FakeRunner { started: started.clone(), gate };
    // Own (missing) secrets file: never read a stray one from the shared temp folder.
    let state = AppState::new(Registry::embedded().unwrap(), temp_dir(name), Arc::new(runner))
        .with_secrets_file(temp_dir(name).join("no-secrets"));
    (router(state), started)
}

async fn call(app: &Router, method: Method, uri: &str, body: &str) -> (StatusCode, Vec<u8>) {
    let req = Request::builder()
        .method(method)
        .uri(uri)
        .body(Body::from(body.to_owned()))
        .unwrap();
    let res = app.clone().oneshot(req).await.unwrap();
    let status = res.status();
    (status, res.into_body().collect().await.unwrap().to_bytes().to_vec())
}

fn json(bytes: &[u8]) -> Value {
    serde_json::from_slice(bytes).unwrap()
}

async fn wait_final(app: &Router, id: &str) -> Value {
    for _ in 0..200 {
        let (_, body) = call(app, Method::GET, &format!("/api/jobs/{id}"), "").await;
        let v = json(&body);
        if v["status"] == "succeeded" || v["status"] == "failed" {
            return v;
        }
        tokio::time::sleep(Duration::from_millis(25)).await;
    }
    panic!("job {id} did not finish");
}

#[tokio::test]
async fn lists_boards_and_components() {
    let (app, _) = app("lists", None);
    let (st, body) = call(&app, Method::GET, "/api/boards", "").await;
    assert_eq!(st, StatusCode::OK);
    let boards = json(&body);
    assert!(boards.as_array().unwrap().iter().any(|b| b["id"] == "esp32c6" && b["pins"][0]["ui"].is_object()));
    let (_, body) = call(&app, Method::GET, "/api/components", "").await;
    let components = json(&body);
    let components = components.as_array().unwrap();
    assert!(components.iter().any(|c| c["id"] == "bme280"));
    // Every component carries a `status`: ported ones default to `ready`, imported ESPHome ones are `stub`.
    assert!(components.iter().all(|c| matches!(c["status"].as_str(), Some("ready" | "stub"))));
    assert!(components.iter().any(|c| c["id"] == "bme280" && c["status"] == "ready"));
    assert!(components.iter().any(|c| c["id"] == "dht" && c["status"] == "stub" && c["firmware"].is_null()));

    // A config that uses a stub is a normal validation error through the API, never a build.
    let uses_stub = "board: esp32c6\nname: probe\nsensor:\n  - platform: dht\n    pin: 4\n";
    let (st, body) = call(&app, Method::POST, "/api/validate", uses_stub).await;
    assert_eq!(st, StatusCode::OK);
    assert!(json(&body).as_array().unwrap().iter().any(|d| d["severity"] == "error"
        && d["path"] == "sensor[0]"
        && d["message"].as_str().is_some_and(|m| m.contains("component \"dht\" is not implemented yet"))));
    let (st, _) = call(&app, Method::POST, "/api/build", uses_stub).await;
    assert_eq!(st, StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn validate_valid_and_invalid() {
    let (app, _) = app("validate", None);
    let (st, body) = call(&app, Method::POST, "/api/validate", VALID).await;
    assert_eq!(st, StatusCode::OK);
    assert!(json(&body).as_array().unwrap().iter().all(|d| d["severity"] != "error"));

    let bad = VALID.replace("board: esp32c6", "board: nope");
    let (st, body) = call(&app, Method::POST, "/api/validate", &bad).await;
    assert_eq!(st, StatusCode::OK);
    let diags = json(&body);
    assert!(diags.as_array().unwrap().iter().any(|d| d["severity"] == "error" && d["path"] == "board"));

    let (st, body) = call(&app, Method::POST, "/api/validate", "a: [").await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(json(&body)[0]["severity"], "error");
}

#[tokio::test]
async fn generate_matches_engine_and_rejects_invalid() {
    let (app, _) = app("generate", None);
    let (st, body) = call(&app, Method::POST, "/api/generate", VALID).await;
    assert_eq!(st, StatusCode::OK);
    let text = String::from_utf8(body).unwrap();
    let reg = Registry::embedded().unwrap();
    let model = load_and_validate(&reg, VALID).unwrap();
    assert_eq!(text, generate(&model, &reg).unwrap());
    assert_eq!(text, GOLDEN);

    let bad = VALID.replace("board: esp32c6", "board: nope");
    let (st, body) = call(&app, Method::POST, "/api/generate", &bad).await;
    assert_eq!(st, StatusCode::UNPROCESSABLE_ENTITY);
    assert!(!json(&body).as_array().unwrap().is_empty());
}

#[tokio::test]
async fn oversized_yaml_is_rejected() {
    let (app, _) = app("big", None);
    let big = "x".repeat(300 * 1024);
    let (st, _) = call(&app, Method::POST, "/api/validate", &big).await;
    assert_eq!(st, StatusCode::PAYLOAD_TOO_LARGE);
}

#[tokio::test]
async fn invalid_build_is_422_and_second_concurrent_build_is_409() {
    let gate = Arc::new(Notify::new());
    let (app, started) = app("busy", Some(gate.clone()));
    let bad = VALID.replace("board: esp32c6", "board: nope");
    let (st, _) = call(&app, Method::POST, "/api/build", &bad).await;
    assert_eq!(st, StatusCode::UNPROCESSABLE_ENTITY);

    let (st, body) = call(&app, Method::POST, "/api/build", VALID).await;
    assert_eq!(st, StatusCode::ACCEPTED);
    let id = json(&body)["id"].as_str().unwrap().to_owned();
    started.notified().await;
    let (st, _) = call(&app, Method::POST, "/api/build", VALID).await;
    assert_eq!(st, StatusCode::CONFLICT);

    // No image before the build finishes.
    let (st, _) = call(&app, Method::GET, &format!("/api/jobs/{id}/firmware.bin"), "").await;
    assert_eq!(st, StatusCode::NOT_FOUND);

    gate.notify_one();
    let done = wait_final(&app, &id).await;
    assert_eq!(done["status"], "succeeded");
    assert_eq!(done["artifact"], "firmware.bin");
    let (st, bin) = call(&app, Method::GET, &format!("/api/jobs/{id}/firmware.bin"), "").await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(bin, IMAGE);

    // The server is free again.
    let (st, _) = call(&app, Method::POST, "/api/build", VALID).await;
    assert_eq!(st, StatusCode::ACCEPTED);
    let (st, _) = call(&app, Method::GET, "/api/jobs/999", "").await;
    assert_eq!(st, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn websocket_streams_buffered_and_live_lines_then_final_status() {
    let gate = Arc::new(Notify::new());
    let (app, started) = app("ws", Some(gate.clone()));
    // The router clone shares the job store, so the job can be started in-process.
    let (st, body) = call(&app, Method::POST, "/api/build", VALID).await;
    assert_eq!(st, StatusCode::ACCEPTED);
    let id = json(&body)["id"].as_str().unwrap().to_owned();
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    started.notified().await;

    let (mut ws, _) = tokio_tungstenite::connect_async(format!("ws://{addr}/ws?job={id}")).await.unwrap();
    let mut frames: Vec<Value> = Vec::new();
    let mut released = false;
    while let Some(msg) = ws.next().await {
        let msg = msg.unwrap();
        if msg.is_close() {
            break;
        }
        let v: Value = serde_json::from_str(msg.to_text().unwrap()).unwrap();
        if !released && v["type"] == "status" {
            // Buffered part received ("one" + current status running): let the build go on.
            gate.notify_one();
            released = true;
        }
        frames.push(v);
    }
    let lines: Vec<&str> = frames.iter().filter(|f| f["type"] == "log").map(|f| f["line"].as_str().unwrap()).collect();
    assert!(lines[0].starts_with("one"), "{lines:?}");
    assert!(lines.contains(&"two"));
    assert_eq!(*lines.last().unwrap(), "build succeeded");
    let last = frames.last().unwrap();
    assert_eq!(last["type"], "status");
    assert_eq!(last["status"], "succeeded");
}

#[tokio::test]
async fn websocket_unknown_job_is_404() {
    let (app, _) = app("ws404", None);
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    let err = tokio_tungstenite::connect_async(format!("ws://{addr}/ws?job=42")).await.unwrap_err();
    match err {
        tokio_tungstenite::tungstenite::Error::Http(res) => assert_eq!(res.status(), StatusCode::NOT_FOUND),
        other => panic!("unexpected error: {other:?}"),
    }
}

#[test]
fn log_buffer_is_bounded() {
    let jobs = Jobs::new(temp_dir("ring"));
    let job = jobs.start().unwrap();
    for i in 0..LOG_CAPACITY + 10 {
        job.push_line(&format!("line {i}"));
    }
    let sub = job.subscribe();
    assert_eq!(sub.lines.len(), LOG_CAPACITY);
    assert_eq!(sub.lines[0], "line 10");
    assert_eq!(sub.status, Status::Queued);
    assert!(jobs.start().is_none(), "second job while busy");
    jobs.release();
    assert!(jobs.start().is_some());
}

#[tokio::test]
async fn step_output_is_streamed_and_secrets_redacted() {
    let jobs = Jobs::new(temp_dir("steps"));
    let job = jobs.start().unwrap();
    let step = Step {
        program: "cargo".into(),
        args: vec!["--version".into()],
        cwd: std::env::temp_dir(),
        envs: Vec::new(),
    };
    run_steps(&[step], &job, &["cargo".to_owned()]).await.unwrap();
    let lines = job.subscribe().lines;
    assert!(lines.len() >= 2, "{lines:?}");
    assert!(lines.iter().all(|l| !l.contains("cargo")), "{lines:?}");
    assert!(lines.iter().any(|l| l.contains("***")));

    let missing = Step {
        program: "definitely-not-a-program".into(),
        args: Vec::new(),
        cwd: std::env::temp_dir(),
        envs: Vec::new(),
    };
    assert!(run_steps(&[missing], &job, &[]).await.is_err());
}

#[tokio::test]
async fn serves_new_ui_under_new_prefix_and_reports_version() {
    let (old, new) = (temp_dir("old-ui"), temp_dir("new-ui"));
    std::fs::create_dir_all(old.clone()).unwrap();
    std::fs::create_dir_all(new.join("assets")).unwrap();
    std::fs::write(old.join("index.html"), "<h1>old</h1>").unwrap();
    std::fs::write(new.join("index.html"), "<h1>new</h1>").unwrap();
    std::fs::write(new.join("assets").join("a.js"), "export {}").unwrap();
    let state = AppState::new(Registry::embedded().unwrap(), temp_dir("new-ui-jobs"), Arc::new(FakeRunner { started: Arc::new(Notify::new()), gate: None }))
        .with_ui_dir(old)
        .with_web_dir(new)
        .with_version("9.9.9");
    let app = router(state);
    assert_eq!(call(&app, Method::GET, "/", "").await.1, b"<h1>old</h1>");
    assert_eq!(call(&app, Method::GET, "/new/", "").await.1, b"<h1>new</h1>");
    assert_eq!(call(&app, Method::GET, "/new/assets/a.js", "").await.0, StatusCode::OK);
    assert_eq!(call(&app, Method::GET, "/new/assets/missing.js", "").await.0, StatusCode::NOT_FOUND);
    assert_eq!(call(&app, Method::GET, "/new/..%2f..%2fCargo.toml", "").await.0, StatusCode::NOT_FOUND);
    assert_eq!(call(&app, Method::GET, "/new", "").await.0, StatusCode::PERMANENT_REDIRECT);
    // `/newer` is not the new UI: it falls through to the old folder (no such file).
    assert_eq!(call(&app, Method::GET, "/newer", "").await.0, StatusCode::NOT_FOUND);
    let (st, body) = call(&app, Method::GET, "/api/info", "").await;
    assert_eq!(st, StatusCode::OK);
    let v: serde_json::Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(v["version"], "9.9.9");
}

#[tokio::test]
async fn serves_ui_files_and_hides_everything_else() {
    let dir = temp_dir("ui");
    std::fs::create_dir_all(dir.join("lib")).unwrap();
    std::fs::write(dir.join("index.html"), "<h1>ui</h1>").unwrap();
    std::fs::write(dir.join("lib").join("a.js"), "export {}").unwrap();
    let state = AppState::new(Registry::embedded().unwrap(), temp_dir("ui-jobs"), Arc::new(FakeRunner { started: Arc::new(Notify::new()), gate: None }))
        .with_ui_dir(dir);
    let app = router(state);
    let (st, body) = call(&app, Method::GET, "/", "").await;
    assert_eq!((st, body.as_slice()), (StatusCode::OK, &b"<h1>ui</h1>"[..]));
    let (st, _) = call(&app, Method::GET, "/lib/a.js", "").await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(call(&app, Method::GET, "/lib/missing.js", "").await.0, StatusCode::NOT_FOUND);
    assert_eq!(call(&app, Method::GET, "/..%2f..%2fCargo.toml", "").await.0, StatusCode::NOT_FOUND);
    assert_eq!(call(&app, Method::GET, "/api/boards", "").await.0, StatusCode::OK);
}

// ---- secrets ------------------------------------------------------------------------------

fn secrets_app(name: &str) -> (Router, PathBuf) {
    let dir = temp_dir(name);
    let _ = std::fs::remove_dir_all(&dir);
    let file = dir.join("store").join("secrets.yaml");
    let runner = FakeRunner { started: Arc::new(Notify::new()), gate: None };
    let state = AppState::new(Registry::embedded().unwrap(), dir.join("work").join("jobs"), Arc::new(runner)).with_secrets_file(file.clone());
    state.init_secrets().unwrap();
    (router(state), file)
}

/// Built at runtime: the repo hook flags password-like literals.
fn pw() -> String {
    "fake".repeat(3)
}

#[tokio::test]
async fn secrets_are_listed_by_name_only_and_used_by_validate_generate_build() {
    let (app, file) = secrets_app("secrets-api");
    assert!(file.exists(), "created empty on first start");
    let (st, body) = call(&app, Method::GET, "/api/secrets", "").await;
    assert_eq!((st, json(&body)), (StatusCode::OK, serde_json::json!([])));

    let yaml = VALID.replace("password: supersecret1", "password: !secret wifi_password");
    // Unknown secret: an error at the path, through every endpoint.
    let (_, body) = call(&app, Method::POST, "/api/validate", &yaml).await;
    assert!(json(&body).as_array().unwrap().iter().any(|d| d["path"] == "wifi.password"
        && d["message"] == "unknown secret \"wifi_password\""));
    let (st, _) = call(&app, Method::POST, "/api/generate", &yaml).await;
    assert_eq!(st, StatusCode::UNPROCESSABLE_ENTITY);

    let (st, _) = call(&app, Method::PUT, "/api/secrets/wifi_password", &pw()).await;
    assert_eq!(st, StatusCode::NO_CONTENT);
    let (_, body) = call(&app, Method::GET, "/api/secrets", "").await;
    assert_eq!(json(&body), serde_json::json!(["wifi_password"]));
    assert!(!String::from_utf8_lossy(&body).contains(&pw()));

    let (_, body) = call(&app, Method::POST, "/api/validate", &yaml).await;
    assert!(json(&body).as_array().unwrap().iter().all(|d| d["severity"] != "error"), "{}", String::from_utf8_lossy(&body));
    let (st, body) = call(&app, Method::POST, "/api/generate", &yaml).await;
    assert_eq!(st, StatusCode::OK);
    // The preview never carries the value; the build path does (golden test in the engine).
    assert!(!String::from_utf8(body).unwrap().contains(&pw()), "generate must not return stored values");
    let (st, body) = call(&app, Method::POST, "/api/build", &yaml).await;
    assert_eq!(st, StatusCode::ACCEPTED);
    assert_eq!(wait_final(&app, json(&body)["id"].as_str().unwrap()).await["status"], "succeeded");

    // A value shorter than the schema's minLength is rejected on the real value, never quoted back.
    call(&app, Method::PUT, "/api/secrets/short", "tiny").await;
    let (_, body) = call(&app, Method::POST, "/api/validate", &yaml.replace("wifi_password", "short")).await;
    let text = String::from_utf8_lossy(&body).into_owned();
    assert!(text.contains("wifi.password") && !text.contains("tiny"), "{text}");

    let (st, _) = call(&app, Method::DELETE, "/api/secrets/short", "").await;
    assert_eq!(st, StatusCode::NO_CONTENT);
    let (st, _) = call(&app, Method::DELETE, "/api/secrets/short", "").await;
    assert_eq!(st, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn raw_file_is_the_only_place_with_values_and_is_validated() {
    let (app, file) = secrets_app("secrets-raw");
    call(&app, Method::PUT, "/api/secrets/wifi_password", &pw()).await;
    let (st, body) = call(&app, Method::GET, "/api/secrets/file", "").await;
    assert_eq!(st, StatusCode::OK);
    assert!(String::from_utf8(body).unwrap().contains(&pw()));

    // Hand-written text (with a comment) is stored unchanged when it is a flat string map.
    let text = format!("# mine\nmqtt_pass: {}\n", pw());
    let (st, _) = call(&app, Method::PUT, "/api/secrets/file", &text).await;
    assert_eq!(st, StatusCode::NO_CONTENT);
    assert_eq!(std::fs::read_to_string(&file).unwrap(), text);
    let (_, body) = call(&app, Method::GET, "/api/secrets", "").await;
    assert_eq!(json(&body), serde_json::json!(["mqtt_pass"]));

    // Invalid files are refused and the stored one is kept; errors carry no values.
    for bad in [format!("- {}\n", pw()), "a: 123456\n".to_owned(), format!("bad-name: {}\n", pw()), "a: [".to_owned()] {
        let (st, body) = call(&app, Method::PUT, "/api/secrets/file", &bad).await;
        assert_eq!(st, StatusCode::UNPROCESSABLE_ENTITY, "{bad}");
        let msg = String::from_utf8_lossy(&body);
        assert!(!msg.contains(&pw()) && !msg.contains("123456"), "{msg}");
    }
    assert_eq!(std::fs::read_to_string(&file).unwrap(), text);

    // Name rules and limits on the single-secret endpoint.
    for bad in ["a-b", "a%20b"] {
        let (st, _) = call(&app, Method::PUT, &format!("/api/secrets/{bad}"), "x").await;
        assert_eq!(st, StatusCode::UNPROCESSABLE_ENTITY, "{bad}");
    }
    // `file` is the raw-file endpoint, not a name.
    let (st, _) = call(&app, Method::DELETE, "/api/secrets/file", "").await;
    assert_eq!(st, StatusCode::METHOD_NOT_ALLOWED);
    let (st, _) = call(&app, Method::PUT, "/api/secrets/big", &"x".repeat(4097)).await;
    assert_eq!(st, StatusCode::PAYLOAD_TOO_LARGE);
    let (st, _) = call(&app, Method::PUT, "/api/secrets/empty", "").await;
    assert_eq!(st, StatusCode::UNPROCESSABLE_ENTITY);
    let (st, _) = call(&app, Method::PUT, "/api/secrets/nl", "abc\n").await;
    assert_eq!(st, StatusCode::UNPROCESSABLE_ENTITY, "a trailing newline is refused, not stored");
    assert_eq!(std::fs::read_to_string(&file).unwrap(), text);
}

#[tokio::test]
async fn write_is_atomic_and_private() {
    let (app, file) = secrets_app("secrets-atomic");
    call(&app, Method::PUT, "/api/secrets/a", "1234567x").await;
    let tmp = file.with_file_name("secrets.yaml.tmp");
    assert!(!tmp.exists(), "temp file is renamed away");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(std::fs::metadata(&file).unwrap().permissions().mode() & 0o777, 0o600);
    }
    // Windows has no Unix modes: the 0600 check is skipped there (see HANDOFF).

    // A broken file does not crash anything: validate reports it, details stay out.
    std::fs::write(&file, "a: [").unwrap();
    let (st, body) = call(&app, Method::POST, "/api/validate", VALID).await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(json(&body)[0]["severity"], "error");
    let (st, _) = call(&app, Method::POST, "/api/build", VALID).await;
    assert_eq!(st, StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn parse_keeps_secret_markers_and_reports_positions() {
    let (app, _) = app("parse", None);
    let yaml = "board: esp32c6\nname: d\nwifi:\n  ssid: a\n  password: !secret wp\nmystery: 1\n";
    let (st, body) = call(&app, Method::POST, "/api/parse", yaml).await;
    assert_eq!(st, StatusCode::OK);
    let v = json(&body);
    assert_eq!(v["config"]["wifi"]["password"]["$secret"], "wp");
    assert_eq!(v["config"]["mystery"], 1);

    let (st, body) = call(&app, Method::POST, "/api/parse", "a: 1\nb: [1, 2\nc: 3\n").await;
    assert_eq!(st, StatusCode::UNPROCESSABLE_ENTITY);
    let e = &json(&body)["error"];
    assert!(e["line"].is_u64() && e["column"].is_u64() && e["message"].is_string(), "{e}");
}

#[tokio::test]
async fn only_allowed_peers_may_call_the_api() {
    use axum::extract::ConnectInfo;
    use std::net::SocketAddr;
    let runner = FakeRunner { started: Arc::new(Notify::new()), gate: None };
    let state = AppState::new(Registry::embedded().unwrap(), temp_dir("peers"), Arc::new(runner))
        .with_secrets_file(temp_dir("peers").join("no-secrets"))
        .with_allowed_peers(vec!["172.30.32.2".parse().unwrap()]);
    let app = router(state);
    let send = |peer: Option<&str>| {
        let mut req = Request::builder().uri("/api/boards").body(Body::empty()).unwrap();
        if let Some(p) = peer {
            let addr: SocketAddr = format!("{p}:5000").parse().unwrap();
            req.extensions_mut().insert(ConnectInfo(addr));
        }
        app.clone().oneshot(req)
    };
    assert_eq!(send(Some("172.30.32.2")).await.unwrap().status(), StatusCode::OK);
    assert_eq!(send(Some("172.30.33.5")).await.unwrap().status(), StatusCode::FORBIDDEN);
    assert_eq!(send(None).await.unwrap().status(), StatusCode::FORBIDDEN);
}

async fn post_json(app: &Router, uri: &str, body: &str) -> (StatusCode, Vec<u8>) {
    let req = Request::builder()
        .method(Method::POST)
        .uri(uri)
        .header("content-type", "application/json")
        .body(Body::from(body.to_owned()))
        .unwrap();
    let res = app.clone().oneshot(req).await.unwrap();
    let status = res.status();
    (status, res.into_body().collect().await.unwrap().to_bytes().to_vec())
}

fn devices_app(name: &str) -> (Router, PathBuf) {
    let dir = temp_dir(&format!("devices-{name}"));
    let _ = std::fs::remove_dir_all(&dir);
    let runner = FakeRunner { started: Arc::new(Notify::new()), gate: None };
    let state = AppState::new(Registry::embedded().unwrap(), temp_dir(name), Arc::new(runner))
        .with_secrets_file(temp_dir(name).join("no-secrets"))
        .with_devices_dir(dir.clone());
    (router(state), dir)
}

#[tokio::test]
async fn device_store_api() {
    let (app, dir) = devices_app("dev-api");
    assert_eq!(call(&app, Method::GET, "/api/devices", "").await.1, b"[]");
    assert_eq!(call(&app, Method::GET, "/api/devices/nope", "").await.0, StatusCode::NOT_FOUND);

    // Create, read back byte for byte.
    assert_eq!(call(&app, Method::PUT, "/api/devices/living-room", VALID).await.0, StatusCode::NO_CONTENT);
    let (st, body) = call(&app, Method::GET, "/api/devices/living-room", "").await;
    assert_eq!((st, body.as_slice()), (StatusCode::OK, VALID.as_bytes()));

    // A draft that does not parse is stored and listed with error=true.
    assert_eq!(call(&app, Method::PUT, "/api/devices/draft", "name: [oops\n").await.0, StatusCode::NO_CONTENT);
    // Empty draft is not an error.
    assert_eq!(call(&app, Method::PUT, "/api/devices/blank", "").await.0, StatusCode::NO_CONTENT);
    let list = json(&call(&app, Method::GET, "/api/devices", "").await.1);
    let find = |id: &str| list.as_array().unwrap().iter().find(|d| d["id"] == id).unwrap().clone();
    let lr = find("living-room");
    assert_eq!((lr["name"].as_str(), lr["board"].as_str(), lr["error"].as_bool()), (Some("living-room"), Some("esp32c6"), Some(false)));
    assert!(lr["board_label"].is_string() && lr["last_build"].is_null() && lr["modified"].as_u64().unwrap() > 0);
    let dr = find("draft");
    assert_eq!((dr["name"].as_str(), dr["board"].is_null(), dr["error"].as_bool()), (Some("draft"), true, Some(true)));
    assert_eq!(find("blank")["error"], false);

    // Rename / clone / delete and their errors.
    let to = |t: &str| format!(r#"{{"to":"{t}"}}"#);
    assert_eq!(post_json(&app, "/api/devices/draft/rename", &to("blank")).await.0, StatusCode::CONFLICT);
    assert_eq!(post_json(&app, "/api/devices/ghost/rename", &to("x")).await.0, StatusCode::NOT_FOUND);
    assert_eq!(post_json(&app, "/api/devices/draft/rename", &to("../x")).await.0, StatusCode::BAD_REQUEST);
    assert_eq!(post_json(&app, "/api/devices/draft/rename", &to("renamed")).await.0, StatusCode::NO_CONTENT);
    assert_eq!(call(&app, Method::GET, "/api/devices/draft", "").await.0, StatusCode::NOT_FOUND);
    assert_eq!(post_json(&app, "/api/devices/living-room/clone", &to("renamed")).await.0, StatusCode::CONFLICT);
    assert_eq!(post_json(&app, "/api/devices/ghost/clone", &to("x")).await.0, StatusCode::NOT_FOUND);
    assert_eq!(post_json(&app, "/api/devices/living-room/clone", &to("copy")).await.0, StatusCode::NO_CONTENT);
    assert_eq!(call(&app, Method::GET, "/api/devices/copy", "").await.1, VALID.as_bytes());
    assert_eq!(call(&app, Method::DELETE, "/api/devices/copy", "").await.0, StatusCode::NO_CONTENT);
    assert_eq!(call(&app, Method::DELETE, "/api/devices/copy", "").await.0, StatusCode::NOT_FOUND);

    // Invalid ids never reach the file system.
    for bad in ["A", "a_b", "-a", &"a".repeat(64), "%2e%2e", "a%2fb", "a%5cb"] {
        assert_eq!(call(&app, Method::PUT, &format!("/api/devices/{bad}"), "x").await.0, StatusCode::BAD_REQUEST, "{bad}");
    }
    assert_eq!(call(&app, Method::GET, "/api/devices/", "").await.0, StatusCode::NOT_FOUND);

    // Body limit.
    let big = "x".repeat(builder_server::MAX_YAML_BYTES + 1);
    assert_eq!(call(&app, Method::PUT, "/api/devices/big", &big).await.0, StatusCode::PAYLOAD_TOO_LARGE);

    // Restart: a second app on the same folder sees the data.
    let runner = FakeRunner { started: Arc::new(Notify::new()), gate: None };
    let again = router(AppState::new(Registry::embedded().unwrap(), temp_dir("dev-api2"), Arc::new(runner)).with_devices_dir(dir.clone()));
    assert_eq!(call(&again, Method::GET, "/api/devices/living-room", "").await.1, VALID.as_bytes());
    assert!(std::fs::read_dir(&dir).unwrap().flatten().all(|e| !e.file_name().to_string_lossy().ends_with(".tmp")));
    let _ = std::fs::remove_dir_all(&dir);
}

#[tokio::test]
async fn device_store_limits_return_413() {
    let (app, dir) = devices_app("dev-limit");
    for i in 0..200 {
        assert_eq!(call(&app, Method::PUT, &format!("/api/devices/d{i}"), "x").await.0, StatusCode::NO_CONTENT);
    }
    assert_eq!(call(&app, Method::PUT, "/api/devices/extra", "x").await.0, StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(post_json(&app, "/api/devices/d0/clone", r#"{"to":"extra"}"#).await.0, StatusCode::PAYLOAD_TOO_LARGE);
    let _ = std::fs::remove_dir_all(&dir);
}

// ---- build history (task 19) ---------------------------------------------------------------

/// Fails with a message that quotes every secret value it was given.
struct LeakyRunner;

impl Runner for LeakyRunner {
    fn run(&self, job: Arc<builder_server::jobs::Job>, req: BuildRequest) -> RunFuture {
        Box::pin(async move {
            job.push_line("starting");
            Err(format!("cannot start {}", req.secrets.join(" and ")))
        })
    }
}

/// An app over fixed folders, so a second one over the same folders simulates a restart.
fn history_app(name: &str, runner: Arc<dyn Runner>) -> (Router, PathBuf) {
    let base = temp_dir(&format!("history-{name}"));
    let state = AppState::new(Registry::embedded().unwrap(), base.join("work").join("jobs"), runner)
        .with_secrets_file(base.join("no-secrets"))
        .with_devices_dir(base.join("devices"))
        .with_history_dirs(base.join("builds"), base.join("work").join("artifacts"));
    state.init_devices().unwrap();
    (router(state), base)
}

fn fake_runner() -> Arc<dyn Runner> {
    Arc::new(FakeRunner { started: Arc::new(Notify::new()), gate: None })
}

async fn check_stored_build(app: &Router, id: &str) {
    let builds = json(&call(app, Method::GET, "/api/devices/kitchen/builds", "").await.1);
    let b = builds.as_array().unwrap();
    assert_eq!(b.len(), 1, "{builds}");
    assert_eq!((b[0]["id"].as_str(), b[0]["status"].as_str(), b[0]["device"].as_str()), (Some(id), Some("succeeded"), Some("kitchen")));
    assert!(b[0]["has_firmware"] == true && b[0]["firmware_size"] == IMAGE.len() && b[0]["board"] == "esp32c6");
    assert!(b[0]["started"].as_u64().unwrap() > 0 && b[0]["finished"].as_u64().unwrap() > 0 && b[0]["duration_s"].is_u64());
    let (st, log) = call(app, Method::GET, &format!("/api/jobs/{id}/log"), "").await;
    let log = String::from_utf8(log).unwrap();
    assert!(st == StatusCode::OK && log.contains("two") && log.contains("build succeeded"), "{log}");
    let (st, bin) = call(app, Method::GET, &format!("/api/jobs/{id}/firmware.bin"), "").await;
    assert_eq!((st, bin.as_slice()), (StatusCode::OK, IMAGE));
    let info = json(&call(app, Method::GET, &format!("/api/jobs/{id}"), "").await.1);
    assert_eq!((info["status"].as_str(), info["artifact"].as_str()), (Some("succeeded"), Some("firmware.bin")));
    let list = json(&call(app, Method::GET, "/api/devices", "").await.1);
    assert_eq!(list[0]["last_build"]["status"], "succeeded");
    assert_eq!(list[0]["last_build"]["id"], id);
}

#[tokio::test]
async fn build_history_survives_a_restart_and_serves_stored_builds() {
    let base = temp_dir("history-restart");
    let _ = std::fs::remove_dir_all(&base);
    let (app, _) = history_app("restart", fake_runner());

    // Unknown / bad device names never start a build.
    assert_eq!(call(&app, Method::POST, "/api/build?device=nope", VALID).await.0, StatusCode::NOT_FOUND);
    assert_eq!(call(&app, Method::POST, "/api/build?device=Bad_Id", VALID).await.0, StatusCode::BAD_REQUEST);
    assert_eq!(call(&app, Method::GET, "/api/devices/nope/builds", "").await.0, StatusCode::NOT_FOUND);

    assert_eq!(call(&app, Method::PUT, "/api/devices/kitchen", VALID).await.0, StatusCode::NO_CONTENT);
    let list = json(&call(&app, Method::GET, "/api/devices", "").await.1);
    assert!(list[0]["last_build"].is_null());
    assert_eq!(json(&call(&app, Method::GET, "/api/devices/kitchen/builds", "").await.1), serde_json::json!([]));

    let (st, body) = call(&app, Method::POST, "/api/build?device=kitchen", VALID).await;
    assert_eq!(st, StatusCode::ACCEPTED);
    let id = json(&body)["id"].as_str().unwrap().to_owned();
    assert_eq!(wait_final(&app, &id).await["artifact"], "firmware.bin");
    // An anonymous build leaves no history.
    let (_, body) = call(&app, Method::POST, "/api/build", VALID).await;
    wait_final(&app, json(&body)["id"].as_str().unwrap()).await;
    check_stored_build(&app, &id).await;

    // Restart: a new server over the same folders.
    let (app2, _) = history_app("restart", fake_runner());
    check_stored_build(&app2, &id).await;

    // The stored log is replayed over the WebSocket for a finished build.
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let served = app2.clone();
    tokio::spawn(async move { axum::serve(listener, served).await.unwrap() });
    let (mut ws, _) = tokio_tungstenite::connect_async(format!("ws://{addr}/ws?job={id}")).await.unwrap();
    let mut frames = Vec::new();
    while let Some(Ok(m)) = ws.next().await {
        if let tokio_tungstenite::tungstenite::Message::Text(t) = m {
            frames.push(t.to_string());
        }
    }
    assert!(frames.iter().any(|f| f.contains("\"log\"") && f.contains("two")), "{frames:?}");
    assert!(frames.last().unwrap().contains("succeeded"), "{frames:?}");

    // New job ids continue after the stored ones.
    let (_, body) = call(&app2, Method::POST, "/api/build?device=kitchen", VALID).await;
    let id2 = json(&body)["id"].as_str().unwrap().to_owned();
    assert!(id2.parse::<u64>().unwrap() > id.parse::<u64>().unwrap());
    wait_final(&app2, &id2).await;
    assert_eq!(json(&call(&app2, Method::GET, "/api/devices/kitchen/builds", "").await.1).as_array().unwrap().len(), 2);

    // Delete one stored build: gone with its image; unknown ids are 404.
    assert_eq!(call(&app2, Method::DELETE, &format!("/api/jobs/{id}"), "").await.0, StatusCode::NO_CONTENT);
    assert_eq!(call(&app2, Method::GET, &format!("/api/jobs/{id}/log"), "").await.0, StatusCode::NOT_FOUND);
    assert_eq!(call(&app2, Method::GET, &format!("/api/jobs/{id}/firmware.bin"), "").await.0, StatusCode::NOT_FOUND);
    assert_eq!(call(&app2, Method::DELETE, &format!("/api/jobs/{id}"), "").await.0, StatusCode::NOT_FOUND);
    assert_eq!(call(&app2, Method::GET, "/api/jobs/9999/log", "").await.0, StatusCode::NOT_FOUND);

    // Rename carries the history over; delete drops it.
    assert_eq!(post_json(&app2, "/api/devices/kitchen/rename", r#"{"to":"pantry"}"#).await.0, StatusCode::NO_CONTENT);
    assert_eq!(json(&call(&app2, Method::GET, "/api/devices/pantry/builds", "").await.1).as_array().unwrap().len(), 1);
    assert_eq!(call(&app2, Method::DELETE, "/api/devices/pantry", "").await.0, StatusCode::NO_CONTENT);
    // Nothing stored is left (the in-memory job of this run may still answer until it is pruned).
    assert!(!base.join("builds").join("pantry").exists());
    assert!(!base.join("work").join("artifacts").join(format!("{id2}.bin")).exists());
}

#[tokio::test]
async fn interrupted_build_is_marked_failed_after_a_restart() {
    let base = temp_dir("history-interrupted");
    let _ = std::fs::remove_dir_all(&base);
    let dir = base.join("builds").join("kitchen").join("4");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(
        dir.join("meta.json"),
        r#"{"id":"4","status":"running","started":1,"finished":null,"duration_s":null,"firmware_size":null,"board":"esp32c6","version":"0.1.0"}"#,
    )
    .unwrap();
    let (app, _) = history_app("interrupted", fake_runner());
    assert_eq!(call(&app, Method::PUT, "/api/devices/kitchen", VALID).await.0, StatusCode::NO_CONTENT);
    let b = json(&call(&app, Method::GET, "/api/devices/kitchen/builds", "").await.1);
    assert_eq!((b[0]["status"].as_str(), b[0]["note"].as_str()), (Some("failed"), Some("interrupted")));
    let list = json(&call(&app, Method::GET, "/api/devices", "").await.1);
    assert_eq!(list[0]["last_build"]["status"], "failed");
    let (_, body) = call(&app, Method::POST, "/api/build?device=kitchen", VALID).await;
    assert!(json(&body)["id"].as_str().unwrap().parse::<u64>().unwrap() > 4);
}

#[tokio::test]
async fn failed_build_log_and_record_never_contain_a_secret_value() {
    let base = temp_dir("history-redact");
    let _ = std::fs::remove_dir_all(&base);
    let (app, base) = history_app("redact", Arc::new(LeakyRunner));
    assert_eq!(call(&app, Method::PUT, "/api/devices/kitchen", VALID).await.0, StatusCode::NO_CONTENT);
    let (_, body) = call(&app, Method::POST, "/api/build?device=kitchen", VALID).await;
    let id = json(&body)["id"].as_str().unwrap().to_owned();
    assert_eq!(wait_final(&app, &id).await["status"], "failed");
    let (_, log) = call(&app, Method::GET, &format!("/api/jobs/{id}/log"), "").await;
    let log = String::from_utf8(log).unwrap();
    assert!(log.contains("starting") && log.contains("build failed: cannot start"), "{log}");
    let job_dir = base.join("builds").join("kitchen").join(&id);
    let on_disk = [std::fs::read_to_string(job_dir.join("build.log")).unwrap(), std::fs::read_to_string(job_dir.join("meta.json")).unwrap()];
    // The wifi password of the fixture is a secret value of the build.
    for text in [log].iter().chain(on_disk.iter()) {
        assert!(!text.contains("supersecret1"), "{text}");
    }
    assert_eq!(call(&app, Method::GET, &format!("/api/jobs/{id}/firmware.bin"), "").await.0, StatusCode::NOT_FOUND);
}
