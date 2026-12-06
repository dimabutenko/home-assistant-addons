//! Typed loading of `schemas/boards/*.json` and `schemas/components/*.json`.

use std::collections::BTreeMap;
use std::path::Path;

use serde::Deserialize;
use serde_json::Value;

use crate::error::EngineError;

#[derive(Debug, Clone, Deserialize)]
pub struct Board {
    pub id: String,
    /// Name shown in the UI (the chip name for chip-level boards).
    #[serde(default)]
    pub label: String,
    pub chip: String,
    pub target: String,
    pub feature: String,
    #[serde(default)]
    pub wifi: bool,
    /// Usable GPIOs of the board (resolved: capabilities and flags inherited from the chip).
    pub pins: Vec<Pin>,
    /// Things wired on the board itself (user LED, BOOT button, ...).
    #[serde(default)]
    pub onboard: Vec<Onboard>,
    /// GPIOs the board uses internally and that must not be driven (RF switch, ...).
    #[serde(default)]
    pub reserved: Vec<Reserved>,
    /// The resolved schema (served to the UI, which needs fields such as pin labels and coordinates).
    #[serde(skip)]
    pub raw: Value,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Pin {
    pub gpio: u32,
    /// Silkscreen name on a development board (`D4`); absent on chip-level boards.
    #[serde(default)]
    pub label: Option<String>,
    #[serde(default)]
    pub caps: Vec<String>,
    #[serde(default)]
    pub flags: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Onboard {
    pub id: String,
    pub gpio: u32,
    #[serde(default)]
    pub active_low: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Reserved {
    pub gpio: u32,
    #[serde(default)]
    pub note: String,
}

impl Board {
    pub fn pin(&self, gpio: u32) -> Option<&Pin> {
        self.pins.iter().find(|p| p.gpio == gpio)
    }

    /// True if an on-board thing on `gpio` is active low.
    pub fn is_active_low(&self, gpio: u32) -> bool {
        self.onboard.iter().any(|o| o.gpio == gpio && o.active_low)
    }

    /// Why the board itself uses `gpio` (for diagnostics), if it does.
    pub fn note(&self, gpio: u32) -> Option<String> {
        if let Some(r) = self.reserved.iter().find(|r| r.gpio == gpio) {
            return Some(r.note.clone());
        }
        self.onboard.iter().find(|o| o.gpio == gpio).map(|o| format!("on-board `{}`", o.id))
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct PinRole {
    #[serde(default)]
    pub caps: Vec<String>,
    /// Pin flags that this role explicitly tolerates (e.g. `strapping`).
    #[serde(default)]
    pub allow_flags: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Component {
    pub id: String,
    pub kind: String,
    pub yaml_key: String,
    #[serde(default)]
    pub platform: Option<String>,
    #[serde(default)]
    pub singleton: bool,
    /// JSON Schema (2020-12) of the YAML block.
    pub config: Value,
    #[serde(default)]
    pub pins: BTreeMap<String, PinRole>,
    #[serde(default)]
    pub requires: Vec<String>,
    /// Most instances one device can have (e.g. 4 PCNT units); the validator refuses more.
    #[serde(default)]
    pub max_instances: Option<usize>,
    /// How codegen wires the component into the firmware runtime. Absent (or `null`) only for a `stub`.
    #[serde(default)]
    pub firmware: Option<Firmware>,
    /// `ready` (default) or `stub`: an ESPHome component whose option names are imported (task 11) but that has
    /// no firmware module yet. A stub validates its own YAML shape, but a config that uses one is an error and
    /// it never reaches codegen.
    #[serde(default = "default_status")]
    pub status: String,
    /// The schema file as written plus the resolved `extends` and a defaulted `status` (served to the UI).
    #[serde(skip)]
    pub raw: Value,
}

pub const STATUS_READY: &str = "ready";
pub const STATUS_STUB: &str = "stub";

fn default_status() -> String {
    STATUS_READY.to_owned()
}

/// The `firmware` block of a component schema.
#[derive(Debug, Clone, Deserialize)]
pub struct Firmware {
    /// Rust module path of the runtime implementation, e.g. `runtime::wifi`.
    pub module: String,
    /// Chip peripherals (fields of `Peripherals`) handed to the component, e.g. `WIFI`.
    #[serde(default)]
    pub peripherals: Vec<String>,
    /// Peripheral family allocated one per instance in declaration order, e.g. `I2C` -> `I2C0`, `I2C1`.
    #[serde(default)]
    pub indexed_peripheral: Option<String>,
    /// Peripherals shared by all instances of the component (e.g. `PCNT` with several units): handed once
    /// to `<module>::init_shared(p.<NAME>..)` before the first instance task is spawned.
    #[serde(default)]
    pub shared_peripherals: Vec<String>,
}

impl Component {
    /// Imported from ESPHome but not ported yet: listed in the UI, refused by the validator, never generated.
    pub fn is_stub(&self) -> bool {
        self.status == STATUS_STUB
    }

    /// Properties of the config schema that carry an `x-ref` to another component id.
    pub fn refs(&self) -> Vec<(String, String)> {
        let mut out = Vec::new();
        if let Some(props) = self.config.get("properties").and_then(Value::as_object) {
            for (name, def) in props {
                if let Some(target) = def.get("x-ref").and_then(Value::as_str) {
                    out.push((name.clone(), target.to_owned()));
                }
            }
        }
        out
    }
}

/// All known boards and components.
#[derive(Debug, Default)]
pub struct Registry {
    pub boards: BTreeMap<String, Board>,
    pub components: BTreeMap<String, Component>,
    /// Shared option fragments (`schemas/common/*.json`) by id; components pull keys from them with `extends`.
    pub common: BTreeMap<String, Value>,
}

// `EMBEDDED_BOARDS`, `EMBEDDED_COMPONENTS`, `EMBEDDED_COMMON`: generated by `build.rs` from `schemas/`.
include!(concat!(env!("OUT_DIR"), "/embedded_schemas.rs"));

impl Registry {
    /// Schemas compiled into the binary (copied from `schemas/` at build time).
    pub fn embedded() -> Result<Self, EngineError> {
        let mut reg = Registry::default();
        let boards: Vec<(String, String)> =
            EMBEDDED_BOARDS.iter().map(|(n, t)| ((*n).to_owned(), (*t).to_owned())).collect();
        reg.add_boards(&boards)?;
        for (name, text) in EMBEDDED_COMMON {
            reg.add_common(name, text)?;
        }
        for (name, text) in EMBEDDED_COMPONENTS {
            reg.add_component(name, text)?;
        }
        Ok(reg)
    }

    /// Read `<dir>/boards/*.json` and `<dir>/components/*.json`.
    pub fn from_dir(dir: &Path) -> Result<Self, EngineError> {
        let mut reg = Registry::default();
        reg.add_boards(&read_json_dir(&dir.join("boards"))?)?;
        let common_dir = dir.join("common");
        if common_dir.is_dir() {
            for (name, text) in read_json_dir(&common_dir)? {
                reg.add_common(&name, &text)?;
            }
        }
        for text in read_json_dir(&dir.join("components"))? {
            reg.add_component(&text.0, &text.1)?;
        }
        Ok(reg)
    }

    /// Load board schemas: chip-level files first, then boards that inherit one via `chip_base`.
    fn add_boards(&mut self, files: &[(String, String)]) -> Result<(), EngineError> {
        let mut chips: BTreeMap<String, Value> = BTreeMap::new();
        let mut derived: Vec<(String, Value)> = Vec::new();
        for (name, text) in files {
            let value: Value = serde_json::from_str(text).map_err(|e| EngineError::Schema {
                file: format!("boards/{name}.json"),
                message: e.to_string(),
            })?;
            check_catalog(&value).map_err(|message| EngineError::Schema {
                file: format!("boards/{name}.json"),
                message,
            })?;
            if value.get("chip_base").is_some() {
                derived.push((name.clone(), value));
            } else {
                let id = value.get("id").and_then(Value::as_str).unwrap_or(name).to_owned();
                if chips.insert(id.clone(), value).is_some() {
                    return Err(EngineError::Schema {
                        file: format!("boards/{name}.json"),
                        message: format!("duplicate board id `{id}`"),
                    });
                }
            }
        }
        for (id, value) in &chips {
            self.insert_board(resolve_chip(value), id)?;
        }
        for (name, own) in &derived {
            let resolved = resolve_board(&chips, own)
                .map_err(|m| EngineError::Schema { file: format!("boards/{name}.json"), message: m })?;
            self.insert_board(resolved, name)?;
        }
        Ok(())
    }

    fn insert_board(&mut self, resolved: Value, name: &str) -> Result<(), EngineError> {
        let mut board: Board = serde_json::from_value(resolved.clone()).map_err(|e| EngineError::Schema {
            file: format!("boards/{name}.json"),
            message: e.to_string(),
        })?;
        board.raw = resolved;
        if self.boards.contains_key(&board.id) {
            return Err(EngineError::Schema {
                file: format!("boards/{name}.json"),
                message: format!("duplicate board id `{}`", board.id),
            });
        }
        self.boards.insert(board.id.clone(), board);
        Ok(())
    }

    fn add_component(&mut self, name: &str, text: &str) -> Result<(), EngineError> {
        let schema_err = |e: serde_json::Error| EngineError::Schema {
            file: format!("components/{name}.json"),
            message: e.to_string(),
        };
        let mut value: Value = serde_json::from_str(text).map_err(schema_err)?;
        apply_extends(&mut value, &self.common)
            .map_err(|m| EngineError::Schema { file: format!("components/{name}.json"), message: m })?;
        let mut comp: Component = serde_json::from_value(value.clone()).map_err(schema_err)?;
        let bad = |message: String| EngineError::Schema { file: format!("components/{name}.json"), message };
        match (comp.status.as_str(), comp.firmware.is_some()) {
            (STATUS_READY, true) | (STATUS_STUB, false) => {}
            (STATUS_READY, false) => return Err(bad("a `ready` component needs a `firmware` block (or `\"status\": \"stub\"`)".into())),
            (STATUS_STUB, true) => return Err(bad("a `stub` must not have a `firmware` block (remove `status` once ported)".into())),
            (other, _) => return Err(bad(format!("`status` must be `ready` or `stub`, not `{other}`"))),
        }
        if let Some(obj) = value.as_object_mut() {
            obj.insert("status".to_owned(), Value::String(comp.status.clone()));
        }
        if self.components.contains_key(&comp.id) {
            return Err(bad(format!("duplicate component id `{}`", comp.id)));
        }
        comp.raw = value;
        self.components.insert(comp.id.clone(), comp);
        Ok(())
    }

    /// A shared fragment: `{"id": "...", "properties": {...}}`.
    fn add_common(&mut self, name: &str, text: &str) -> Result<(), EngineError> {
        let err = |message: String| EngineError::Schema { file: format!("common/{name}.json"), message };
        let value: Value = serde_json::from_str(text).map_err(|e| err(e.to_string()))?;
        let id = value.get("id").and_then(Value::as_str).ok_or_else(|| err("missing string `id`".into()))?.to_owned();
        if !value.get("properties").is_some_and(Value::is_object) {
            return Err(err("missing object `properties`".into()));
        }
        if self.common.insert(id.clone(), value).is_some() {
            return Err(err(format!("duplicate common id `{id}`")));
        }
        Ok(())
    }

    /// Find the component that handles `yaml_key` (+ `platform` when the key is shared).
    pub fn find_component(&self, yaml_key: &str, platform: Option<&str>) -> Option<&Component> {
        self.components.values().find(|c| {
            c.yaml_key == yaml_key
                && match (&c.platform, platform) {
                    (None, _) => true,
                    (Some(p), Some(q)) => p == q,
                    (Some(_), None) => false,
                }
        })
    }

    pub fn yaml_keys(&self) -> Vec<&str> {
        let mut keys: Vec<&str> = self.components.values().map(|c| c.yaml_key.as_str()).collect();
        keys.sort_unstable();
        keys.dedup();
        keys
    }
}

fn read_json_dir(dir: &Path) -> Result<Vec<(String, String)>, EngineError> {
    let io = |e: std::io::Error| EngineError::Io {
        path: dir.display().to_string(),
        source: e,
    };
    let mut out = Vec::new();
    for entry in std::fs::read_dir(dir).map_err(io)? {
        let path = entry.map_err(io)?.path();
        if path.extension().and_then(|e| e.to_str()) == Some("json") {
            let name = path.file_stem().and_then(|s| s.to_str()).unwrap_or_default().to_owned();
            let text = std::fs::read_to_string(&path).map_err(|e| EngineError::Io {
                path: path.display().to_string(),
                source: e,
            })?;
            out.push((name, text));
        }
    }
    out.sort();
    Ok(out)
}

/// Resolve `"extends": {"<fragment>": ["key", ...]}` of a component schema: each listed property is copied from
/// `schemas/common/<fragment>.json` into `config.properties` unless the component defines the key itself
/// (the component wins). `required` is never inherited. The resolved schema is what validation, codegen and
/// the UI see (`Component::raw` is served by `GET /api/components`).
fn apply_extends(comp: &mut Value, common: &BTreeMap<String, Value>) -> Result<(), String> {
    let Some(ext) = comp.get("extends").cloned() else { return Ok(()) };
    let ext = ext.as_object().ok_or("`extends` must be an object `{fragment: [keys]}`")?;
    let props = comp
        .get_mut("config")
        .and_then(|c| c.get_mut("properties"))
        .and_then(Value::as_object_mut)
        .ok_or("`extends` needs `config.properties`")?;
    for (fragment, keys) in ext {
        let frag = common.get(fragment).ok_or_else(|| format!("unknown common fragment `{fragment}`"))?;
        let keys = keys.as_array().ok_or_else(|| format!("`extends.{fragment}` must be an array of keys"))?;
        for key in keys {
            let key = key.as_str().ok_or_else(|| format!("`extends.{fragment}` must list strings"))?;
            let def = frag["properties"]
                .get(key)
                .ok_or_else(|| format!("common fragment `{fragment}` has no property `{key}`"))?;
            props.entry(key.to_owned()).or_insert_with(|| def.clone());
        }
    }
    Ok(())
}

/// Keys a board that inherits a chip must not repeat (they come from the chip-level schema).
const INHERITED_KEYS: &[&str] = &["chip", "arch", "target", "feature", "toolchain", "flash_tool", "wifi"];

/// A chip-level schema is a board whose label defaults to the chip name.
fn resolve_chip(chip: &Value) -> Value {
    let mut out = chip.clone();
    if out.get("label").is_none() {
        out["label"] = out.get("chip").cloned().unwrap_or(Value::Null);
    }
    out
}

/// Check the optional catalog keys the board picker reads: `featured` (bool), `tags` (strings), `image` and
/// `url` (strings; `image` is a path or URL shown on the card, `url` is the "More info" link).
fn check_catalog(value: &Value) -> Result<(), String> {
    if value.get("featured").is_some_and(|v| !v.is_boolean()) {
        return Err("`featured` must be a boolean".into());
    }
    if let Some(tags) = value.get("tags") {
        if !tags.as_array().is_some_and(|a| a.iter().all(Value::is_string)) {
            return Err("`tags` must be an array of strings".into());
        }
    }
    for key in ["image", "url"] {
        if value.get(key).is_some_and(|v| !v.is_string()) {
            return Err(format!("`{key}` must be a string"));
        }
    }
    Ok(())
}

/// Merge a board schema with its `chip_base`: the board lists only the broken-out pins (`gpio`, `label`,
/// `ui`, extra `flags`), the on-board things and the reserved GPIOs; everything else comes from the chip.
/// On-board and reserved GPIOs that are not broken out stay in `pins` without `ui` (flagged), so the validator
/// can say why they are unusable.
fn resolve_board(chips: &BTreeMap<String, Value>, own: &Value) -> Result<Value, String> {
    let base_id = own.get("chip_base").and_then(Value::as_str).ok_or("`chip_base` must be a string")?;
    if own.get("id").and_then(Value::as_str).is_none_or(str::is_empty) {
        return Err("a board with `chip_base` needs its own non-empty `id`".into());
    }
    let base = chips.get(base_id).ok_or_else(|| format!("chip_base `{base_id}` is not a chip-level board"))?;
    for key in INHERITED_KEYS {
        if own.get(*key).is_some() {
            return Err(format!("`{key}` is inherited from chip_base `{base_id}`; remove it"));
        }
    }
    let base_pins = base.get("pins").and_then(Value::as_array).ok_or("chip_base has no pins")?;
    let chip_pin = |gpio: u64| {
        base_pins
            .iter()
            .find(|p| p.get("gpio").and_then(Value::as_u64) == Some(gpio))
            .ok_or_else(|| format!("GPIO{gpio} does not exist on chip_base `{base_id}`"))
    };
    let list = |key: &str| -> Result<Vec<Value>, String> {
        match own.get(key) {
            None => Ok(Vec::new()),
            Some(Value::Array(a)) => Ok(a.clone()),
            Some(_) => Err(format!("`{key}` must be an array")),
        }
    };
    if own.get("pins").is_none() {
        return Err("a board with `chip_base` needs `pins`".into());
    }
    let gpio_of = |v: &Value, key: &str| {
        v.get("gpio").and_then(Value::as_u64).ok_or_else(|| format!("`{key}` entry without a numeric `gpio`"))
    };

    let mut pins: Vec<Value> = Vec::new();
    for p in list("pins")? {
        let gpio = gpio_of(&p, "pins")?;
        if pins.iter().any(|q| q["gpio"].as_u64() == Some(gpio)) {
            return Err(format!("GPIO{gpio} listed twice in `pins`"));
        }
        let mut out = chip_pin(gpio)?.clone();
        out["ui"] = p.get("ui").cloned().ok_or_else(|| format!("pin GPIO{gpio} has no `ui`"))?;
        if let Some(label) = p.get("label") {
            out["label"] = label.clone();
        }
        match p.get("flags") {
            None => {}
            Some(Value::Array(f)) => add_flags(&mut out, f.iter().cloned()),
            Some(_) => return Err(format!("`flags` of GPIO{gpio} must be an array")),
        }
        pins.push(out);
    }
    for (key, flag) in [("onboard", "onboard"), ("reserved", "reserved")] {
        for entry in list(key)? {
            let gpio = gpio_of(&entry, key)?;
            if !pins.iter().any(|q| q["gpio"].as_u64() == Some(gpio)) {
                let mut out = chip_pin(gpio)?.clone();
                if let Some(o) = out.as_object_mut() {
                    o.remove("ui");
                }
                pins.push(out);
            }
            if let Some(pin) = pins.iter_mut().find(|q| q["gpio"].as_u64() == Some(gpio)) {
                add_flags(pin, [Value::from(flag)]);
            }
        }
    }

    check_fixed(own)?;

    let mut out = base.clone();
    // Chip-level hints (`defaults`, `notes`) refer to the chip's pins, not to this board's.
    if let Some(o) = out.as_object_mut() {
        o.remove("defaults");
        o.remove("notes");
    }
    for key in ["id", "description", "chip_base", "onboard", "reserved", "fixed", "featured", "tags", "image", "url"] {
        if let Some(v) = own.get(key) {
            out[key] = v.clone();
        }
    }
    out["label"] = own.get("label").or_else(|| own.get("id")).cloned().unwrap_or(Value::Null);
    out["pins"] = Value::Array(pins);
    Ok(out)
}

/// Kinds of non-GPIO pins a board may draw (`fixed[]`).
const FIXED_KINDS: [&str; 4] = ["power", "ground", "reset", "other"];

/// Check the optional `fixed[]` list: pins that are drawn but are not GPIOs (power, ground, reset). Each entry
/// needs a unique `id`, a `label`, a known `kind` and a `ui` position; a `gpio` key is refused, so a fixed pin
/// can never be a pin value or reach codegen.
fn check_fixed(own: &Value) -> Result<(), String> {
    let Some(fixed) = own.get("fixed") else { return Ok(()) };
    let list = fixed.as_array().ok_or("`fixed` must be an array")?;
    let mut ids: Vec<&str> = Vec::new();
    for f in list {
        let id = f.get("id").and_then(Value::as_str).filter(|s| !s.is_empty()).ok_or("`fixed` entry without a string `id`")?;
        if ids.contains(&id) {
            return Err(format!("`fixed` entry `{id}` listed twice"));
        }
        ids.push(id);
        if f.get("gpio").is_some() {
            return Err(format!("`fixed` entry `{id}` must not have `gpio`: GPIO pads belong in `pins`"));
        }
        if f.get("label").and_then(Value::as_str).is_none_or(str::is_empty) {
            return Err(format!("`fixed` entry `{id}` needs a string `label`"));
        }
        match f.get("kind").and_then(Value::as_str) {
            Some(k) if FIXED_KINDS.contains(&k) => {}
            _ => return Err(format!("`fixed` entry `{id}`: `kind` must be one of {}", FIXED_KINDS.join(", "))),
        }
        if !f.get("ui").is_some_and(Value::is_object) {
            return Err(format!("`fixed` entry `{id}` has no `ui`"));
        }
    }
    Ok(())
}

fn add_flags(pin: &mut Value, extra: impl IntoIterator<Item = Value>) {
    let mut flags = pin.get("flags").and_then(Value::as_array).cloned().unwrap_or_default();
    for f in extra {
        if !flags.contains(&f) {
            flags.push(f);
        }
    }
    pin["flags"] = Value::Array(flags);
}
