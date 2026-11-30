use std::net::{IpAddr, SocketAddr};
use std::path::PathBuf;
use std::sync::Arc;

use builder_server::runner::CargoRunner;
use builder_server::{AppState, router};

fn env_path(name: &str, default: &str) -> PathBuf {
    std::env::var_os(name).map_or_else(|| PathBuf::from(default), PathBuf::from)
}

#[tokio::main]
async fn main() {
    let registry = match std::env::var_os("BUILDER_SCHEMAS_DIR") {
        Some(dir) => builder_engine::Registry::from_dir(&PathBuf::from(dir)),
        None => builder_engine::Registry::embedded(),
    };
    let registry = match registry {
        Ok(r) => r,
        Err(e) => {
            eprintln!("error: {e}");
            std::process::exit(2);
        }
    };
    let work = env_path("BUILDER_WORK_DIR", "work");
    let runner = CargoRunner {
        firmware_dir: env_path("BUILDER_FIRMWARE_DIR", "firmware"),
        target_dir: work.join("target"),
        espflash: env_path("BUILDER_ESPFLASH", "espflash"),
    };
    // Outside the work folder (excluded from backups): `<work>/../secrets.yaml` unless overridden.
    let secrets_file = match std::env::var_os("BUILDER_SECRETS_FILE") {
        Some(p) => PathBuf::from(p),
        None => work.with_file_name("secrets.yaml"),
    };
    let mut state = AppState::new(registry, work.join("jobs"), Arc::new(runner))
        .with_ui_dir(env_path("BUILDER_UI_DIR", "ui"))
        .with_web_dir(env_path("BUILDER_WEB_DIR", "web/dist"))
        .with_secrets_file(secrets_file)
        .with_devices_dir(env_path("BUILDER_DEVICES_DIR", "devices"))
        // Logs and records (small, in backups) and firmware images (large, outside backups).
        .with_history_dirs(env_path("BUILDER_BUILDS_DIR", "builds"), std::env::var_os("BUILDER_ARTIFACTS_DIR").map_or_else(|| work.join("artifacts"), PathBuf::from));
    // Add-on version for the About dialog (the image passes the add-on version; default = crate version).
    if let Ok(v) = std::env::var("BUILDER_VERSION") {
        if !v.trim().is_empty() {
            state = state.with_version(v.trim());
        }
    }
    // Comma separated peer IPs allowed to call the API (the image sets the Supervisor address); unset = anyone.
    if let Ok(list) = std::env::var("BUILDER_ALLOWED_PEERS") {
        let peers: Result<Vec<IpAddr>, _> = list.split(',').map(str::trim).filter(|p| !p.is_empty()).map(str::parse).collect();
        match peers {
            Ok(p) if !p.is_empty() => state = state.with_allowed_peers(p.into_iter().map(|ip| ip.to_canonical()).collect()),
            _ => {
                eprintln!("error: BUILDER_ALLOWED_PEERS must be a comma separated list of IP addresses");
                std::process::exit(2);
            }
        }
    }
    if let Err(e) = state.init_secrets() {
        eprintln!("error: {e}");
        std::process::exit(2);
    }
    if let Err(e) = state.init_devices() {
        eprintln!("error: {e}");
        std::process::exit(2);
    }
    let bind = std::env::var("BUILDER_BIND").unwrap_or_else(|_| "0.0.0.0:8099".to_owned());
    let listener = match tokio::net::TcpListener::bind(&bind).await {
        Ok(l) => l,
        Err(e) => {
            eprintln!("error: cannot bind {bind}: {e}");
            std::process::exit(2);
        }
    };
    println!("builder-server {} listening on {bind}", env!("CARGO_PKG_VERSION"));
    if let Err(e) = axum::serve(listener, router(state).into_make_service_with_connect_info::<SocketAddr>()).await {
        eprintln!("error: {e}");
        std::process::exit(1);
    }
}
