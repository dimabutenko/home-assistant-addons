//! Task 10: shared options (`extends`), `pulse_counter`, the `new-component` scaffold.
use std::fs;
use std::path::{Path, PathBuf};

use builder_engine::scaffold::new_component;
use builder_engine::{Registry, Report, generate, load_and_validate, validate_str};

/// The fixture with LF line endings (a Windows checkout may convert them).
fn flow() -> String {
    include_str!("fixtures/pulse_counter_c6.yaml").replace("\r\n", "\n")
}

fn schemas() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../schemas")
}

fn run(yaml: &str) -> Report {
    let reg = Registry::embedded().expect("embedded schemas load");
    validate_str(&reg, yaml).expect("yaml parses")
}

fn has_error(r: &Report, path: &str, needle: &str) -> bool {
    r.errors().any(|d| d.path == path && d.message.contains(needle))
}

/// A temp copy of `schemas/` to scaffold into.
fn temp_root(tag: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("esp_rs_builder_{tag}_{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    for sub in ["boards", "components", "common"] {
        fs::create_dir_all(root.join("schemas").join(sub)).unwrap();
        for e in fs::read_dir(schemas().join(sub)).unwrap() {
            let p = e.unwrap().path();
            fs::copy(&p, root.join("schemas").join(sub).join(p.file_name().unwrap())).unwrap();
        }
    }
    for dir in ["drivers", "bus"] {
        fs::create_dir_all(root.join("firmware/src/runtime").join(dir)).unwrap();
    }
    root
}

#[test]
fn shared_options_are_resolved_into_every_component() {
    let reg = Registry::embedded().unwrap();
    for id in ["gpio_switch", "gpio_binary_sensor", "bme280", "i2c_bus", "pulse_counter"] {
        let props = &reg.components[id].config["properties"];
        assert!(props["id"]["pattern"].is_string(), "{id}: `id` comes from common/entity");
        assert!(reg.components[id].raw["config"]["properties"]["id"].is_object(), "{id}: raw is resolved for the UI");
    }
    assert_eq!(reg.components["bme280"].config["properties"]["update_interval_s"]["default"], 60);
    // Components without `extends` are untouched.
    assert!(reg.components["wifi"].raw.get("extends").is_none());
}

#[test]
fn component_definition_wins_over_the_shared_one() {
    let root = temp_root("extends");
    let path = root.join("schemas/components/gpio_switch.json");
    let text = fs::read_to_string(&path)
        .unwrap()
        .replace("\"properties\": {", "\"properties\": {\"name\": {\"type\": \"string\", \"maxLength\": 3},");
    fs::write(&path, text).unwrap();
    let reg = Registry::from_dir(&root.join("schemas")).unwrap();
    assert_eq!(reg.components["gpio_switch"].config["properties"]["name"]["maxLength"], 3);
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn bad_extends_is_a_schema_error() {
    let root = temp_root("badextends");
    let path = root.join("schemas/components/gpio_switch.json");
    let original = fs::read_to_string(&path).unwrap();
    let from = "{\"entity\": [\"id\", \"name\"]}";
    assert!(original.contains(from));
    for (to, needle) in [
        ("{\"nope\": [\"id\"]}", "unknown common fragment `nope`"),
        ("{\"entity\": [\"missing\"]}", "no property `missing`"),
        ("[\"entity\"]", "must be an object"),
    ] {
        fs::write(&path, original.replace(from, to)).unwrap();
        let e = Registry::from_dir(&root.join("schemas")).expect_err("must fail").to_string();
        assert!(e.contains(needle), "{e}");
    }
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn pulse_counter_fixture_is_valid() {
    let r = run(&flow());
    assert!(!r.has_errors(), "{:#?}", r.diagnostics);
}

#[test]
fn pulse_counter_checks() {
    // ESPHome spelling of the enum values; anything else is refused.
    let r = run(&flow().replace("rising_edge: DISABLE", "rising_edge: up"));
    assert!(has_error(&r, "sensor[1].count_mode.rising_edge", ""), "{:#?}", r.diagnostics);
    // The input pin conflicts like any other pin and is range-checked against the board.
    let r = run(&flow().replace("pin: 11", "pin: 10"));
    assert!(has_error(&r, "sensor[1].pin", "already used by `sensor[0].pin`"), "{:#?}", r.diagnostics);
    let r = run(&flow().replace("pin: 11", "pin: 99"));
    assert!(has_error(&r, "sensor[1].pin", "does not exist"), "{:#?}", r.diagnostics);
    // Strapping pins warn (4 is one on the C6).
    let r = run(&flow().replace("pin: 11", "pin: 4"));
    assert!(
        !r.has_errors() && r.diagnostics.iter().any(|d| d.path == "sensor[1].pin" && d.message.contains("strapping")),
        "{:#?}",
        r.diagnostics
    );
    // Own keys: filter range, unknown keys, missing name, total needs a name.
    assert!(run(&flow().replace("internal_filter_us: 5", "internal_filter_us: 50")).has_errors());
    assert!(run(&flow().replace("pull: up", "pull: sideways")).has_errors());
    assert!(run(&flow().replace("    name: Cold water flow\n", "")).has_errors());
    assert!(run(&flow().replace("      name: Hot water pulses", "      label: x")).has_errors());
    assert!(run(&format!("{}    use_pcnt: true\n", flow())).has_errors());
}

#[test]
fn pulse_counter_is_limited_to_the_four_pcnt_units() {
    let extra = "  - platform: pulse_counter\n    id: c{n}\n    name: C{n}\n    pin: {pin}\n";
    let mut yaml = flow();
    for (n, pin) in [(3, 12), (4, 13), (5, 14)] {
        yaml.push_str(&extra.replace("{n}", &n.to_string()).replace("{pin}", &pin.to_string()));
    }
    // 2 + 3 = 5 instances: the fifth is refused by `max_instances`, not at runtime.
    let r = run(&yaml);
    assert!(r.errors().any(|d| d.path == "sensor[4]" && d.message.contains("at most 4")), "{:#?}", r.diagnostics);
}

#[test]
fn pulse_counter_codegen_shares_pcnt_once() {
    let reg = Registry::embedded().unwrap();
    let model = load_and_validate(&reg, &flow()).expect("valid");
    let out = generate(&model, &reg).unwrap();
    assert_eq!(out.matches("pulse_counter::init_shared(p.PCNT)").count(), 1, "{out}");
    let init = out.find("init_shared").unwrap();
    assert!(init < out.find("task_flow_hot(p.GPIO10").unwrap(), "PCNT must be handed over before the first task");
    assert!(out.contains("FallingEdge::Increment") && out.contains("RisingEdge::Disable"), "{out}");
    // Defaults come from the schema (ESPHome: rising INCREMENT, falling DISABLE, 13 us filter, 60 s).
    assert!(out.contains("internal_filter_us: 13") && out.contains("update_interval_s: 60"), "{out}");
}

#[test]
fn scaffold_writes_schema_and_module_for_every_kind() {
    for (kind, dir) in [("sensor", "drivers"), ("binary_sensor", "drivers"), ("switch", "drivers"), ("bus", "bus")] {
        let root = temp_root(&format!("scaffold_{kind}"));
        let id = format!("demo_{kind}");
        let done = new_component(&root, &id, kind).expect("scaffold");
        assert!(done.schema_path.is_file() && done.module_path.is_file());
        assert!(done.module_path.ends_with(Path::new("firmware/src/runtime").join(dir).join(format!("{id}.rs"))));
        assert!(done.steps[0].contains(&format!("pub mod {id};")), "{:?}", done.steps);
        let module = fs::read_to_string(&done.module_path).unwrap();
        assert!(!module.contains("{{"), "unreplaced placeholder in {kind}");
        assert!(module.contains(&id));

        // Picked up by the loader without any other change.
        let reg = Registry::from_dir(&root.join("schemas")).expect("scaffolded schema loads");
        let comp = &reg.components[&id];
        assert_eq!(comp.kind, kind);
        assert_eq!(comp.firmware.as_ref().unwrap().module, format!("runtime::{dir}::{id}"));

        // Refuses to overwrite and refuses a duplicate id.
        let again = new_component(&root, &id, kind).expect_err("exists").to_string();
        assert!(again.contains("already exists"), "{again}");
        let _ = fs::remove_dir_all(&root);
    }
}

#[test]
fn scaffolded_sensor_validates_and_generates() {
    let root = temp_root("scaffold_e2e");
    new_component(&root, "demo", "sensor").unwrap();
    let reg = Registry::from_dir(&root.join("schemas")).unwrap();
    let yaml =
        "board: esp32c6\nname: t\nsensor:\n  - platform: demo\n    id: d1\n    name: Demo\n    unit_of_measurement: x\n";
    let model = load_and_validate(&reg, yaml).expect("scaffolded component validates");
    let out = generate(&model, &reg).unwrap();
    assert!(out.contains("runtime::drivers::demo::run(&CFG_D1)"), "{out}");
    assert!(out.contains("unit_of_measurement: Some(\"x\")"), "{out}");
    // `name` is required by the shared contract.
    let r = validate_str(&reg, &yaml.replace("    name: Demo\n", "")).unwrap();
    assert!(r.has_errors());
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn scaffold_refuses_clashes_and_wrong_roots() {
    let root = temp_root("scaffold_clash");
    // A bus whose id equals the YAML key of an existing bus would shadow it (`i2c:` configs would break).
    let e = new_component(&root, "i2c", "bus").expect_err("clash").to_string();
    assert!(e.contains("clash"), "{e}");
    assert!(!root.join("schemas/components/i2c.json").exists());
    // A directory that is not the add-on folder is refused, nothing is created there.
    let elsewhere = std::env::temp_dir().join(format!("esp_rs_builder_nonexistent_{}", std::process::id()));
    let e = new_component(&elsewhere, "demo", "sensor").expect_err("wrong root").to_string();
    assert!(e.contains("--root"), "{e}");
    assert!(!elsewhere.exists());
    // Without a firmware tree nothing is written either.
    fs::remove_dir_all(root.join("firmware")).unwrap();
    let e = new_component(&root, "demo", "sensor").expect_err("no firmware dir").to_string();
    assert!(e.contains("does not exist"), "{e}");
    assert!(!root.join("schemas/components/demo.json").exists());
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn scaffold_rejects_bad_ids_and_kinds() {
    let root = temp_root("scaffold_bad");
    for id in ["", "Demo", "1x", "a-b", "fn", "type", "wifi"] {
        assert!(new_component(&root, id, "sensor").is_err(), "`{id}` must be refused");
    }
    assert!(new_component(&root, "ok", "light").is_err());
    // Nothing was written by the refusals.
    assert!(!root.join("schemas/components/ok.json").exists());
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn cli_new_component_prints_the_manual_steps() {
    let root = temp_root("cli");
    let exe = env!("CARGO_BIN_EXE_builder-engine");
    let out = std::process::Command::new(exe)
        .args(["new-component", "demo", "--kind", "sensor", "--root"])
        .arg(&root)
        .output()
        .unwrap();
    assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    let text = String::from_utf8_lossy(&out.stdout);
    assert!(text.contains("pub mod demo;") && text.contains("remaining manual steps"), "{text}");
    let missing_kind =
        std::process::Command::new(exe).args(["new-component", "demo2", "--root"]).arg(&root).output().unwrap();
    assert!(!missing_kind.status.success());
    let _ = fs::remove_dir_all(&root);
}
