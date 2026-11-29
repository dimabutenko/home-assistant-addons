//! `{{id}}:` bus. Scaffolded by `builder-engine new-component`; fill in the TODOs (see docs/PORTING.md).
//! Codegen calls `init(&CONFIG, peripherals.., pins..) -> Bus` once and stores the bus in a `StaticCell`;
//! components that reference it (`x-ref: {{id}}`) receive `&'static Bus` as an extra `run` argument.

/// Mirrors `schemas/components/{{id}}.json` (every property except pin roles).
pub struct Config {
    pub id: &'static str,
}

/// TODO: the shared bus type, e.g. `embassy_sync::mutex::Mutex<CriticalSectionRawMutex, SomeDriver>`.
pub struct Bus;

/// Argument order is fixed by codegen: config, peripherals (`firmware.peripherals` / `indexed_peripheral`),
/// pins by role name (alphabetical).
pub fn init(cfg: &Config) -> Bus {
    log::info!("{{id}} `{}`: TODO create the bus", cfg.id);
    Bus
}
