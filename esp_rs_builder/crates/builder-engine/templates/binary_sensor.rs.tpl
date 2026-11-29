//! `binary_sensor: platform: {{id}}`. Scaffolded by `builder-engine new-component`; fill in the TODOs (see docs/PORTING.md).
use embassy_time::Timer;

use crate::runtime::entity::{Meta, BINARY_SENSORS};

/// Mirrors `schemas/components/{{id}}.json` (every property except `platform` and pin roles).
pub struct Config {
    pub id: &'static str,
    pub name: &'static str,
    pub icon: Option<&'static str>,
    pub device_class: Option<&'static str>,
}

pub async fn run(cfg: &'static Config) {
    let Some(slot) = BINARY_SENSORS.claim(cfg.id, "binary_sensor") else {
        log::error!("{{id}} `{}`: no free binary sensor slot", cfg.id);
        return;
    };
    let mut meta = Meta::new(cfg.name, cfg.device_class.unwrap_or(""), "");
    meta.icon = cfg.icon.unwrap_or("");
    slot.describe_full(meta);
    let state = slot.state.sender();
    loop {
        // TODO: read the input (e.g. `Input::wait_for_any_edge().await`) and publish changes.
        state.send(false);
        Timer::after_secs(1).await;
    }
}
