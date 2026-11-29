//! `builder-engine new-component <id> --kind <kind>`: writes a component schema and a firmware module skeleton.
//!
//! The schema is plain JSON that extends the shared fragments in `schemas/common/`; the Rust skeleton follows the
//! codegen contract (see `codegen.rs`) and registers its entities in `runtime::entity`. Nothing in `crates/` has to
//! change for the new schema to be picked up (`build.rs` embeds `schemas/components/*.json`); the firmware needs the
//! one-line `pub mod` step that is printed at the end.

use std::path::{Path, PathBuf};

use serde_json::json;

use crate::error::EngineError;
use crate::schema::Registry;

const TEMPLATE_SENSOR: &str = include_str!("../templates/sensor.rs.tpl");
const TEMPLATE_BINARY_SENSOR: &str = include_str!("../templates/binary_sensor.rs.tpl");
const TEMPLATE_SWITCH: &str = include_str!("../templates/switch.rs.tpl");
const TEMPLATE_BUS: &str = include_str!("../templates/bus.rs.tpl");

/// What `new_component` wrote and what is left to do by hand.
#[derive(Debug)]
pub struct Scaffolded {
    pub schema_path: PathBuf,
    pub module_path: PathBuf,
    pub steps: Vec<String>,
}

fn err(msg: impl Into<String>) -> EngineError {
    EngineError::Scaffold(msg.into())
}

fn io(path: &Path, e: std::io::Error) -> EngineError {
    EngineError::Io { path: path.display().to_string(), source: e }
}

fn write_new(path: &Path, text: &str) -> Result<(), EngineError> {
    use std::io::Write;
    let mut f = std::fs::OpenOptions::new().write(true).create_new(true).open(path).map_err(|e| io(path, e))?;
    f.write_all(text.as_bytes()).map_err(|e| io(path, e))
}

/// Create `schemas/components/<id>.json` and `firmware/src/runtime/<drivers|bus>/<id>.rs` below `root`.
pub fn new_component(root: &Path, id: &str, kind: &str) -> Result<Scaffolded, EngineError> {
    let valid_id = !id.is_empty()
        && id.starts_with(|c: char| c.is_ascii_lowercase())
        && id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
        && syn::parse_str::<syn::Ident>(id).is_ok();
    if !valid_id {
        return Err(err(format!(
            "`{id}` is not a valid component id (lowercase letters, digits, `_`; not a Rust keyword)"
        )));
    }
    let (template, extends, dir, yaml_key) = match kind {
        "sensor" => (
            TEMPLATE_SENSOR,
            json!({"entity": ["id", "name", "icon"],
                   "sensor": ["device_class", "unit_of_measurement", "accuracy_decimals", "update_interval_s"]}),
            "drivers",
            "sensor",
        ),
        "binary_sensor" => (
            TEMPLATE_BINARY_SENSOR,
            json!({"entity": ["id", "name", "icon"], "sensor": ["device_class"]}),
            "drivers",
            "binary_sensor",
        ),
        "switch" => (TEMPLATE_SWITCH, json!({"entity": ["id", "name", "icon"]}), "drivers", "switch"),
        "bus" => (TEMPLATE_BUS, json!({"entity": ["id"]}), "bus", id),
        other => return Err(err(format!("unknown kind `{other}` (sensor, binary_sensor, switch, bus)"))),
    };
    let is_bus = kind == "bus";

    let schemas = root.join("schemas");
    let module_dir = root.join("firmware").join("src").join("runtime").join(dir);
    for needed in [schemas.join("components"), module_dir.clone()] {
        if !needed.is_dir() {
            return Err(err(format!("{} does not exist: is `--root` the add-on folder?", needed.display())));
        }
    }
    // Duplicate checks need the existing schemas; if they do not load, do not guess.
    let reg = Registry::from_dir(&schemas)?;
    if reg.components.contains_key(id) {
        return Err(err(format!("component `{id}` already exists")));
    }
    // A new top-level key (bus) or `platform` must not shadow an existing component of the same YAML key.
    let clash = if is_bus {
        reg.components.values().any(|c| c.yaml_key == yaml_key)
    } else {
        reg.find_component(yaml_key, Some(id)).is_some()
    };
    if clash {
        return Err(err(format!("`{yaml_key}` (platform `{id}`) would clash with an existing component")));
    }
    let schema_path = schemas.join("components").join(format!("{id}.json"));
    let module_path = module_dir.join(format!("{id}.rs"));
    for p in [&schema_path, &module_path] {
        if p.exists() {
            return Err(err(format!("{} already exists; refusing to overwrite", p.display())));
        }
    }

    let mut properties = serde_json::Map::new();
    let mut required = vec![json!("id")];
    if !is_bus {
        properties.insert("platform".into(), json!({"const": id}));
        required.insert(0, json!("platform"));
        required.push(json!("name"));
    }
    let provides = match kind {
        "sensor" => json!({"entities": [{"key": "value", "ha_component": "sensor"}]}),
        "bus" => json!({"bus": id}),
        k => json!({"entity": k, "ha_component": k}),
    };
    let mut schema = json!({
        "id": id,
        "kind": kind,
        "title": format!("{id} (scaffold: give it a real title)"),
        "yaml_key": yaml_key,
        "platform": id,
        "singleton": false,
        "extends": extends,
        "config": {
            "$schema": "https://json-schema.org/draft/2020-12/schema",
            "type": "object",
            "properties": properties,
            "required": required,
            "additionalProperties": false
        },
        "pins": {},
        "requires": [],
        "provides": provides,
        "firmware": {"module": format!("runtime::{dir}::{id}")}
    });
    if is_bus {
        if let Some(o) = schema.as_object_mut() {
            o.remove("platform");
        }
    }
    let mut text = serde_json::to_string_pretty(&schema).map_err(|e| err(e.to_string()))?;
    text.push('\n');
    let module = template.replace("{{id}}", id);

    // Module first, then the schema: a failure in between never leaves an orphan schema without a module.
    write_new(&module_path, &module)?;
    if let Err(e) = write_new(&schema_path, &text) {
        let _ = std::fs::remove_file(&module_path);
        return Err(e);
    }

    let steps = vec![
        format!("add `pub mod {id};` to firmware/src/runtime/{dir}/mod.rs"),
        format!("rebuild builder-engine / builder-server (cargo build): schemas/components/{id}.json is embedded automatically"),
        format!(
            "edit {}: add the YAML keys of the component to `config.properties` (+ `pins` / `x-ref`) and keep the Rust `Config` in step",
            schema_path.display()
        ),
        format!("implement the TODOs in {} (see docs/PORTING.md)", module_path.display()),
        "add a fixture YAML + a validation/codegen test, then run `cargo test --workspace` and `cargo check` in firmware/".to_owned(),
    ];
    Ok(Scaffolded { schema_path, module_path, steps })
}
