//! Task 11: ESPHome schema import (`import-esphome`) and `status: stub` components.
use std::fs;
use std::path::{Path, PathBuf};

use builder_engine::esphome_import::{Context, Known, Options, convert, import};
use builder_engine::{ComponentModel, DeviceModel, Registry, Report, generate, load_and_validate, validate_str};
use serde_json::{Value, json};

const DHT: &str = include_str!("fixtures/esphome/dht.json");
const DHT_GOLDEN: &str = include_str!("fixtures/esphome/dht.stub.json");
const ADS1115: &str = include_str!("fixtures/esphome/ads1115.json");
const INTERVAL: &str = include_str!("fixtures/esphome/interval.json");
const SPI: &str = include_str!("fixtures/esphome/spi.json");

fn json_of(text: &str) -> Value {
    serde_json::from_str(text).expect("fixture is JSON")
}

fn repo_schemas() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../schemas")
}

fn known_of(reg: &Registry) -> Vec<Known> {
    reg.components
        .values()
        .map(|c| Known { id: c.id.clone(), yaml_key: c.yaml_key.clone(), platform: c.platform.clone() })
        .collect()
}

/// Convert with the shipped shared fragments and the shipped *ready* components (`i2c_bus`, ...) as known targets.
fn conv(file: &str, spec: &str, extra: &[Known], kind: Option<&str>, list: bool) -> Result<Value, String> {
    let reg = Registry::embedded().expect("embedded schemas");
    let mut known: Vec<Known> = known_of(&reg).into_iter().filter(|k| !reg.components[&k.id].is_stub()).collect();
    known.extend(extra.iter().cloned());
    let ctx = Context { common: &reg.common, known: &known, esphome_version: "test", kind, list, id: None };
    convert(&json_of(file), spec, &ctx)
}

fn hub(id: &str, yaml_key: &str) -> Known {
    Known { id: id.into(), yaml_key: yaml_key.into(), platform: None }
}

// ---------- importer ----------

#[test]
fn dht_matches_the_golden_stub() {
    let got = conv(DHT, "dht.sensor", &[], None, false).unwrap();
    // Everything below is derived from the schema structure; the golden file is reviewed by hand.
    let mut want = json_of(DHT_GOLDEN);
    want["x-esphome-source"]["esphome_version"] = json!("test");
    assert_eq!(got, want);
    assert_eq!(got["status"], "stub");
    assert!(got["firmware"].is_null());
    assert_eq!(got["pins"]["pin"]["caps"], json!(["input"]));
}

#[test]
fn documentation_text_is_never_copied() {
    // Upstream attaches `docs` (CC BY-NC-SA text from esphome.io) to every option: it must not survive.
    fn add_docs(v: &mut Value) {
        match v {
            Value::Object(m) => {
                if m.contains_key("key") || m.contains_key("type") || m.contains_key("schema") {
                    m.insert("docs".into(), json!("SENTINEL documentation text https://esphome.io/components/x"));
                }
                m.values_mut().for_each(add_docs);
            }
            Value::Array(a) => a.iter_mut().for_each(add_docs),
            _ => {}
        }
    }
    let mut with_docs = json_of(DHT);
    add_docs(&mut with_docs);
    assert!(with_docs.to_string().contains("SENTINEL"));
    let reg = Registry::embedded().unwrap();
    let ctx = Context { common: &reg.common, known: &[], esphome_version: "test", kind: None, list: false, id: None };
    let got = convert(&with_docs, "dht.sensor", &ctx).unwrap();
    let text = got.to_string();
    assert!(!text.contains("SENTINEL") && !text.contains("esphome.io"), "docs leaked: {text}");
    assert_eq!(got, convert(&json_of(DHT), "dht.sensor", &ctx).unwrap());
}

#[test]
fn hub_platform_ids_references_and_numeric_enums() {
    // A hub (`ads1115:`) needs an I2C bus; the platform (`sensor: ads1115`) references the hub.
    let hub_stub = conv(ADS1115, "ads1115", &[], None, false).unwrap();
    assert_eq!(hub_stub["id"], "ads1115");
    assert_eq!(hub_stub["yaml_key"], "ads1115");
    assert_eq!(hub_stub["singleton"], false, "ESPHome marks the ads1115 hub as a list (several chips)");
    assert_eq!(hub_stub["requires"], json!(["i2c_bus"]));
    assert_eq!(hub_stub["config"]["properties"]["i2c_id"]["x-ref"], "i2c_bus");
    assert_eq!(hub_stub["config"]["required"], json!(["address"]));

    let sensor = conv(ADS1115, "ads1115.sensor", &[hub("ads1115", "ads1115")], None, false).unwrap();
    assert_eq!(sensor["id"], "ads1115_sensor", "a hub with the same name keeps the platform id apart");
    assert_eq!((sensor["yaml_key"].as_str(), sensor["platform"].as_str()), (Some("sensor"), Some("ads1115")));
    assert_eq!(sensor["requires"], json!(["ads1115"]));
    assert_eq!(sensor["config"]["properties"]["ads1115_id"]["x-ref"], "ads1115");
    let props = &sensor["config"]["properties"];
    // YAML `sample_rate: 860` / `gain: 6.144` are numbers, so the enums are numeric.
    assert_eq!(props["sample_rate"]["default"], json!(860));
    assert!(props["sample_rate"]["enum"].as_array().unwrap().iter().all(Value::is_i64));
    assert!(props["gain"]["enum"].as_array().unwrap().contains(&json!(6.144)));
    assert_eq!(props["resolution"]["default"], "16_BITS");
    let req: Vec<&str> = sensor["config"]["required"].as_array().unwrap().iter().filter_map(Value::as_str).collect();
    assert_eq!(req, ["platform", "name", "gain", "multiplexer"]);
    assert_eq!(sensor["extends"]["sensor"], json!(["accuracy_decimals", "device_class", "unit_of_measurement", "update_interval_s"]));
}

#[test]
fn unresolvable_references_become_strings_with_a_note() {
    let stub = conv(&json_of_with("dallas_temp"), "dallas_temp.sensor", &[], None, false).unwrap();
    assert_eq!(stub["config"]["properties"]["one_wire_id"], json!({"type": "string"}));
    assert!(stub.get("requires").is_none());
    let notes = stub["x-esphome-unsupported"].to_string();
    assert!(notes.contains("one_wire_id"), "{notes}");
    // With the bus present it becomes a reference.
    let stub = conv(&json_of_with("dallas_temp"), "dallas_temp.sensor", &[hub("one_wire", "one_wire")], None, false).unwrap();
    assert_eq!(stub["config"]["properties"]["one_wire_id"]["x-ref"], "one_wire");
}

fn json_of_with(name: &str) -> String {
    match name {
        "dallas_temp" => include_str!("fixtures/esphome/dallas_temp.json").to_owned(),
        other => panic!("no fixture {other}"),
    }
}

#[test]
fn durations_get_unit_suffixes_and_triggers_are_skipped() {
    let stub = conv(INTERVAL, "interval", &[], None, true).unwrap();
    assert_eq!(stub["singleton"], false, "--list writes a list section");
    let props = &stub["config"]["properties"];
    assert_eq!(props["interval_ms"]["type"], "integer");
    assert_eq!(props["startup_delay_ms"]["default"], json!(0));
    assert_eq!(stub["config"]["required"], json!(["interval_ms"]));
    assert!(props.get("then").is_none() && props.get("interval").is_none());
    assert!(stub["x-esphome-unsupported"].to_string().contains("then"));
    let single = conv(INTERVAL, "interval", &[], None, false).unwrap();
    assert_eq!(single["singleton"], true);
}

#[test]
fn typed_schema_merges_variants_and_keeps_pin_roles() {
    let stub = conv(SPI, "spi", &[], Some("bus"), false).unwrap();
    assert_eq!(stub["kind"], "bus");
    assert_eq!(stub["singleton"], false, "ESPHome marks spi as a list");
    assert_eq!(stub["config"]["required"], json!([]), "variants differ, so nothing is required");
    assert_eq!(stub["pins"]["clk_pin"]["caps"], json!(["output"]));
    assert_eq!(stub["pins"]["miso_pin"]["caps"], json!(["input"]));
    assert_eq!(stub["config"]["properties"]["data_pins"]["type"], "array");
    assert!(stub["x-esphome-unsupported"].to_string().contains("typed"));
}

#[test]
fn bad_specs_and_missing_schemas_are_reported() {
    assert!(conv(DHT, "dht", &[], None, false).unwrap_err().contains("has no `dht`"), "the file only has dht.sensor");
    assert!(conv(DHT, "DHT.sensor", &[], None, false).is_err());
    assert!(conv(DHT, "../x", &[], None, false).is_err());
    // An actions-only entry (no `schemas`) is not a component.
    let only_actions = json!({"x": {"action": {}}});
    let reg = Registry::embedded().unwrap();
    let ctx = Context { common: &reg.common, known: &[], esphome_version: "t", kind: None, list: false, id: None };
    assert!(convert(&only_actions, "x", &ctx).unwrap_err().contains("no config schema"));
}

// ---------- files, overwrite rules, engine behaviour ----------

/// A temp copy of `schemas/` and a temp "ESPHome schema dir" holding the fixtures.
fn workspace(tag: &str) -> (PathBuf, PathBuf) {
    let root = std::env::temp_dir().join(format!("esp_rs_builder_import_{tag}_{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    let (out, from) = (root.join("schemas"), root.join("esphome"));
    for sub in ["boards", "components", "common"] {
        fs::create_dir_all(out.join(sub)).unwrap();
        for e in fs::read_dir(repo_schemas().join(sub)).unwrap() {
            let p = e.unwrap().path();
            // Start from the ready components only: the repository's own stubs would clash with the fixtures.
            let text = fs::read_to_string(&p).unwrap();
            if sub == "components" && json_of(&text).get("status").and_then(Value::as_str) == Some("stub") {
                continue;
            }
            fs::write(out.join(sub).join(p.file_name().unwrap()), text).unwrap();
        }
    }
    fs::create_dir_all(&from).unwrap();
    for (name, text) in [("dht", DHT), ("ads1115", ADS1115), ("interval", INTERVAL), ("spi", SPI)] {
        fs::write(from.join(format!("{name}.json")), text).unwrap();
    }
    (out, from)
}

fn options(out: &Path, from: &Path) -> Options {
    Options { from: from.into(), out: out.into(), esphome_version: "test".into(), kind: None, list: false, id: None }
}

fn has_error(r: &Report, path: &str, needle: &str) -> bool {
    r.errors().any(|d| d.path == path && d.message.contains(needle))
}

const DEVICE: &str = "board: esp32c6\nname: probe\nsensor:\n  - platform: dht\n    pin: 4\n    model: DHT22\n";

#[test]
fn imported_stub_loads_validates_its_shape_and_refuses_use() {
    let (out, from) = workspace("use");
    let done = import(&options(&out, &from), &["dht.sensor".to_owned()]).unwrap();
    assert_eq!(done.len(), 1);
    assert!(done[0].path.ends_with("dht.json"));

    let reg = Registry::from_dir(&out).unwrap();
    let dht = &reg.components["dht"];
    assert!(dht.is_stub() && dht.firmware.is_none());
    assert_eq!(dht.raw["status"], "stub");
    assert_eq!(reg.components["bme280"].raw["status"], "ready", "a missing status is served as ready");

    // A valid-shaped config still fails: the component is not implemented.
    let r = validate_str(&reg, DEVICE).unwrap();
    assert!(has_error(&r, "sensor[0]", "component \"dht\" is not implemented yet"), "{r:?}");
    assert_eq!(r.errors().count(), 1, "only the stub error: {r:?}");
    assert!(load_and_validate(&reg, DEVICE).is_err(), "no model, so nothing reaches codegen");

    // The stub's own shape is still checked (enum, pin type).
    let bad = DEVICE.replace("DHT22", "DHT99").replace("pin: 4", "pin: x");
    let r = validate_str(&reg, &bad).unwrap();
    assert!(r.errors().any(|d| d.path == "sensor[0].model"), "{r:?}");
    assert!(r.errors().any(|d| d.path == "sensor[0].pin"), "{r:?}");
    assert!(r.errors().any(|d| d.message.contains("not implemented yet")));
}

#[test]
fn codegen_refuses_a_stub_even_when_called_directly() {
    let (out, from) = workspace("gen");
    import(&options(&out, &from), &["dht.sensor".to_owned()]).unwrap();
    let reg = Registry::from_dir(&out).unwrap();
    let model = DeviceModel {
        board: "esp32c6".into(),
        name: "probe".into(),
        components: vec![ComponentModel { component: "dht".into(), path: "sensor[0]".into(), config: json!({"platform": "dht", "pin": 4}) }],
        secret_values: Vec::new(),
    };
    let err = generate(&model, &reg).unwrap_err().to_string();
    assert!(err.contains("component \"dht\" is not implemented yet"), "{err}");
}

#[test]
fn a_ported_component_is_never_overwritten_and_keys_are_not_duplicated() {
    let (out, from) = workspace("clash");
    let opts = options(&out, &from);
    // `--id bme280` would replace a ready component.
    let e = import(&Options { id: Some("bme280".into()), ..opts.clone() }, &["dht.sensor".to_owned()]).unwrap_err().to_string();
    assert!(e.contains("not a stub"), "{e}");
    assert!(out.join("components/bme280.json").exists() && !out.join("components/dht.json").exists());
    // The same YAML key + platform under another id would make `platform: dht` ambiguous.
    import(&opts, &["dht.sensor".to_owned()]).unwrap();
    let e = import(&Options { id: Some("dht2".into()), ..opts.clone() }, &["dht.sensor".to_owned()]).unwrap_err().to_string();
    assert!(e.contains("already owns"), "{e}");
    // Re-importing the same stub is fine (a newer ESPHome release).
    import(&opts, &["dht.sensor".to_owned()]).unwrap();
    // `--id` becomes a file name: path-like values are refused.
    let e = import(&Options { id: Some("../evil".into()), ..opts.clone() }, &["dht.sensor".to_owned()]).unwrap_err().to_string();
    assert!(e.contains("--id must be"), "{e}");
    // ids must also be usable as a Rust module name
    for bad in ["1wire", "type", "Dht"] {
        let e = import(&Options { id: Some(bad.into()), ..opts.clone() }, &["dht.sensor".to_owned()]).unwrap_err().to_string();
        assert!(e.contains("--id must be"), "{bad}: {e}");
    }
    // a re-import must not replace a stub that belongs to another yaml key / platform
    import(&opts, &["interval".to_owned()]).unwrap();
    let e = import(&Options { id: Some("interval".into()), ..opts.clone() }, &["dht.sensor".to_owned()]).unwrap_err().to_string();
    assert!(e.contains("is a stub of"), "{e}");
    assert!(json_of(&fs::read_to_string(out.join("components/interval.json")).unwrap())["yaml_key"] == "interval");
    // no temp file is left behind
    assert!(fs::read_dir(out.join("components")).unwrap().all(|e| !e.unwrap().file_name().to_string_lossy().ends_with(".tmp")));
    // `--id` with several components is refused.
    let e = import(&Options { id: Some("x".into()), ..opts }, &["dht.sensor".to_owned(), "interval".to_owned()]).unwrap_err().to_string();
    assert!(e.contains("exactly one"), "{e}");
}

#[test]
fn hubs_imported_first_are_used_as_reference_targets() {
    let (out, from) = workspace("hubs");
    let specs: Vec<String> = ["ads1115", "ads1115.sensor"].map(str::to_owned).to_vec();
    import(&options(&out, &from), &specs).unwrap();
    let reg = Registry::from_dir(&out).unwrap();
    assert_eq!(reg.components["ads1115_sensor"].refs(), vec![("ads1115_id".to_owned(), "ads1115".to_owned())]);
    assert_eq!(reg.components["ads1115_sensor"].requires, vec!["ads1115".to_owned()]);
}

// ---------- stub status rules ----------

fn registry_with(stub_edit: impl Fn(&mut Value)) -> Result<Registry, String> {
    let (out, from) = workspace("rules");
    import(&options(&out, &from), &["dht.sensor".to_owned()]).unwrap();
    let path = out.join("components/dht.json");
    let mut v = json_of(&fs::read_to_string(&path).unwrap());
    stub_edit(&mut v);
    fs::write(&path, serde_json::to_string(&v).unwrap()).unwrap();
    Registry::from_dir(&out).map_err(|e| e.to_string())
}

#[test]
fn status_rules_are_enforced_at_load() {
    assert!(registry_with(|_| {}).is_ok());
    let e = registry_with(|v| v["firmware"] = json!({"module": "runtime::drivers::dht"})).unwrap_err();
    assert!(e.contains("must not have a `firmware` block"), "{e}");
    let e = registry_with(|v| v["status"] = json!("beta")).unwrap_err();
    assert!(e.contains("`ready` or `stub`"), "{e}");
    // Removing `status` without adding firmware is the "forgot a step" case when porting.
    let e = registry_with(|v| {
        v.as_object_mut().unwrap().remove("status");
    })
    .unwrap_err();
    assert!(e.contains("needs a `firmware` block"), "{e}");
    // Porting done: no status, a firmware block.
    assert!(registry_with(|v| {
        v.as_object_mut().unwrap().remove("status");
        v["firmware"] = json!({"module": "runtime::drivers::dht"});
    })
    .is_ok());
}

#[test]
fn a_duplicate_component_id_is_a_load_error() {
    let (out, from) = workspace("dup");
    import(&options(&out, &from), &["dht.sensor".to_owned()]).unwrap();
    // a second file that reuses the id of a ported component must not shadow it silently
    let mut v = json_of(&fs::read_to_string(out.join("components/dht.json")).unwrap());
    v["id"] = json!("bme280");
    fs::write(out.join("components/zzz.json"), serde_json::to_string(&v).unwrap()).unwrap();
    let e = Registry::from_dir(&out).unwrap_err().to_string();
    assert!(e.contains("duplicate component id `bme280`"), "{e}");
}

// ---------- the schemas shipped in this repository ----------

#[test]
fn shipped_stubs_are_consistent() {
    let reg = Registry::embedded().unwrap();
    let stubs: Vec<_> = reg.components.values().filter(|c| c.is_stub()).collect();
    assert!(stubs.len() >= 20, "the seed set has at least 20 stubs, found {}", stubs.len());
    assert!(reg.components.values().any(|c| !c.is_stub()), "ported components are still there");
    for c in &stubs {
        let what = &c.id;
        assert!(c.firmware.is_none(), "{what}");
        assert!(c.raw["x-esphome-source"]["esphome_version"].is_string(), "{what}: provenance");
        assert!(jsonschema::validator_for(&c.config).is_ok(), "{what}: config is a valid JSON Schema");
        // No documentation text of any kind (CC BY-NC-SA on esphome.io).
        let text = c.raw.to_string();
        assert!(!text.contains("esphome.io") && !text.contains("\"description\"") && !text.contains("\"docs\""), "{what}");
        for (_, target) in c.refs() {
            assert!(reg.components.contains_key(&target), "{what}: x-ref target `{target}` exists");
        }
        for req in &c.requires {
            assert!(reg.components.contains_key(req), "{what}: requires `{req}`");
        }
        for role in c.pins.keys() {
            assert!(c.config["properties"].get(role).is_some(), "{what}: pin role `{role}` is a property");
        }
    }
    // Every YAML key + platform has one owner, so `platform: x` is never ambiguous.
    let mut seen = std::collections::BTreeSet::new();
    for c in reg.components.values() {
        assert!(seen.insert((c.yaml_key.clone(), c.platform.clone())), "{}: duplicate owner", c.id);
    }
}

#[test]
fn every_shipped_stub_rejects_use_with_the_same_message() {
    let reg = Registry::embedded().unwrap();
    for c in reg.components.values().filter(|c| c.is_stub() && c.platform.is_some()) {
        let yaml = format!("board: esp32c6\nname: probe\n{}:\n  - platform: {}\n", c.yaml_key, c.platform.as_ref().unwrap());
        let r = validate_str(&reg, &yaml).unwrap();
        assert!(has_error(&r, &format!("{}[0]", c.yaml_key), &format!("component \"{}\" is not implemented yet", c.id)), "{}: {r:?}", c.id);
    }
}
