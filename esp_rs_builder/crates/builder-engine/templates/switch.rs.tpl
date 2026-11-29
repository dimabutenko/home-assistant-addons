//! `switch: platform: {{id}}`. Scaffolded by `builder-engine new-component`; fill in the TODOs (see docs/PORTING.md).
use crate::runtime::entity::{Meta, SWITCHES};

/// Mirrors `schemas/components/{{id}}.json` (every property except `platform` and pin roles).
pub struct Config {
    pub id: &'static str,
    pub name: &'static str,
    pub icon: Option<&'static str>,
}

pub async fn run(cfg: &'static Config) {
    let Some(slot) = SWITCHES.claim(cfg.id, "switch") else {
        log::error!("{{id}} `{}`: no free switch slot", cfg.id);
        return;
    };
    let mut meta = Meta::new(cfg.name, "", "");
    meta.icon = cfg.icon.unwrap_or("");
    slot.describe_full(meta);
    let state = slot.state.sender();
    state.send(false);
    loop {
        let on = slot.command.wait().await;
        // TODO: drive the output (apply `on`), then report the real state.
        state.send(on);
    }
}
