//! builder-server: REST API, `/ws` build-log stream and firmware download on top of builder-engine.
//!
//! WebSocket protocol (`GET /ws?job=<id>`): every frame is a JSON text frame,
//! `{"type":"log","line":"..."}` or `{"type":"status","status":"queued|running|succeeded|failed"}`.
//! A subscriber first gets the buffered lines, then the current status, then live events; the
//! socket is closed after a final status (`succeeded` / `failed`).

pub mod devices;
pub mod history;
pub mod jobs;
pub mod runner;
pub mod secrets;
pub mod static_files;

use std::net::{IpAddr, SocketAddr};
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Duration;

use axum::Json;
use axum::Router;
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{ConnectInfo, DefaultBodyLimit, Path, Query, Request, State};
use axum::http::{StatusCode, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post, put};
use builder_engine::{
    Diagnostic, EngineError, Registry, Secrets, Severity, build, generate, load_and_validate_with, parse_marked, validate_str_with,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::sync::broadcast::error::RecvError;

use crate::devices::{DeviceStore, StoreError};
use crate::history::History;
use crate::jobs::{Event, Job, Jobs, Status};
use crate::runner::{BuildRequest, Runner};
use crate::secrets::SecretStore;

/// YAML bodies larger than this are rejected (HTTP 413).
pub const MAX_YAML_BYTES: usize = 256 * 1024;
/// A build running longer than this is killed and marked failed.
pub const BUILD_TIMEOUT: Duration = Duration::from_secs(30 * 60);

#[derive(Clone)]
pub struct AppState {
    registry: Arc<Registry>,
    jobs: Arc<Jobs>,
    history: Arc<History>,
    runner: Arc<dyn Runner>,
    ui_dir: Arc<PathBuf>,
    web_dir: Arc<PathBuf>,
    version: Arc<str>,
    secrets: Arc<SecretStore>,
    devices: Arc<DeviceStore>,
    /// When set, only these peer addresses may call the server (the Supervisor / ingress proxy).
    allowed_peers: Option<Arc<Vec<IpAddr>>>,
}

impl AppState {
    pub fn new(registry: Registry, jobs_dir: PathBuf, runner: Arc<dyn Runner>) -> Self {
        let jobs = Arc::new(Jobs::new(jobs_dir.clone()));
        // Default: next to the jobs folder; the real server sets `BUILDER_BUILDS_DIR` / `BUILDER_ARTIFACTS_DIR`.
        let history = Arc::new(History::new(jobs_dir.with_file_name("builds"), jobs_dir.with_file_name("artifacts")));
        jobs.continue_after(history.recover());
        AppState {
            registry: Arc::new(registry),
            jobs,
            history,
            runner,
            ui_dir: Arc::new(PathBuf::from("ui")),
            web_dir: Arc::new(PathBuf::from("web/dist")),
            version: Arc::from(env!("CARGO_PKG_VERSION")),
            // Default: next to the jobs folder; the real server sets `BUILDER_SECRETS_FILE` explicitly.
            secrets: Arc::new(SecretStore::new(jobs_dir.with_file_name("secrets.yaml"))),
            // Default: next to the jobs folder; the real server sets `BUILDER_DEVICES_DIR` explicitly.
            devices: Arc::new(DeviceStore::new(jobs_dir.with_file_name("devices"))),
            allowed_peers: None,
        }
    }

    /// Accept requests only from these peer addresses (HTTP 403 otherwise). Needs the server to be started with
    /// `into_make_service_with_connect_info::<SocketAddr>()`; without peer info the request is refused.
    #[must_use]
    pub fn with_allowed_peers(mut self, peers: Vec<IpAddr>) -> Self {
        self.allowed_peers = Some(Arc::new(peers));
        self
    }

    /// Secrets file used for `!secret` (created empty when missing).
    #[must_use]
    pub fn with_secrets_file(mut self, path: PathBuf) -> Self {
        self.secrets = Arc::new(SecretStore::new(path));
        self
    }

    /// Folders of the build history: `builds` (logs and records, small, in backups) and `artifacts`
    /// (firmware images, large, outside backups). Stored job ids continue after the highest one found.
    #[must_use]
    pub fn with_history_dirs(mut self, builds: PathBuf, artifacts: PathBuf) -> Self {
        self.history = Arc::new(History::new(builds, artifacts));
        self.jobs.continue_after(self.history.recover());
        self
    }

    /// Retention limits of the build history (builds kept per device, cap of all stored images in bytes).
    #[must_use]
    pub fn with_history_limits(mut self, keep: usize, max_artifact_bytes: u64) -> Self {
        let h = Arc::try_unwrap(self.history).unwrap_or_else(|_| unreachable!("history is not shared yet"));
        self.history = Arc::new(h.with_limits(keep, max_artifact_bytes));
        self
    }

    /// Folder with the saved devices (`<id>.yaml` files).
    #[must_use]
    pub fn with_devices_dir(mut self, dir: PathBuf) -> Self {
        self.devices = Arc::new(DeviceStore::new(dir));
        self
    }

    /// Create the devices folder if it does not exist yet.
    pub fn init_devices(&self) -> Result<(), String> {
        self.devices.ensure_exists().map_err(|e| match e {
            StoreError::Io(m) => m,
            other => format!("{other:?}"),
        })
    }

    /// Create the secrets file if it does not exist yet.
    pub fn init_secrets(&self) -> Result<(), String> {
        self.secrets.ensure_exists()
    }

    /// Folder the web UI is served from (default `ui`).
    #[must_use]
    pub fn with_ui_dir(mut self, dir: PathBuf) -> Self {
        self.ui_dir = Arc::new(dir);
        self
    }

    /// Folder the new (Angular) web UI is served from at `/new/` (default `web/dist`).
    #[must_use]
    pub fn with_web_dir(mut self, dir: PathBuf) -> Self {
        self.web_dir = Arc::new(dir);
        self
    }

    /// Add-on version shown by the About dialog (default: the crate version).
    #[must_use]
    pub fn with_version(mut self, version: &str) -> Self {
        self.version = Arc::from(version);
        self
    }
}

pub fn router(state: AppState) -> Router {
    Router::new()
        .route("/api/info", get(app_info))
        .route("/api/boards", get(boards))
        .route("/api/components", get(components))
        .route("/api/secrets", get(secret_names))
        .route("/api/secrets/file", get(secrets_raw).put(secrets_put_raw))
        .route("/api/secrets/{name}", put(secret_put).delete(secret_delete))
        .route("/api/devices", get(devices_list))
        .route("/api/devices/{id}", get(device_get).put(device_put).delete(device_delete))
        .route("/api/devices/{id}/rename", post(device_rename))
        .route("/api/devices/{id}/clone", post(device_clone))
        .route("/api/validate", post(validate_cfg))
        .route("/api/parse", post(parse_cfg))
        .route("/api/generate", post(generate_cfg))
        .route("/api/build", post(start_build))
        .route("/api/devices/{id}/builds", get(device_builds))
        .route("/api/jobs/{id}", get(job_status).delete(job_delete))
        .route("/api/jobs/{id}/log", get(job_log))
        .route("/api/jobs/{id}/firmware.bin", get(job_firmware))
        .route("/ws", get(ws))
        .fallback(get(static_files::serve))
        .layer(DefaultBodyLimit::max(MAX_YAML_BYTES))
        .layer(middleware::from_fn_with_state(state.clone(), peer_guard))
        .with_state(state)
}

/// Hardening (task 14, H2): the API has no login of its own, so on the add-on network only the Supervisor
/// (ingress proxy and watchdog) may talk to it; other containers get 403 and cannot read the secrets.
static REFUSED_LOGGED: AtomicUsize = AtomicUsize::new(0);

async fn peer_guard(State(s): State<AppState>, req: Request, next: Next) -> Response {
    if let Some(allowed) = &s.allowed_peers {
        let peer = req
            .extensions()
            .get::<ConnectInfo<SocketAddr>>()
            .map(|c| c.0.ip());
        // `to_canonical`: a dual-stack socket reports the Supervisor as `::ffff:172.30.32.2`.
        if !peer.is_some_and(|ip| allowed.contains(&ip.to_canonical())) {
            // Name the refused address (first few only) so a wrong `BUILDER_ALLOWED_PEERS` is diagnosable.
            if REFUSED_LOGGED.fetch_add(1, Ordering::Relaxed) < 20 {
                eprintln!("refused a request from {}", peer.map_or_else(|| "an unknown peer".to_owned(), |ip| ip.to_string()));
            }
            return error(StatusCode::FORBIDDEN, "only the Home Assistant ingress may use this API");
        }
    }
    next.run(req).await
}

async fn app_info(State(s): State<AppState>) -> Json<Value> {
    Json(json!({ "name": "ESP-RS Builder", "version": &*s.version }))
}

async fn boards(State(s): State<AppState>) -> Json<Vec<Value>> {
    Json(s.registry.boards.values().map(|b| b.raw.clone()).collect())
}

async fn components(State(s): State<AppState>) -> Json<Vec<Value>> {
    Json(s.registry.components.values().map(|c| c.raw.clone()).collect())
}

fn yaml_diag(e: &EngineError) -> Vec<Diagnostic> {
    vec![Diagnostic {
        severity: Severity::Error,
        path: String::new(),
        message: e.to_string(),
    }]
}

fn secrets_diag() -> Vec<Diagnostic> {
    vec![Diagnostic {
        severity: Severity::Error,
        path: String::new(),
        message: "the secrets file is unreadable or invalid; fix it in the secrets editor".into(),
    }]
}

/// The stored secrets, or the diagnostic to return when the file is broken (details stay out of it).
fn stored_secrets(s: &AppState) -> Result<Secrets, Vec<Diagnostic>> {
    s.secrets.load().map_err(|_| secrets_diag())
}

/// Parse + validate; `Err` carries every diagnostic (warnings included).
fn check(s: &AppState, text: &str) -> Result<builder_engine::DeviceModel, Vec<Diagnostic>> {
    let secrets = stored_secrets(s)?;
    let report = validate_str_with(&s.registry, text, &secrets).map_err(|e| yaml_diag(&e))?;
    if report.has_errors() {
        return Err(report.diagnostics);
    }
    load_and_validate_with(&s.registry, text, &secrets).map_err(|r| r.diagnostics)
}

fn invalid(diags: Vec<Diagnostic>) -> Response {
    (StatusCode::UNPROCESSABLE_ENTITY, Json(diags)).into_response()
}

fn error(status: StatusCode, message: &str) -> Response {
    (status, Json(json!({ "error": message }))).into_response()
}

async fn validate_cfg(State(s): State<AppState>, body: String) -> Json<Vec<Diagnostic>> {
    let secrets = match stored_secrets(&s) {
        Ok(x) => x,
        Err(d) => return Json(d),
    };
    Json(match validate_str_with(&s.registry, &body, &secrets) {
        Ok(report) => report.diagnostics,
        Err(e) => yaml_diag(&e),
    })
}

/// YAML text -> config JSON for the editor. `!secret name` stays `{"$secret":"name"}`; nothing is resolved,
/// so no stored value is read or returned. 200 `{"config": ...}` or 422 `{"error": {message, line, column}}`.
async fn parse_cfg(body: String) -> Response {
    match parse_marked(&body) {
        Ok(config) => Json(json!({ "config": config })).into_response(),
        Err(e) => (StatusCode::UNPROCESSABLE_ENTITY, Json(json!({ "error": e }))).into_response(),
    }
}

async fn generate_cfg(State(s): State<AppState>, body: String) -> Response {
    let model = match check(&s, &body) {
        Ok(m) => m,
        Err(d) => return invalid(d),
    };
    // Preview only: stored secret values never leave through this endpoint (the build uses the real model).
    match generate(&model.masked(), &s.registry) {
        Ok(src) => ([(header::CONTENT_TYPE, "text/plain; charset=utf-8")], src).into_response(),
        Err(e) => error(StatusCode::INTERNAL_SERVER_ERROR, &e.to_string()),
    }
}

#[derive(Serialize)]
struct JobInfo {
    id: String,
    status: Status,
    artifact: Option<&'static str>,
}

fn info(job: &Job) -> JobInfo {
    JobInfo {
        id: job.id.clone(),
        status: job.status(),
        artifact: job.artifact().map(|_| "firmware.bin"),
    }
}

#[derive(Deserialize)]
struct BuildQuery {
    /// Saved device the build belongs to; its history keeps the log and the image.
    device: Option<String>,
}

async fn start_build(State(s): State<AppState>, Query(q): Query<BuildQuery>, body: String) -> Response {
    if let Some(d) = &q.device {
        if !devices::valid_id(d) {
            return store_error(StoreError::BadId);
        }
        if let Err(e) = s.devices.read(d) {
            return store_error(e);
        }
    }
    let model = match check(&s, &body) {
        Ok(m) => m,
        Err(d) => return invalid(d),
    };
    let Some(board) = s.registry.boards.get(&model.board).cloned() else {
        return error(StatusCode::UNPROCESSABLE_ENTITY, "unknown board");
    };
    let generated = match generate(&model, &s.registry) {
        Ok(g) => g,
        Err(e) => return error(StatusCode::INTERNAL_SERVER_ERROR, &e.to_string()),
    };
    let secrets = build::secrets(&model, &s.registry);
    let Some(job) = s.jobs.start_for(q.device.clone()) else {
        return error(StatusCode::CONFLICT, "a build is already running");
    };
    let id = job.id.clone();
    if let Some(d) = &job.device {
        if let Err(e) = s.history.begin(d, &id, &model.board, &s.version) {
            eprintln!("warning: build history: {e}");
        }
    }
    let redact_secrets = secrets.clone();
    let req = BuildRequest { board, generated, secrets };
    let (jobs, runner, history) = (s.jobs.clone(), s.runner.clone(), s.history.clone());
    tokio::spawn(async move {
        job.set_status(Status::Running);
        let run = runner.run(job.clone(), req);
        let result = match tokio::time::timeout(BUILD_TIMEOUT, run).await {
            Ok(Ok(artifact)) => {
                job.push_line("build succeeded");
                Ok(artifact)
            }
            // The message may quote a command line: same redaction as the streamed output.
            Ok(Err(msg)) => Err(build::redact(&format!("build failed: {msg}"), &redact_secrets)),
            Err(_) => Err("build failed: timed out".to_owned()),
        };
        // Store the log (and the image) before the final status goes out, so a client that sees "succeeded"
        // can already fetch the stored firmware.
        let (status, mut artifact) = match result {
            Ok(a) => (Status::Succeeded, Some(a)),
            Err(msg) => {
                job.push_line(&msg);
                (Status::Failed, None)
            }
        };
        if let Some(device) = job.device.clone() {
            let (lines, image, id) = (job.lines(), artifact.clone(), job.id.clone());
            let stored = tokio::task::spawn_blocking(move || history.finish(&device, &id, status, &lines, image.as_deref())).await;
            match stored {
                Ok(Ok(Some(kept))) => artifact = Some(kept),
                Ok(Ok(None)) => {}
                Ok(Err(e)) => eprintln!("warning: build history: {e}"),
                Err(e) => eprintln!("warning: build history: {e}"),
            }
        }
        match (status, artifact) {
            (Status::Succeeded, Some(a)) => job.finish_ok(a),
            _ => job.set_status(Status::Failed),
        }
        jobs.release();
    });
    (StatusCode::ACCEPTED, Json(json!({ "id": id }))).into_response()
}

async fn job_status(State(s): State<AppState>, Path(id): Path<String>) -> Response {
    if let Some(job) = s.jobs.get(&id) {
        return Json(info(&job)).into_response();
    }
    match s.history.find(&id) {
        Some(b) => Json(JobInfo {
            id: b.meta.id,
            status: b.meta.status,
            artifact: b.has_firmware.then_some("firmware.bin"),
        })
        .into_response(),
        None => error(StatusCode::NOT_FOUND, "no such job"),
    }
}

fn text_no_store(text: String) -> Response {
    ([(header::CONTENT_TYPE, "text/plain; charset=utf-8"), (header::CACHE_CONTROL, "no-store")], text).into_response()
}

async fn job_log(State(s): State<AppState>, Path(id): Path<String>) -> Response {
    if let Some(job) = s.jobs.get(&id) {
        let mut log = job.lines().join("\n");
        log.push('\n');
        return text_no_store(log);
    }
    match s.history.log(&id) {
        Some(log) => text_no_store(log),
        None => error(StatusCode::NOT_FOUND, "no such job"),
    }
}

async fn job_delete(State(s): State<AppState>, Path(id): Path<String>) -> Response {
    if s.jobs.get(&id).is_some_and(|j| !j.status().is_final()) {
        return error(StatusCode::CONFLICT, "the build is still running");
    }
    let live = s.jobs.remove(&id);
    let stored = s.history.delete(&id);
    if live || stored {
        StatusCode::NO_CONTENT.into_response()
    } else {
        error(StatusCode::NOT_FOUND, "no such job")
    }
}

async fn job_firmware(State(s): State<AppState>, Path(id): Path<String>) -> Response {
    let live = s.jobs.get(&id);
    let path = match &live {
        Some(job) => job.artifact(),
        None => s.history.firmware(&id),
    };
    let Some(path) = path else {
        if live.is_none() && s.history.find(&id).is_none() {
            return error(StatusCode::NOT_FOUND, "no such job");
        }
        return error(StatusCode::NOT_FOUND, "job has no firmware image");
    };
    match tokio::fs::read(&path).await {
        Ok(bytes) => (
            [
                (header::CONTENT_TYPE, "application/octet-stream"),
                (header::CONTENT_DISPOSITION, "attachment; filename=\"firmware.bin\""),
            ],
            bytes,
        )
            .into_response(),
        Err(_) => error(StatusCode::NOT_FOUND, "firmware image is gone"),
    }
}

async fn device_builds(State(s): State<AppState>, Path(id): Path<String>) -> Response {
    if let Err(e) = s.devices.read(&id) {
        return store_error(e);
    }
    Json(s.history.list(&id)).into_response()
}

#[derive(Deserialize)]
struct WsQuery {
    job: String,
}

async fn ws(State(s): State<AppState>, Query(q): Query<WsQuery>, upgrade: WebSocketUpgrade) -> Response {
    if let Some(job) = s.jobs.get(&q.job) {
        return upgrade.on_upgrade(move |socket| stream_job(socket, job));
    }
    // A finished build of a saved device: replay the stored log, then the final status.
    match s.history.find(&q.job) {
        Some(b) => {
            let log = s.history.log(&q.job).unwrap_or_default();
            let lines: Vec<String> = log.lines().map(str::to_owned).collect();
            upgrade.on_upgrade(move |socket| replay_stored(socket, lines, b.meta.status))
        }
        None => error(StatusCode::NOT_FOUND, "no such job"),
    }
}

fn frame(value: Value) -> Message {
    Message::text(value.to_string())
}

fn line_frame(line: &str) -> Message {
    frame(json!({ "type": "log", "line": line }))
}

fn status_frame(status: Status) -> Message {
    frame(json!({ "type": "status", "status": status }))
}

async fn replay_stored(mut socket: WebSocket, lines: Vec<String>, status: Status) {
    for line in &lines {
        if socket.send(line_frame(line)).await.is_err() {
            return;
        }
    }
    let _ = socket.send(status_frame(status)).await;
    let _ = socket.send(Message::Close(None)).await;
}

async fn stream_job(mut socket: WebSocket, job: Arc<Job>) {
    let mut sub = job.subscribe();
    for line in &sub.lines {
        if socket.send(line_frame(line)).await.is_err() {
            return;
        }
    }
    if socket.send(status_frame(sub.status)).await.is_err() || sub.status.is_final() {
        let _ = socket.send(Message::Close(None)).await;
        return;
    }
    loop {
        tokio::select! {
            ev = sub.rx.recv() => match ev {
                Ok(Event::Line(l)) => {
                    if socket.send(line_frame(&l)).await.is_err() {
                        return;
                    }
                }
                Ok(Event::Status(st)) => {
                    if socket.send(status_frame(st)).await.is_err() {
                        return;
                    }
                    if st.is_final() {
                        break;
                    }
                }
                Err(RecvError::Lagged(n)) => {
                    if socket.send(line_frame(&format!("... {n} lines skipped"))).await.is_err() {
                        return;
                    }
                }
                Err(RecvError::Closed) => break,
            },
            // Client went away (or sent something): stop streaming.
            msg = socket.recv() => match msg {
                None | Some(Err(_)) | Some(Ok(Message::Close(_))) => return,
                Some(Ok(_)) => {}
            },
        }
    }
    let _ = socket.send(Message::Close(None)).await;
}

// ---- secrets -------------------------------------------------------------------------------
// The raw-file endpoints are the only ones that return values; they are reachable only through the
// add-on ingress / hassio network (see README).

fn secret_error(message: String) -> Response {
    // Messages from the store name keys and paths, never values.
    error(StatusCode::UNPROCESSABLE_ENTITY, &message)
}

async fn secret_names(State(s): State<AppState>) -> Response {
    match s.secrets.load() {
        Ok(all) => Json(all.names()).into_response(),
        Err(m) => secret_error(m),
    }
}

async fn secret_put(State(s): State<AppState>, Path(name): Path<String>, body: String) -> Response {
    if body.len() > builder_engine::secrets::MAX_VALUE_BYTES {
        return error(StatusCode::PAYLOAD_TOO_LARGE, "secret value is larger than 4 KiB");
    }
    match s.secrets.put(&name, body) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(m) => secret_error(m),
    }
}

async fn secret_delete(State(s): State<AppState>, Path(name): Path<String>) -> Response {
    match s.secrets.delete(&name) {
        Ok(true) => StatusCode::NO_CONTENT.into_response(),
        Ok(false) => error(StatusCode::NOT_FOUND, "no such secret"),
        Err(m) => secret_error(m),
    }
}

async fn secrets_raw(State(s): State<AppState>) -> Response {
    match s.secrets.raw() {
        Ok(text) => (
            [(header::CONTENT_TYPE, "text/plain; charset=utf-8"), (header::CACHE_CONTROL, "no-store")],
            text,
        )
            .into_response(),
        Err(m) => secret_error(m),
    }
}

async fn secrets_put_raw(State(s): State<AppState>, body: String) -> Response {
    match s.secrets.put_raw(&body) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(m) => secret_error(m),
    }
}

// ---- saved devices -------------------------------------------------------------------------

fn store_error(e: StoreError) -> Response {
    match e {
        StoreError::BadId => error(StatusCode::BAD_REQUEST, "a device id is 1-63 characters: a-z, 0-9 and '-', not starting with '-'"),
        StoreError::NotFound => error(StatusCode::NOT_FOUND, "no such device"),
        StoreError::Exists => error(StatusCode::CONFLICT, "a device with that id already exists"),
        StoreError::Full(m) => error(StatusCode::PAYLOAD_TOO_LARGE, m),
        StoreError::Io(m) => error(StatusCode::INTERNAL_SERVER_ERROR, &m),
    }
}

#[derive(Serialize)]
struct DeviceInfo {
    id: String,
    /// The `name:` of the YAML, or the id when it is missing, not a plain string or the file does not parse.
    name: String,
    board: Option<String>,
    /// Label of the known board schema named by `board`.
    board_label: Option<String>,
    /// Filled by the build history (task 19): `{status, finished}`.
    last_build: Option<Value>,
    /// Milliseconds since the Unix epoch.
    modified: u64,
    error: bool,
}

/// Name and board are read leniently: a draft that does not parse is still listed.
fn device_info(s: &AppState, e: devices::Entry) -> DeviceInfo {
    let parsed = e.text.as_deref().map(parse_marked);
    let config = match &parsed {
        Some(Ok(v)) => v.as_object(),
        _ => None,
    };
    // An empty file is a blank draft, not an error.
    let blank = matches!(&parsed, Some(Ok(Value::Null)));
    let text_of = |k: &str| config.and_then(|c| c.get(k)).and_then(Value::as_str).filter(|v| !v.is_empty()).map(str::to_owned);
    let board = text_of("board");
    let board_label = board
        .as_deref()
        .and_then(|b| s.registry.boards.get(b))
        .map(|b| if b.label.is_empty() { b.chip.clone() } else { b.label.clone() });
    let last_build = s
        .history
        .last(&e.id)
        .map(|m| json!({ "id": m.id, "status": m.status, "finished": m.finished, "duration_s": m.duration_s }));
    DeviceInfo {
        name: text_of("name").unwrap_or_else(|| e.id.clone()),
        id: e.id,
        board,
        board_label,
        last_build,
        modified: e.modified,
        error: !blank && config.is_none(),
    }
}

async fn devices_list(State(s): State<AppState>) -> Response {
    match s.devices.list() {
        Ok(all) => Json(all.into_iter().map(|e| device_info(&s, e)).collect::<Vec<_>>()).into_response(),
        Err(e) => store_error(e),
    }
}

async fn device_get(State(s): State<AppState>, Path(id): Path<String>) -> Response {
    match s.devices.read(&id) {
        Ok(text) => ([(header::CONTENT_TYPE, "text/plain; charset=utf-8"), (header::CACHE_CONTROL, "no-store")], text).into_response(),
        Err(e) => store_error(e),
    }
}

/// Drafts are allowed: the text is stored as given, valid or not.
async fn device_put(State(s): State<AppState>, Path(id): Path<String>, body: String) -> Response {
    if body.len() > MAX_YAML_BYTES {
        return error(StatusCode::PAYLOAD_TOO_LARGE, "the YAML is larger than 256 KiB");
    }
    match s.devices.put(&id, &body) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => store_error(e),
    }
}

async fn device_delete(State(s): State<AppState>, Path(id): Path<String>) -> Response {
    match s.devices.delete(&id) {
        Ok(()) => {
            // The build history belongs to the device.
            s.history.delete_device(&id);
            StatusCode::NO_CONTENT.into_response()
        }
        Err(e) => store_error(e),
    }
}

#[derive(Deserialize)]
struct Target {
    to: String,
}

async fn device_rename(State(s): State<AppState>, Path(id): Path<String>, Json(t): Json<Target>) -> Response {
    match s.devices.rename(&id, &t.to) {
        Ok(()) => {
            s.history.rename_device(&id, &t.to);
            StatusCode::NO_CONTENT.into_response()
        }
        Err(e) => store_error(e),
    }
}

async fn device_clone(State(s): State<AppState>, Path(id): Path<String>, Json(t): Json<Target>) -> Response {
    match s.devices.clone_to(&id, &t.to) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => store_error(e),
    }
}
