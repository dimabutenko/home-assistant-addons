//! `status_led`: an indicator LED driven by the device's own state, no entity in Home Assistant.
//!
//! Same patterns as ESPHome's `status_led` (verified against its `status_led.cpp`):
//! * error: 250 ms period, on for the first 150 ms (fast blink);
//! * warning: 1500 ms period, on for the first 250 ms (short pulse);
//! * otherwise off.
//!
//! The state comes from `runtime::status` (Wi-Fi link, MQTT session, sticky error).
use embassy_time::{Instant, Timer};
use esp_hal::gpio::{AnyPin, Level, Output, OutputConfig};

use crate::runtime::status::{self, Indication};
use crate::runtime::wifi;

pub struct Config {
    pub inverted: bool,
}

const ERROR_PERIOD_MS: u64 = 250;
const ERROR_ON_MS: u64 = 150;
const WARNING_PERIOD_MS: u64 = 1500;
const WARNING_ON_MS: u64 = 250;
/// Poll step: well below the shortest blink phase (100 ms).
const STEP_MS: u64 = 25;

/// Whether the LED is lit at `ms` since boot for the given indication.
pub fn lit(indication: Indication, ms: u64) -> bool {
    match indication {
        Indication::Error => ms % ERROR_PERIOD_MS < ERROR_ON_MS,
        Indication::Warning => ms % WARNING_PERIOD_MS < WARNING_ON_MS,
        Indication::Off => false,
    }
}

pub async fn run(cfg: &'static Config, pin: AnyPin<'static>) {
    let level = |on: bool| if on != cfg.inverted { Level::High } else { Level::Low };
    let mut out = Output::new(pin, level(false), OutputConfig::default());
    let mut shown = false;
    loop {
        let want = lit(status::indication(wifi::link_up()), Instant::now().as_millis());
        if want != shown {
            out.set_level(level(want));
            shown = want;
        }
        Timer::after_millis(STEP_MS).await;
    }
}
