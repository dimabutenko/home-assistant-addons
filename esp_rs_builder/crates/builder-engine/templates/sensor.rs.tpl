//! `sensor: platform: {{id}}`. Scaffolded by `builder-engine new-component`; fill in the TODOs (see docs/PORTING.md).
//! Rules: no `unwrap()`/`expect()`/panicking indexing in the loop, no heap, state only through the entity registry.
use embassy_time::Timer;

use crate::runtime::entity::{Meta, NUMERIC_SENSORS};

/// Mirrors `schemas/components/{{id}}.json`: every property of the schema (except `platform` and pin roles)
/// is a field; optional properties without a default are `Option<_>`.
pub struct Config {
    pub id: &'static str,
    pub name: &'static str,
    pub icon: Option<&'static str>,
    pub device_class: Option<&'static str>,
    pub unit_of_measurement: Option<&'static str>,
    pub accuracy_decimals: Option<u8>,
    pub update_interval_s: u32,
}

// Pins and buses from the schema (`pins` roles, `x-ref` properties) become extra `run` arguments, in the order
// config, pins by role name, refs by property name (see ARCHITECTURE "Codegen contract").
pub async fn run(cfg: &'static Config) {
    // Key `(id, aspect)`; a component with several readings claims one slot per aspect.
    let Some(slot) = NUMERIC_SENSORS.claim(cfg.id, "value") else {
        log::error!("{{id}} `{}`: no free sensor slot", cfg.id);
        return;
    };
    slot.describe_full(Meta {
        name: cfg.name,
        device_class: cfg.device_class.unwrap_or(""),
        unit: cfg.unit_of_measurement.unwrap_or(""),
        icon: cfg.icon.unwrap_or(""),
        accuracy_decimals: cfg.accuracy_decimals,
        total: false,
    });
    let state = slot.state.sender();
    loop {
        // TODO: read the device (driver crate or own code) and publish the value.
        state.send(0.0);
        Timer::after_secs(u64::from(cfg.update_interval_s.max(1))).await;
    }
}
