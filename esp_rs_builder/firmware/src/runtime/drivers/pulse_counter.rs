//! `sensor: platform: pulse_counter` on the hardware pulse counter (PCNT, 4 units on ESP32-C6 / ESP32-S3).
//!
//! ESPHome semantics: the sensor reports **pulses per minute** over `update_interval_s`; an optional `total`
//! sensor reports the pulses counted since boot. Flow conversion (pulses -> L/min) is a user-level setting
//! (`unit_of_measurement`, later `filters`), nothing sensor specific is hard-coded here.
//!
//! One `Pcnt` is created once by `init_shared` (generated `setup` hands over `p.PCNT`), its units are then
//! claimed one per instance in task start order (the executor does not guarantee declaration order). The 16-bit
//! hardware counter wraps freely and is polled every `POLL_MS`; the difference of two reads is taken with
//! wrapping arithmetic, so up to 32767 pulses per poll (about 65 kHz) are counted exactly.
use core::cell::RefCell;
use core::sync::atomic::{AtomicU8, Ordering};

use embassy_sync::blocking_mutex::raw::CriticalSectionRawMutex;
use embassy_sync::blocking_mutex::Mutex;
use embassy_time::{Instant, Timer};
use esp_hal::gpio::{AnyPin, Input, InputConfig, Pull as HalPull};
use esp_hal::pcnt::channel::{CtrlMode, EdgeMode};
use esp_hal::pcnt::unit::Unit;
use esp_hal::pcnt::Pcnt;
use esp_hal::peripherals::PCNT;

use crate::runtime::entity::{Meta, Slot, NUMERIC_SENSORS};

/// PCNT units of the chip (ESP32-C6 and ESP32-S3 both have 4).
const UNITS: usize = 4;
// Readings: keys `(id, "value")` (pulses per minute) and `(id, "total")` (pulses since boot).

/// How often the hardware counter is read (and cleared when it grows large).
const POLL_MS: u64 = 500;
/// APB clock in MHz used for the glitch filter (1 cycle = 1/APB): 40 MHz on ESP32-C6, 80 MHz on ESP32-S3 with
/// the default esp-hal clock presets (from the esp-hal clock tree; not measured on hardware).
#[cfg(feature = "esp32c6")]
const APB_MHZ: u32 = 40;
#[cfg(not(feature = "esp32c6"))]
const APB_MHZ: u32 = 80;
const FILTER_MAX_CYCLES: u32 = 1023;

#[derive(Clone, Copy)]
pub enum Pull {
    None,
    Up,
    Down,
}

/// What an edge does to the counter (ESPHome `INCREMENT` / `DECREMENT` / `DISABLE`).
#[derive(Clone, Copy)]
pub enum RisingEdge {
    Disable,
    Increment,
    Decrement,
}
pub type FallingEdge = RisingEdge;

impl RisingEdge {
    const fn hal(self) -> EdgeMode {
        match self {
            RisingEdge::Disable => EdgeMode::Hold,
            RisingEdge::Increment => EdgeMode::Increment,
            RisingEdge::Decrement => EdgeMode::Decrement,
        }
    }
}

pub struct CountModeConfig {
    pub rising_edge: RisingEdge,
    pub falling_edge: FallingEdge,
}

pub struct TotalConfig {
    pub name: &'static str,
}

pub struct Config {
    pub id: &'static str,
    pub name: &'static str,
    pub icon: Option<&'static str>,
    pub device_class: Option<&'static str>,
    pub accuracy_decimals: Option<u8>,
    pub unit_of_measurement: &'static str,
    pub update_interval_s: u32,
    pub pull: Pull,
    pub count_mode: CountModeConfig,
    pub internal_filter_us: u32,
    pub total: Option<TotalConfig>,
}

struct Units {
    u0: Option<Unit<'static, 0>>,
    u1: Option<Unit<'static, 1>>,
    u2: Option<Unit<'static, 2>>,
    u3: Option<Unit<'static, 3>>,
}

static FREE_UNITS: Mutex<CriticalSectionRawMutex, RefCell<Units>> =
    Mutex::new(RefCell::new(Units { u0: None, u1: None, u2: None, u3: None }));
/// Index of the next unit to hand out.
static NEXT_UNIT: AtomicU8 = AtomicU8::new(0);

/// Called once by the generated `setup` before the first instance task is spawned.
pub fn init_shared(pcnt: PCNT<'static>) {
    let Pcnt { unit0, unit1, unit2, unit3, .. } = Pcnt::new(pcnt);
    FREE_UNITS.lock(|u| {
        *u.borrow_mut() = Units { u0: Some(unit0), u1: Some(unit1), u2: Some(unit2), u3: Some(unit3) };
    });
}

pub async fn run(cfg: &'static Config, pin: AnyPin<'static>) {
    // Take the PCNT unit first: an instance without a unit must not announce an entity that never reports.
    let n = NEXT_UNIT.fetch_add(1, Ordering::Relaxed);
    if usize::from(n) >= UNITS {
        log::error!("pulse_counter `{}`: only {} PCNT units exist", cfg.id, UNITS);
        return;
    }
    let value = NUMERIC_SENSORS.claim(cfg.id, "value");
    let total = cfg.total.as_ref().and_then(|_| NUMERIC_SENSORS.claim(cfg.id, "total"));
    let Some(value) = value else {
        log::error!("pulse_counter `{}`: no free reading slot", cfg.id);
        return;
    };
    value.describe_full(Meta {
        name: cfg.name,
        device_class: cfg.device_class.unwrap_or(""),
        unit: cfg.unit_of_measurement,
        icon: cfg.icon.unwrap_or(""),
        accuracy_decimals: cfg.accuracy_decimals,
        total: false,
    });
    if let (Some(slot), Some(t)) = (total, cfg.total.as_ref()) {
        slot.describe_full(Meta {
            name: t.name,
            device_class: "",
            unit: "pulses",
            icon: cfg.icon.unwrap_or(""),
            accuracy_decimals: Some(0),
            // `total_increasing` only if the sum can never go down (HA treats a decrease as a meter reset).
            total: !matches!(cfg.count_mode.rising_edge, RisingEdge::Decrement)
                && !matches!(cfg.count_mode.falling_edge, FallingEdge::Decrement),
        });
    }
    // Take the unit out of the pool; each arm is the same code for a different const-generic unit.
    macro_rules! with_unit {
        ($field:ident) => {{
            match FREE_UNITS.lock(|u| u.borrow_mut().$field.take()) {
                Some(unit) => count(cfg, unit, pin, value, total).await,
                None => log::error!("pulse_counter `{}`: PCNT unit {} is not available", cfg.id, n),
            }
        }};
    }
    match n {
        0 => with_unit!(u0),
        1 => with_unit!(u1),
        2 => with_unit!(u2),
        3 => with_unit!(u3),
        _ => {}
    }
}

async fn count<const N: usize>(
    cfg: &'static Config,
    unit: Unit<'static, N>,
    pin: AnyPin<'static>,
    value: &'static Slot<f32>,
    total: Option<&'static Slot<f32>>,
) {
    let pull = match cfg.pull {
        Pull::None => HalPull::None,
        Pull::Up => HalPull::Up,
        Pull::Down => HalPull::Down,
    };
    let input = Input::new(pin, InputConfig::default().with_pull(pull));

    let channel = &unit.channel0;
    channel.set_edge_signal(input.peripheral_input());
    channel.set_input_mode(cfg.count_mode.falling_edge.hal(), cfg.count_mode.rising_edge.hal());
    channel.set_ctrl_mode(CtrlMode::Keep, CtrlMode::Keep);
    let cycles = cfg.internal_filter_us.saturating_mul(APB_MHZ).min(FILTER_MAX_CYCLES);
    let filter = if cycles == 0 { None } else { u16::try_from(cycles).ok() };
    if unit.set_filter(filter).is_err() {
        log::warn!("pulse_counter `{}`: glitch filter not applied", cfg.id);
    }
    // No limits: the counter wraps at 16 bits and the poll loop works on wrapping differences.
    let _ = unit.set_high_limit(None);
    let _ = unit.set_low_limit(None);
    unit.clear();
    unit.resume();

    let interval_ms = u64::from(cfg.update_interval_s.max(1)) * 1000;
    let mut last: i16 = 0; // counter value at the previous poll
    let mut window: i64 = 0; // pulses since the last report
    let mut sum: i64 = 0; // pulses since boot
    let mut window_start = Instant::now();
    loop {
        Timer::after_millis(POLL_MS).await;
        let raw = unit.value();
        let delta = i64::from(raw.wrapping_sub(last)); // signed difference, exact across the 16-bit wrap
        last = raw;
        window += delta;
        sum += delta;
        let elapsed_ms = Instant::now().duration_since(window_start).as_millis();
        if elapsed_ms >= interval_ms {
            let per_minute = window as f32 * 60_000.0 / elapsed_ms as f32;
            value.state.sender().send(per_minute);
            if let Some(slot) = total {
                slot.state.sender().send(sum as f32);
            }
            window = 0;
            window_start = Instant::now();
        }
    }
}
