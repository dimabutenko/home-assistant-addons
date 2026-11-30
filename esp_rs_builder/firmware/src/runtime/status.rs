//! Device health flags that the status LED shows (ESPHome's `status_set_warning` / `status_set_error`, reduced
//! to what this firmware can really tell). Plain atomics: written by the Wi-Fi / MQTT tasks, read by `status_led`.
//! Nothing here allocates or blocks.
use core::sync::atomic::{AtomicBool, Ordering};

static WIFI_WANTED: AtomicBool = AtomicBool::new(false);
static MQTT_WANTED: AtomicBool = AtomicBool::new(false);
static MQTT_UP: AtomicBool = AtomicBool::new(false);
static ERROR: AtomicBool = AtomicBool::new(false);

/// What the LED shows.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Indication {
    /// Everything that is configured works.
    Off,
    /// Something is connecting / reconnecting (Wi-Fi without an address, MQTT without a session).
    Warning,
    /// A part cannot work at all until the device is reconfigured (radio failed to start, bad SSID/password length).
    Error,
}

/// Wi-Fi is part of this build: its link state counts.
pub fn want_wifi() {
    WIFI_WANTED.store(true, Ordering::Relaxed);
}

/// MQTT is part of this build: its session state counts.
pub fn want_mqtt() {
    MQTT_WANTED.store(true, Ordering::Relaxed);
}

pub fn set_mqtt_up(up: bool) {
    MQTT_UP.store(up, Ordering::Relaxed);
}

/// Sticky: only a reboot clears it (every caller reports a configuration or hardware fault).
pub fn set_error() {
    ERROR.store(true, Ordering::Relaxed);
}

pub fn indication(wifi_link_up: bool) -> Indication {
    if ERROR.load(Ordering::Relaxed) {
        Indication::Error
    } else if WIFI_WANTED.load(Ordering::Relaxed) && !wifi_link_up {
        Indication::Warning
    } else if MQTT_WANTED.load(Ordering::Relaxed) && !MQTT_UP.load(Ordering::Relaxed) {
        Indication::Warning
    } else {
        Indication::Off
    }
}
