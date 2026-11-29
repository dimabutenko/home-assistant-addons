//! `builder-engine import-esphome`: converts ESPHome's published *language schema* (the JSON files of the
//! `esphome/esphome-schema` release, `schema.zip`) into `status: "stub"` component schemas (task 11).
//!
//! Licence rules this module enforces (decision recorded in `docs/ESPHOME_IMPORT.md` and `NOTICE`):
//! * only **structure** is read: option names, `Required`/`Optional`, types, enum values, defaults, pin modes and
//!   the `use_id` targets (this data is generated from ESPHome's MIT-licensed Python code);
//! * every `docs` text is ignored on purpose: the documentation layer comes from `esphome.io`, which is
//!   CC BY-NC-SA 4.0, and must not end up in this repository;
//! * no network access: the schema directory is given on the command line (a developer tool, not part of the add-on).
//!
//! The result follows the component contract (`ARCHITECTURE.md`): ESPHome key names, unit-suffixed durations
//! (`update_interval_s`), flat integer pins, `extends` from `schemas/common/`. Whatever cannot be mapped is kept
//! as a note in `x-esphome-unsupported`, never dropped silently.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

use serde_json::{Map, Value, json};

use crate::error::EngineError;
use crate::schema::Registry;

/// Where to read from / write to and the run-wide settings.
#[derive(Debug, Clone)]
pub struct Options {
    /// Unpacked `schema.zip`: `<name>.json` files.
    pub from: PathBuf,
    /// A `schemas/` directory (`components/` is written, `common/` and the existing components are read).
    pub out: PathBuf,
    /// ESPHome release the schema belongs to; recorded in every stub.
    pub esphome_version: String,
    /// Override of the component `kind` (e.g. `bus` for `uart`).
    pub kind: Option<String>,
    /// A plain (non-platform) component is written as a YAML list instead of a single mapping.
    pub list: bool,
    /// Component id instead of the derived one (one spec only), e.g. `one_wire` for `gpio.one_wire`.
    pub id: Option<String>,
}

/// One written stub.
#[derive(Debug, Clone)]
pub struct Imported {
    pub id: String,
    pub path: PathBuf,
    pub notes: usize,
}

/// A component that already exists (or was imported earlier in the same run); `use_id` targets resolve to these.
#[derive(Debug, Clone)]
pub struct Known {
    pub id: String,
    pub yaml_key: String,
    pub platform: Option<String>,
}

/// Everything `convert` needs besides the schema file itself.
pub struct Context<'a> {
    pub common: &'a BTreeMap<String, Value>,
    pub known: &'a [Known],
    pub esphome_version: &'a str,
    pub kind: Option<&'a str>,
    pub list: bool,
    pub id: Option<&'a str>,
}

fn err(msg: impl Into<String>) -> EngineError {
    EngineError::Import(msg.into())
}

/// Import every `spec` (`name` for a plain component, `name.domain` for a platform such as `dht.sensor`).
/// Specs are processed in order, so list hubs (`uart`, `ads1115`) before the platforms that reference them.
pub fn import(opts: &Options, specs: &[String]) -> Result<Vec<Imported>, EngineError> {
    if opts.id.is_some() && specs.len() != 1 {
        return Err(err("--id works with exactly one component"));
    }
    if opts.id.as_deref().is_some_and(|id| !valid_name(id)) {
        return Err(err("--id must be lowercase letters, digits and `_`"));
    }
    let reg = Registry::from_dir(&opts.out)?;
    let mut known: Vec<Known> = reg
        .components
        .values()
        .map(|c| Known { id: c.id.clone(), yaml_key: c.yaml_key.clone(), platform: c.platform.clone() })
        .collect();
    let mut out = Vec::new();
    for spec in specs {
        let (name, _) = split_spec(spec)?;
        let path = opts.from.join(format!("{name}.json"));
        let text = std::fs::read_to_string(&path)
            .map_err(|e| EngineError::Io { path: path.display().to_string(), source: e })?;
        let file: Value = serde_json::from_str(&text).map_err(|e| err(format!("{}: {e}", path.display())))?;
        let ctx = Context {
            common: &reg.common,
            known: &known,
            esphome_version: &opts.esphome_version,
            kind: opts.kind.as_deref(),
            list: opts.list,
            id: opts.id.as_deref(),
        };
        let stub = convert(&file, spec, &ctx).map_err(|m| err(format!("{spec}: {m}")))?;
        let id = stub["id"].as_str().unwrap_or_default().to_owned();
        let (yaml_key, platform) = (
            stub["yaml_key"].as_str().unwrap_or_default().to_owned(),
            stub.get("platform").and_then(Value::as_str).map(str::to_owned),
        );
        // Never replace a ported component, and never create a second owner of the same YAML key + platform.
        if reg.components.get(&id).is_some_and(|c| !c.is_stub()) {
            return Err(err(format!("{spec}: component `{id}` exists and is not a stub; it is not overwritten")));
        }
        if let Some(old) = reg.components.get(&id).filter(|c| c.yaml_key != yaml_key || c.platform != platform) {
            return Err(err(format!("{spec}: id `{id}` is a stub of `{}`; pick another with --id", old.yaml_key)));
        }
        if let Some(clash) = known.iter().find(|k| k.id != id && k.yaml_key == yaml_key && k.platform == platform) {
            let on = platform.as_deref().map(|p| format!(" platform `{p}`")).unwrap_or_default();
            return Err(err(format!("{spec}: `{}` already owns `{yaml_key}`{on}", clash.id)));
        }
        let dir = opts.out.join("components");
        std::fs::create_dir_all(&dir).map_err(|e| EngineError::Io { path: dir.display().to_string(), source: e })?;
        let dest = dir.join(format!("{id}.json"));
        let mut text = serde_json::to_string_pretty(&stub).map_err(|e| err(e.to_string()))?;
        text.push('\n');
        // Write next to the target and rename: an interrupted run never leaves a truncated schema behind.
        let tmp = dir.join(format!(".{id}.json.tmp"));
        let io = |p: &Path| {
            let path = p.display().to_string();
            move |e| EngineError::Io { path, source: e }
        };
        std::fs::write(&tmp, text).map_err(io(&tmp))?;
        std::fs::rename(&tmp, &dest).map_err(io(&dest))?;
        known.retain(|k| k.id != id);
        known.push(Known { id: id.clone(), yaml_key, platform });
        let notes = stub.get("x-esphome-unsupported").and_then(Value::as_array).map_or(0, Vec::len);
        out.push(Imported { id, path: dest, notes });
    }
    Ok(out)
}

/// Names become file names, YAML keys and (once ported) Rust modules: lowercase letter first, then letters, digits
/// and `_`, and not a Rust keyword (the same rule as `new-component`).
fn valid_name(s: &str) -> bool {
    s.starts_with(|c: char| c.is_ascii_lowercase())
        && s.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
        && syn::parse_str::<syn::Ident>(s).is_ok()
}

fn split_spec(spec: &str) -> Result<(&str, Option<&str>), EngineError> {
    let (name, domain) = match spec.split_once('.') {
        Some((n, d)) => (n, Some(d)),
        None => (spec, None),
    };
    if valid_name(name) && domain.is_none_or(valid_name) {
        Ok((name, domain))
    } else {
        Err(err(format!("`{spec}` is not a component name (expected `name` or `name.domain`, lowercase)")))
    }
}

/// Convert one component of an ESPHome schema file into a stub schema. Pure: no file access.
pub fn convert(file: &Value, spec: &str, ctx: &Context<'_>) -> Result<Value, String> {
    let (name, domain) = split_spec(spec).map_err(|e| e.to_string())?;
    let key = spec;
    let entry = file.get(key).ok_or_else(|| {
        let keys: Vec<&str> = file.as_object().map(|m| m.keys().map(String::as_str).collect()).unwrap_or_default();
        format!("the schema file has no `{key}` (it has: {})", keys.join(", "))
    })?;
    let schemas = entry.get("schemas").and_then(Value::as_object).ok_or_else(|| format!("`{key}` has no config schema (only actions/conditions)"))?;
    let node = schemas
        .get("CONFIG_SCHEMA")
        .or_else(|| (schemas.len() == 1).then(|| schemas.values().next()).flatten())
        .ok_or_else(|| format!("no CONFIG_SCHEMA (schemas: {})", schemas.keys().cloned().collect::<Vec<_>>().join(", ")))?;

    let has_hub = domain.is_some() && file.get(name).and_then(|h| h.get("schemas")).is_some_and(|s| s.as_object().is_some_and(|m| !m.is_empty()));
    let id = match (ctx.id, domain) {
        (Some(id), _) => id.to_owned(),
        (None, Some(d)) if has_hub => format!("{name}_{d}"),
        _ => name.to_owned(),
    };

    let mut cv = Conv::new(ctx);
    let (vars, extends, is_list) = match node.get("type").and_then(Value::as_str) {
        Some("typed") => {
            // One variant per `type:` value (e.g. spi single/quad/octal): keep the union, nothing required.
            let mut merged = Map::new();
            for variant in node.get("types").and_then(Value::as_object).into_iter().flat_map(Map::values) {
                for (k, v) in variant.get("config_vars").and_then(Value::as_object).into_iter().flatten() {
                    merged.entry(k.clone()).or_insert_with(|| v.clone());
                }
            }
            cv.note("", "typed schema: the variants are merged and every option is optional");
            cv.all_optional = true;
            (merged, Vec::new(), node.get("is_list").and_then(Value::as_bool).unwrap_or(false))
        }
        _ => {
            let schema = node.get("schema").ok_or("CONFIG_SCHEMA has no `schema`")?;
            let vars = schema.get("config_vars").and_then(Value::as_object).cloned().unwrap_or_default();
            let ext = strings(schema.get("extends"));
            (vars, ext, node.get("is_list").and_then(Value::as_bool).unwrap_or(false))
        }
    };
    cv.apply_extends(&extends);
    let (props, required) = cv.convert_vars(&vars, "", true);

    let mut properties = Map::new();
    let mut req: Vec<Value> = Vec::new();
    if domain.is_some() {
        properties.insert("platform".into(), json!({"const": name}));
        req.push("platform".into());
    }
    properties.extend(props);
    if cv.has_entity && !cv.all_optional {
        req.push("name".into());
    }
    for r in required {
        if !req.iter().any(|x| x == r.as_str()) {
            req.push(r.into());
        }
    }
    let config = json!({
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "object",
        "properties": properties,
        "required": req,
        "additionalProperties": false,
    });

    let kind = ctx.kind.map(str::to_owned).unwrap_or_else(|| domain.unwrap_or("platform").to_owned());
    let title = match domain {
        Some(d) => format!("{id} ({d}; ESPHome stub)"),
        None => format!("{id} (ESPHome stub)"),
    };
    let mut out = Map::new();
    out.insert("id".into(), id.clone().into());
    out.insert("kind".into(), kind.into());
    out.insert("status".into(), "stub".into());
    out.insert("title".into(), title.into());
    out.insert("yaml_key".into(), domain.unwrap_or(name).into());
    if domain.is_some() {
        out.insert("platform".into(), name.into());
    }
    out.insert("singleton".into(), (domain.is_none() && !is_list && !ctx.list).into());
    let extends = cv.extends_map();
    if !extends.is_empty() {
        out.insert("extends".into(), Value::Object(extends));
    }
    out.insert("config".into(), config);
    if !cv.pins.is_empty() {
        out.insert("pins".into(), Value::Object(cv.pins.clone()));
    }
    if !cv.requires.is_empty() {
        out.insert("requires".into(), json!(cv.requires.iter().collect::<Vec<_>>()));
    }
    out.insert("firmware".into(), Value::Null);
    out.insert("x-esphome-source".into(), json!({"key": key, "esphome_version": ctx.esphome_version}));
    let notes = cv.note_lines();
    if !notes.is_empty() {
        out.insert("x-esphome-unsupported".into(), json!(notes));
    }
    Ok(Value::Object(out))
}

fn strings(v: Option<&Value>) -> Vec<String> {
    v.and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_str).map(str::to_owned).collect()
}

/// Conversion state of one component.
struct Conv<'a> {
    ctx: &'a Context<'a>,
    /// (message, paths it applies to): identical messages are reported once.
    notes: Vec<(String, Vec<String>)>,
    pins: Map<String, Value>,
    requires: BTreeSet<String>,
    entity: BTreeSet<String>,
    sensor: BTreeSet<String>,
    /// The component has the entity options (`name`, ...): `name` becomes required.
    has_entity: bool,
    all_optional: bool,
    /// Extra properties added by `extends` entries (`uart_id`).
    extra: Map<String, Value>,
}

impl<'a> Conv<'a> {
    fn new(ctx: &'a Context<'a>) -> Self {
        Conv {
            ctx,
            notes: Vec::new(),
            pins: Map::new(),
            requires: BTreeSet::new(),
            entity: BTreeSet::new(),
            sensor: BTreeSet::new(),
            has_entity: false,
            all_optional: false,
            extra: Map::new(),
        }
    }

    fn note(&mut self, path: &str, what: &str) {
        let at = match self.notes.iter().position(|(w, _)| w == what) {
            Some(i) => i,
            None => {
                self.notes.push((what.to_owned(), Vec::new()));
                self.notes.len() - 1
            }
        };
        let paths = &mut self.notes[at].1;
        if !path.is_empty() && !paths.iter().any(|p| p == path) {
            paths.push(path.to_owned());
        }
    }

    /// The notes as written to `x-esphome-unsupported`: `message: path, path`.
    fn note_lines(&self) -> Vec<String> {
        self.notes
            .iter()
            .map(|(what, paths)| if paths.is_empty() { what.clone() } else { format!("{what}: {}", paths.join(", ")) })
            .collect()
    }

    fn extends_map(&self) -> Map<String, Value> {
        let mut m = Map::new();
        if !self.entity.is_empty() {
            m.insert("entity".into(), json!(self.entity));
        }
        if !self.sensor.is_empty() {
            m.insert("sensor".into(), json!(self.sensor));
        }
        m
    }

    fn fragment_has(&self, fragment: &str, key: &str) -> bool {
        self.ctx.common.get(fragment).and_then(|f| f.get("properties")).and_then(|p| p.get(key)).is_some()
    }

    /// The top-level `extends` of the ESPHome schema.
    fn apply_extends(&mut self, list: &[String]) {
        for e in list {
            let (ns, rest) = e.split_once('.').unwrap_or(("", e));
            match (ns, rest) {
                ("core", "COMPONENT_SCHEMA") => {}
                ("uart", "UART_DEVICE_SCHEMA") => {
                    let def = self.reference("uart_id", "uart");
                    self.extra.insert("uart_id".into(), def);
                }
                // `sensor._SENSOR_SCHEMA`, `switch._SWITCH_SCHEMA`, ...: the entity base of a platform.
                (_, r) if r.starts_with('_') && r.ends_with("_SCHEMA") => {
                    self.has_entity = true;
                    for k in ["id", "name", "icon"] {
                        if self.fragment_has("entity", k) {
                            self.entity.insert(k.to_owned());
                        }
                    }
                    if ns == "sensor" {
                        for k in ["device_class", "unit_of_measurement", "accuracy_decimals"] {
                            if self.fragment_has("sensor", k) {
                                self.sensor.insert(k.to_owned());
                            }
                        }
                        self.note(e, "only name, icon, device_class, unit_of_measurement, accuracy_decimals and update_interval_s are imported (state_class, filters, on_* triggers are not)");
                    } else {
                        self.note(e, "only id, name and icon are imported (filters, on_* triggers and the platform's other base options are not)");
                    }
                }
                _ => {
                    if self.fragment_has("entity", "id") {
                        self.entity.insert("id".into());
                    }
                    self.note(e, "base schema is not imported (only `id` is kept)");
                }
            }
        }
    }

    /// A `use_id` property: `x-ref` to the component that owns the target class, else a plain string.
    fn reference(&mut self, at: &str, ns: &str) -> Value {
        let target = self
            .ctx
            .known
            .iter()
            .find(|k| k.yaml_key == ns && k.platform.is_none())
            .or_else(|| self.ctx.known.iter().find(|k| k.id == ns))
            .map(|k| k.id.clone());
        match target {
            Some(t) => {
                self.requires.insert(t.clone());
                json!({"type": "string", "x-ref": t})
            }
            None => {
                self.note(at, &format!("reference to `{ns}` by id; no `{ns}` component exists here, so it is a plain string"));
                json!({"type": "string"})
            }
        }
    }

    /// Convert the `config_vars` of one schema level. Returns (properties, required keys).
    fn convert_vars(&mut self, vars: &Map<String, Value>, path: &str, top: bool) -> (Map<String, Value>, Vec<String>) {
        let mut props = Map::new();
        let mut required = Vec::new();
        for (key, var) in vars {
            let Some(var) = var.as_object() else { continue };
            let kind = var.get("key").and_then(Value::as_str);
            let ty = var.get("type").and_then(Value::as_str);
            let at = if path.is_empty() { key.clone() } else { format!("{path}.{key}") };
            if key == "id" {
                if top {
                    if self.fragment_has("entity", "id") {
                        self.entity.insert("id".into());
                    }
                    if kind == Some("Required") && !self.all_optional {
                        required.push("id".to_owned());
                    }
                }
                continue;
            }
            // An entry without `key` and `type` only overrides a default inherited from a base schema.
            if kind.is_none() && ty.is_none() {
                continue;
            }
            if var.get("visibility").and_then(Value::as_str) == Some("yaml_only") {
                self.note(&at, "YAML-only option skipped");
                continue;
            }
            let Some((name, def)) = self.convert_var(var, key, &at, top) else { continue };
            // `update_interval_s` lives in the shared sensor fragment: use it when the default is the same.
            if top && name == "update_interval_s" && self.has_entity && self.fragment_has("sensor", &name) {
                let same = self.ctx.common["sensor"]["properties"][&name]["default"] == def.get("default").cloned().unwrap_or(Value::Null);
                if same || def.get("default").is_none() {
                    self.sensor.insert(name);
                    continue;
                }
            }
            if kind == Some("Required") && !self.all_optional {
                required.push(name.clone());
            }
            props.insert(name, def);
        }
        if top {
            for (k, v) in std::mem::take(&mut self.extra) {
                props.entry(k).or_insert(v);
            }
        }
        (props, required)
    }

    /// One option -> (property name, JSON Schema). `None` = skipped (a note says why).
    fn convert_var(&mut self, var: &Map<String, Value>, key: &str, at: &str, top: bool) -> Option<(String, Value)> {
        let default = var.get("default").and_then(Value::as_str).map(str::to_owned);
        let is_list = var.get("is_list").and_then(Value::as_bool).unwrap_or(false);
        let (name, mut def) = match var.get("type").and_then(Value::as_str) {
            Some("integer") => (key.to_owned(), with_default(json!({"type": "integer"}), default.as_deref().and_then(parse_int).map(Value::from))),
            Some("float") => (key.to_owned(), with_default(json!({"type": "number"}), default.as_deref().and_then(parse_float))),
            Some("boolean") => (key.to_owned(), with_default(json!({"type": "boolean"}), default.as_deref().and_then(parse_bool).map(Value::from))),
            Some("string") => (key.to_owned(), with_default(json!({"type": "string"}), default.clone().filter(|d| d != "None").map(Value::from))),
            Some("enum") => (key.to_owned(), self.enumeration(var, default.as_deref())),
            Some("pin") => {
                let def = json!({"type": "integer", "minimum": 0});
                if top && !is_list {
                    let caps: Vec<&str> = var
                        .get("modes")
                        .and_then(Value::as_array)
                        .into_iter()
                        .flatten()
                        .filter_map(Value::as_str)
                        .filter(|m| matches!(*m, "input" | "output"))
                        .collect();
                    self.pins.insert(key.to_owned(), json!({"caps": caps}));
                } else {
                    self.note(at, "pin inside a nested option or list: imported as a plain GPIO number, no pin checks");
                }
                (key.to_owned(), def)
            }
            Some("use_id") => {
                let class = var.get("use_id_type").and_then(Value::as_str).unwrap_or_default();
                let ns = class.split("::").next().unwrap_or_default();
                (key.to_owned(), self.reference(at, ns))
            }
            Some("schema") => {
                let schema = var.get("schema").and_then(Value::as_object);
                let ext = strings(schema.and_then(|s| s.get("extends")));
                if let Some(unit) = ext.iter().find_map(|e| period_unit(e)) {
                    let def = with_default(json!({"type": "integer", "minimum": 0}), default.as_deref().and_then(|d| to_unit(d, unit)));
                    (format!("{key}_{unit}"), def)
                } else {
                    (key.to_owned(), self.object(schema, &ext, at))
                }
            }
            Some("typed") => {
                self.note(at, "typed option (variants chosen by a key) is not imported; accepted as a free-form mapping");
                (key.to_owned(), json!({"type": "object"}))
            }
            Some("trigger") => {
                self.note(at, "automation trigger skipped (see task 15)");
                return None;
            }
            Some(other) => {
                self.note(at, &format!("ESPHome type `{other}` is not mapped; accepted as any value"));
                (key.to_owned(), json!({}))
            }
            // ESPHome names its pin options `pin` / `*_pin`; some carry no `type` in the schema.
            None if default.is_none() && (key == "pin" || key.ends_with("_pin")) => {
                if top && !is_list {
                    self.pins.insert(key.to_owned(), json!({"caps": []}));
                }
                self.note(at, "pin recognised by its name (the ESPHome schema gives no type); no capability is required of the GPIO");
                (key.to_owned(), json!({"type": "integer", "minimum": 0}))
            }
            None => self.infer(key, default.as_deref(), at),
        };
        if is_list {
            // A default of a list option describes the list, not its items (and is a Python repr): drop it.
            if let Some(o) = def.as_object_mut() {
                o.remove("default");
            }
            def = json!({"type": "array", "items": def});
        }
        Some((name, def))
    }

    fn enumeration(&mut self, var: &Map<String, Value>, default: Option<&str>) -> Value {
        let values: Vec<String> = var.get("values").and_then(Value::as_object).map(|m| m.keys().cloned().collect()).unwrap_or_default();
        // `sample_rate: 860` / `gain: 6.144` are YAML numbers, so a numeric enum must stay numeric.
        let number = |v: &str| -> Option<Value> {
            v.parse::<i64>().map(Value::from).ok().or_else(|| v.parse::<f64>().ok().and_then(|f| serde_json::Number::from_f64(f).map(Value::Number)))
        };
        let numeric = !values.is_empty() && values.iter().all(|v| number(v).is_some());
        let value = |v: &str| if numeric { number(v).unwrap_or(Value::Null) } else { json!(v) };
        let mut def = json!({"enum": values.iter().map(|v| value(v)).collect::<Vec<_>>()});
        // ESPHome defaults are spelled loosely ("auto detect", "16_BITS"): keep one only if it names a value.
        if let Some(d) = default {
            let norm = |s: &str| s.to_ascii_uppercase().replace([' ', '-'], "_");
            if let Some(v) = values.iter().find(|v| norm(v) == norm(d)) {
                def["default"] = value(v);
            }
        }
        def
    }

    /// A nested option with its own `config_vars`.
    fn object(&mut self, schema: Option<&Map<String, Value>>, ext: &[String], at: &str) -> Value {
        let mut props = Map::new();
        for e in ext {
            if e.starts_with("sensor._") && e.ends_with("_SCHEMA") {
                // The sub-sensor options of the shared fragments, inlined (`extends` exists only at the top).
                self.note(at, "sub-sensor: only name, icon, device_class, unit_of_measurement and accuracy_decimals are imported");
                for (frag, keys) in [("entity", ["name", "icon"].as_slice()), ("sensor", ["device_class", "unit_of_measurement", "accuracy_decimals"].as_slice())] {
                    for k in keys {
                        if let Some(p) = self.ctx.common.get(frag).and_then(|f| f["properties"].get(*k)) {
                            props.insert((*k).to_owned(), p.clone());
                        }
                    }
                }
            } else if !e.starts_with("core.") {
                self.note(at, &format!("base schema `{e}` is not imported"));
            }
        }
        let vars = schema.and_then(|s| s.get("config_vars")).and_then(Value::as_object).cloned().unwrap_or_default();
        if vars.is_empty() && props.is_empty() {
            self.note(at, "nested options are not described by the ESPHome schema; accepted as a free-form mapping");
            return json!({"type": "object"});
        }
        let (own, required) = self.convert_vars(&vars, at, false);
        props.extend(own);
        let mut def = json!({"type": "object", "properties": props, "additionalProperties": false});
        if !required.is_empty() {
            def["required"] = json!(required);
        }
        def
    }

    /// An option without a `type`: guess from the default and say so.
    fn infer(&mut self, key: &str, default: Option<&str>, at: &str) -> (String, Value) {
        let Some(d) = default else {
            if key == "update_interval" {
                return ("update_interval_s".to_owned(), json!({"type": "integer", "minimum": 1}));
            }
            self.note(at, "the ESPHome schema gives no type or default; accepted as any value");
            return (key.to_owned(), json!({}));
        };
        if let Some(b) = parse_bool(d) {
            return (key.to_owned(), json!({"type": "boolean", "default": b}));
        }
        if let Some((unit, v)) = duration_with_unit(d) {
            return (format!("{key}_{unit}"), json!({"type": "integer", "minimum": 0, "default": v}));
        }
        if let Some(v) = frequency_hz(d) {
            return (format!("{key}_hz"), json!({"type": "integer", "minimum": 0, "default": v}));
        }
        self.note(at, "type inferred from the default value");
        if let Some(i) = parse_int(d) {
            return (key.to_owned(), json!({"type": "integer", "default": i}));
        }
        if let Some(f) = parse_float(d) {
            return (key.to_owned(), json!({"type": "number", "default": f}));
        }
        (key.to_owned(), json!({"type": "string", "default": d}))
    }
}

fn with_default(mut def: Value, default: Option<Value>) -> Value {
    if let Some(d) = default {
        def["default"] = d;
    }
    def
}

fn parse_int(s: &str) -> Option<i64> {
    s.trim().parse().ok()
}

fn parse_float(s: &str) -> Option<Value> {
    let f: f64 = s.trim().parse().ok()?;
    serde_json::Number::from_f64(f).map(Value::Number)
}

fn parse_bool(s: &str) -> Option<bool> {
    match s.trim().to_ascii_lowercase().as_str() {
        "true" => Some(true),
        "false" => Some(false),
        _ => None,
    }
}

/// `core.positive_time_period_milliseconds` -> `ms` (the unit our `<key>_<unit>` property uses).
fn period_unit(extends: &str) -> Option<&'static str> {
    let name = extends.strip_prefix("core.")?;
    if !name.contains("time_period") {
        return None;
    }
    [("microseconds", "us"), ("milliseconds", "ms"), ("seconds", "s"), ("minutes", "s")]
        .into_iter()
        .find(|(long, _)| name.ends_with(long))
        .map(|(_, short)| short)
}

/// Split `13us` / `1.5 s` / `2min` into (number, microseconds per unit).
fn split_duration(s: &str) -> Option<(f64, f64)> {
    let s = s.trim();
    let at = s.find(|c: char| c.is_ascii_alphabetic())?;
    let num: f64 = s[..at].trim().parse().ok()?;
    let per = match &s[at..] {
        "us" => 1.0,
        "ms" => 1e3,
        "s" => 1e6,
        "min" => 6e7,
        "h" => 3.6e9,
        _ => return None,
    };
    Some((num, per))
}

/// A duration default converted to `unit` (`us`, `ms`, `s`) if it is a whole number there.
fn to_unit(s: &str, unit: &str) -> Option<Value> {
    let (num, per) = split_duration(s)?;
    let target = match unit {
        "us" => 1.0,
        "ms" => 1e3,
        _ => 1e6,
    };
    let v = num * per / target;
    (v.fract().abs() < 1e-9 && v >= 0.0).then(|| json!(v.round() as u64))
}

/// An untyped default such as `60s`: pick the unit from its own suffix (`s`, `ms`, `us`; minutes/hours -> `s`).
fn duration_with_unit(s: &str) -> Option<(&'static str, u64)> {
    let (_, per) = split_duration(s)?;
    let unit = if per >= 1e6 { "s" } else if per >= 1e3 { "ms" } else { "us" };
    to_unit(s, unit).and_then(|v| v.as_u64()).map(|v| (unit, v))
}

fn frequency_hz(s: &str) -> Option<u64> {
    let s = s.trim();
    let at = s.find(|c: char| c.is_ascii_alphabetic())?;
    let num: f64 = s[..at].trim().parse().ok()?;
    let mult = match &s[at..] {
        "Hz" => 1.0,
        "kHz" => 1e3,
        "MHz" => 1e6,
        _ => return None,
    };
    let v = num * mult;
    (v.fract().abs() < 1e-9 && v >= 0.0).then_some(v.round() as u64)
}
