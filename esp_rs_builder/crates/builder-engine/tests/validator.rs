use builder_engine::{Registry, Report, Severity, validate_str};

const VALID: &str = include_str!("fixtures/valid_c6.yaml");

fn run(yaml: &str) -> Report {
    let reg = Registry::embedded().expect("embedded schemas load");
    validate_str(&reg, yaml).expect("yaml parses")
}

fn has_error(r: &Report, path: &str, needle: &str) -> bool {
    r.errors().any(|d| d.path == path && d.message.contains(needle))
}

#[test]
fn valid_config_passes() {
    let r = run(VALID);
    assert!(!r.has_errors(), "{:#?}", r.diagnostics);
}

#[test]
fn pin_conflict() {
    let r = run(&VALID.replace("pin: 11", "pin: 10"));
    assert!(has_error(&r, "switch[0].pin", "already used by `binary_sensor[0].pin`"), "{:#?}", r.diagnostics);
}

#[test]
fn bad_capability() {
    // Strip `output` from GPIO10 in the board schema: the switch must be rejected.
    let mut reg = Registry::embedded().expect("embedded schemas load");
    let board = reg.boards.get_mut("esp32c6").expect("c6 board");
    for pin in board.pins.iter_mut().filter(|p| p.gpio == 10) {
        pin.caps.retain(|c| c != "output");
    }
    let r = validate_str(&reg, VALID).expect("yaml parses");
    assert!(has_error(&r, "switch[0].pin", "lacks capability `output`"), "{:#?}", r.diagnostics);
}

#[test]
fn nonexistent_gpio() {
    let r = run(&VALID.replace("pin: 11", "pin: 99"));
    assert!(has_error(&r, "binary_sensor[0].pin", "does not exist"), "{:#?}", r.diagnostics);
}

#[test]
fn flash_pin_is_error_and_strapping_is_warning() {
    let r = run(&VALID.replace("pin: 10", "pin: 24"));
    assert!(has_error(&r, "switch[0].pin", "not usable"), "{:#?}", r.diagnostics);
    let r = run(&VALID.replace("pin: 10", "pin: 9"));
    assert!(!r.has_errors(), "{:#?}", r.diagnostics);
    assert!(r
        .diagnostics
        .iter()
        .any(|d| d.severity == Severity::Warning && d.path == "switch[0].pin"));
}

#[test]
fn unknown_bus_ref() {
    let r = run(&VALID.replace("i2c_id: bus0", "i2c_id: nope"));
    assert!(has_error(&r, "sensor[0].i2c_id", "unknown i2c_bus id `nope`"), "{:#?}", r.diagnostics);
}

#[test]
fn schema_violation_has_yaml_path() {
    let r = run(&VALID.replace("broker: 192.168.1.10", "broker: x\n  port: 70000"));
    assert!(r.errors().any(|d| d.path == "mqtt.port"), "{:#?}", r.diagnostics);
    let r = run(&VALID.replace("      name: Temperature", "      name: \"\""));
    assert!(r.errors().any(|d| d.path == "sensor[0].temperature.name"), "{:#?}", r.diagnostics);
}

#[test]
fn unknown_board_and_key() {
    let r = run(&VALID.replace("esp32c6", "esp32x"));
    assert!(r.errors().any(|d| d.path == "board"));
    let r = run(&format!("{VALID}\nbogus: 1\n"));
    assert!(r.errors().any(|d| d.path == "bogus"));
}

// ---- boards: chip vs development board (task 09) ----

const XIAO: &str = "name: xiao\nboard: xiao_esp32c6\nswitch:\n  - platform: gpio\n    id: relay\n    name: Relay\n    pin: 22\n";

#[test]
fn xiao_board_resolves_to_the_c6_target() {
    let reg = Registry::embedded().expect("embedded schemas load");
    let (xiao, c6) = (&reg.boards["xiao_esp32c6"], &reg.boards["esp32c6"]);
    assert_eq!((&xiao.chip, &xiao.target, &xiao.feature), (&c6.chip, &c6.target, &c6.feature));
    assert_eq!(xiao.label, "Seeed XIAO ESP32-C6");
    assert_eq!(c6.label, "ESP32-C6");
    assert!(xiao.wifi);
    // Capabilities are inherited from the chip.
    assert_eq!(xiao.pin(22).expect("D4").caps, c6.pin(22).expect("gpio22").caps);
    assert_eq!(xiao.raw["pins"][0]["ui"]["side"], "left");
}

#[test]
fn xiao_labels_map_to_gpios() {
    let reg = Registry::embedded().expect("embedded schemas load");
    let xiao = &reg.boards["xiao_esp32c6"];
    let want = [
        ("D0", 0), ("D1", 1), ("D2", 2), ("D3", 21), ("D4", 22), ("D5", 23),
        ("D6", 16), ("D7", 17), ("D8", 19), ("D9", 20), ("D10", 18),
    ];
    for (label, gpio) in want {
        let pin = xiao.pins.iter().find(|p| p.label.as_deref() == Some(label)).expect(label);
        assert_eq!(pin.gpio, gpio, "{label}");
    }
    assert_eq!(xiao.pins.iter().filter(|p| p.label.is_some()).count(), 11);
    assert!(xiao.onboard.iter().any(|o| o.id == "user_led" && o.gpio == 15 && o.active_low));
    assert!(xiao.onboard.iter().any(|o| o.id == "boot_button" && o.gpio == 9));
}

#[test]
fn xiao_valid_config_passes() {
    let r = run(XIAO);
    assert!(!r.has_errors(), "{:#?}", r.diagnostics);
}

#[test]
fn xiao_pin_not_broken_out_is_error() {
    let r = run(&XIAO.replace("pin: 22", "pin: 10")); // valid chip GPIO, not on the XIAO
    assert!(has_error(&r, "switch[0].pin", "does not exist on board `xiao_esp32c6`"), "{:#?}", r.diagnostics);
    let r = run(&XIAO.replace("pin: 22", "pin: 8")); // strapping pin that is not on the headers
    assert!(has_error(&r, "switch[0].pin", "does not exist"), "{:#?}", r.diagnostics);
    let r = run(&XIAO.replace("pin: 22", "pin: 12")); // USB D-, used by the board
    assert!(has_error(&r, "switch[0].pin", "USB D-"), "{:#?}", r.diagnostics);
}

#[test]
fn xiao_rf_switch_pin_is_error_with_reason() {
    let r = run(&XIAO.replace("pin: 22", "pin: 3"));
    assert!(has_error(&r, "switch[0].pin", "RF switch power"), "{:#?}", r.diagnostics);
    let r = run(&XIAO.replace("pin: 22", "pin: 14"));
    assert!(has_error(&r, "switch[0].pin", "not usable"), "{:#?}", r.diagnostics);
}

#[test]
fn xiao_onboard_led_is_usable_with_a_warning() {
    let r = run(&XIAO.replace("pin: 22", "pin: 15"));
    assert!(!r.has_errors(), "{:#?}", r.diagnostics);
    assert!(
        r.diagnostics.iter().any(|d| d.severity == Severity::Warning && d.message.contains("on-board `user_led`")),
        "{:#?}",
        r.diagnostics
    );
}

#[test]
fn chip_level_boards_are_unchanged() {
    let reg = Registry::embedded().expect("embedded schemas load");
    for id in ["esp32c6", "esp32s3"] {
        let b = &reg.boards[id];
        assert_eq!(b.label, b.chip);
        assert!(b.pins.iter().all(|p| p.label.is_none()));
        assert!(b.onboard.is_empty() && b.reserved.is_empty());
    }
    assert!(!run(VALID).has_errors());
}

#[test]
fn board_schema_errors_are_reported() {
    use std::fs;
    let dir = std::env::temp_dir().join(format!("esp_rs_builder_boards_{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(dir.join("boards")).unwrap();
    fs::create_dir_all(dir.join("components")).unwrap();
    let chip = include_str!("../../../schemas/boards/esp32c6.json");
    fs::write(dir.join("boards/esp32c6.json"), chip).unwrap();
    let load = |board: &str| {
        fs::write(dir.join("boards/b.json"), board).unwrap();
        Registry::from_dir(&dir).err().map(|e| e.to_string())
    };
    let pin = r#"{"gpio":0,"label":"A","ui":{"side":"left","x":0,"y":0}}"#;
    let ok = format!(r#"{{"id":"b","chip_base":"esp32c6","pins":[{pin}]}}"#);
    assert!(load(&ok).is_none());
    let e = load(&format!(r#"{{"id":"b","chip_base":"nope","pins":[{pin}]}}"#)).expect("unknown base");
    assert!(e.contains("chip_base `nope`"), "{e}");
    let e = load(&format!(r#"{{"id":"b","chip_base":"esp32c6","target":"x","pins":[{pin}]}}"#)).expect("inherited key");
    assert!(e.contains("inherited"), "{e}");
    let e = load(r#"{"id":"b","chip_base":"esp32c6","pins":[{"gpio":99,"ui":{}}]}"#).expect("bad gpio");
    assert!(e.contains("GPIO99"), "{e}");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn from_dir_matches_embedded_schemas() {
    // Production (the Docker image) loads `from_dir`; tests use `embedded`. Both must agree.
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../schemas");
    let (disk, emb) = (Registry::from_dir(&dir).expect("from_dir"), Registry::embedded().expect("embedded"));
    assert_eq!(disk.boards.keys().collect::<Vec<_>>(), emb.boards.keys().collect::<Vec<_>>());
    for (id, b) in &disk.boards {
        assert_eq!(b.raw, emb.boards[id].raw, "{id}");
    }
    assert_eq!(disk.components.keys().collect::<Vec<_>>(), emb.components.keys().collect::<Vec<_>>());
    for (id, c) in &disk.components {
        assert_eq!(c.raw, emb.components[id].raw, "{id}");
    }
    assert_eq!(disk.common, emb.common);
}

#[test]
fn xiao_does_not_inherit_chip_defaults_and_warns_about_active_low() {
    let reg = Registry::embedded().expect("embedded schemas load");
    assert!(reg.boards["xiao_esp32c6"].raw.get("defaults").is_none());
    let r = run(&XIAO.replace("pin: 22", "pin: 15"));
    assert!(r.diagnostics.iter().any(|d| d.message.contains("active low")), "{:#?}", r.diagnostics);
}

#[test]
fn board_files_cannot_replace_or_malform_boards() {
    use std::fs;
    let dir = std::env::temp_dir().join(format!("esp_rs_builder_boards2_{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(dir.join("boards")).unwrap();
    fs::create_dir_all(dir.join("components")).unwrap();
    fs::write(dir.join("boards/esp32c6.json"), include_str!("../../../schemas/boards/esp32c6.json")).unwrap();
    let load = |board: &str| {
        fs::write(dir.join("boards/b.json"), board).unwrap();
        Registry::from_dir(&dir).err().map(|e| e.to_string())
    };
    let pin = r#"{"gpio":0,"label":"A","ui":{"side":"left","x":0,"y":0}}"#;
    let e = load(&format!(r#"{{"chip_base":"esp32c6","pins":[{pin}]}}"#)).expect("missing id");
    assert!(e.contains("needs its own"), "{e}");
    let e = load(&format!(r#"{{"id":"esp32c6","chip_base":"esp32c6","pins":[{pin}]}}"#)).expect("duplicate id");
    assert!(e.contains("duplicate board id"), "{e}");
    let e = load(r#"{"id":"b","chip_base":"esp32c6"}"#).expect("no pins");
    assert!(e.contains("needs `pins`"), "{e}");
    let e = load(r#"{"id":"b","chip_base":"esp32c6","pins":{}}"#).expect("pins not array");
    assert!(e.contains("must be an array"), "{e}");
    let e = load(r#"{"id":"b","chip_base":"esp32c6","pins":[{"gpio":0,"ui":{},"flags":"usb"}]}"#).expect("flags string");
    assert!(e.contains("must be an array"), "{e}");
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn board_catalog_keys_are_served_and_checked() {
    use std::fs;
    let reg = Registry::embedded().expect("embedded schemas load");
    let xiao = &reg.boards["xiao_esp32c6"].raw;
    assert_eq!(xiao["featured"], true);
    assert!(xiao["tags"].as_array().is_some_and(|t| !t.is_empty()));
    assert!(xiao["url"].as_str().is_some_and(|u| u.starts_with("https://")));
    assert!(reg.boards["esp32c6"].raw.get("featured").is_none());

    let dir = std::env::temp_dir().join(format!("esp_rs_builder_boards3_{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(dir.join("boards")).unwrap();
    fs::create_dir_all(dir.join("components")).unwrap();
    fs::write(dir.join("boards/esp32c6.json"), include_str!("../../../schemas/boards/esp32c6.json")).unwrap();
    let load = |extra: &str| {
        let pin = r#"{"gpio":0,"label":"A","ui":{"side":"left","x":0,"y":0}}"#;
        fs::write(dir.join("boards/b.json"), format!(r#"{{"id":"b","chip_base":"esp32c6",{extra}"pins":[{pin}]}}"#)).unwrap();
        Registry::from_dir(&dir).map_err(|e| e.to_string())
    };
    let ok = load(r#""featured":true,"tags":["a"],"image":"x.png","url":"https://e.x","#).expect("valid catalog keys");
    assert_eq!(ok.boards["b"].raw["tags"][0], "a");
    for (extra, msg) in [
        (r#""featured":"yes","#, "`featured` must be a boolean"),
        (r#""tags":"a","#, "`tags` must be an array of strings"),
        (r#""tags":[1],"#, "`tags` must be an array of strings"),
        (r#""image":3,"#, "`image` must be a string"),
        (r#""url":[],"#, "`url` must be a string"),
    ] {
        let e = load(extra).map(|_| ()).expect_err(extra);
        assert!(e.contains(msg), "{extra}: {e}");
    }
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn fixed_pins_are_served_checked_and_never_gpio() {
    use std::fs;
    let reg = Registry::embedded().expect("embedded schemas load");
    let fixed = reg.boards["xiao_esp32c6"].raw["fixed"].as_array().expect("fixed served").clone();
    let labels: Vec<_> = fixed.iter().map(|f| f["label"].as_str().unwrap()).collect();
    assert_eq!(labels, ["5V", "GND", "3V3"]);
    assert!(reg.boards["esp32c6"].raw.get("fixed").is_none());
    // A fixed pin is not a GPIO: no board pin carries its label.
    assert!(reg.boards["xiao_esp32c6"].pins.iter().all(|p| !labels.contains(&p.label.as_deref().unwrap_or(""))));

    let dir = std::env::temp_dir().join(format!("esp_rs_builder_boards4_{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(dir.join("boards")).unwrap();
    fs::create_dir_all(dir.join("components")).unwrap();
    fs::write(dir.join("boards/esp32c6.json"), include_str!("../../../schemas/boards/esp32c6.json")).unwrap();
    let load = |fixed: &str| {
        let pin = r#"{"gpio":0,"label":"A","flags":["pad"],"ui":{"side":"left","x":0,"y":0}}"#;
        fs::write(dir.join("boards/b.json"), format!(r#"{{"id":"b","chip_base":"esp32c6","fixed":{fixed},"pins":[{pin}]}}"#)).unwrap();
        Registry::from_dir(&dir).map_err(|e| e.to_string())
    };
    let ui = r#""ui":{"side":"left","x":0,"y":20}"#;
    let ok = load(&format!(r#"[{{"id":"a","label":"5V","kind":"power",{ui}}}]"#)).expect("valid fixed");
    assert_eq!(ok.boards["b"].raw["fixed"][0]["kind"], "power");
    for (fixed, msg) in [
        (r#"{}"#.to_string(), "`fixed` must be an array"),
        (format!(r#"[{{"label":"5V","kind":"power",{ui}}}]"#), "without a string `id`"),
        (format!(r#"[{{"id":"a","label":"5V","kind":"power",{ui}}},{{"id":"a","label":"G","kind":"ground",{ui}}}]"#), "listed twice"),
        (format!(r#"[{{"id":"a","gpio":4,"label":"X","kind":"power",{ui}}}]"#), "must not have `gpio`"),
        (format!(r#"[{{"id":"a","kind":"power",{ui}}}]"#), "needs a string `label`"),
        (format!(r#"[{{"id":"a","label":"X","kind":"magic",{ui}}}]"#), "`kind` must be one of"),
        (r#"[{"id":"a","label":"X","kind":"power"}]"#.to_string(), "has no `ui`"),
    ] {
        let e = load(&fixed).map(|_| ()).expect_err(&fixed);
        assert!(e.contains(msg), "{fixed}: {e}");
    }
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn extra_pad_gpio_gives_a_soldering_warning() {
    let mut reg = Registry::embedded().expect("embedded schemas load");
    let xiao = reg.boards.get_mut("xiao_esp32c6").unwrap();
    xiao.pins.iter_mut().find(|p| p.gpio == 22).unwrap().flags.push("pad".into());
    let r = validate_str(&reg, XIAO).expect("yaml parses");
    assert!(!r.has_errors(), "{:#?}", r.diagnostics);
    assert!(r.diagnostics.iter().any(|d| d.severity == Severity::Warning && d.message.contains("needs soldering")), "{:#?}", r.diagnostics);
}

#[test]
fn status_led_is_a_real_component() {
    let r = run("board: esp32c6\nname: t\nstatus_led:\n  pin: 3\n");
    assert!(!r.has_errors(), "{:#?}", r.diagnostics);
    assert!(!r.diagnostics.iter().any(|d| d.message.contains("not implemented")), "{:#?}", r.diagnostics);
}

#[test]
fn status_led_pin_checks() {
    // Same pin as the binary sensor of the fixture.
    let r = run(&VALID.replace("status_led:\n  pin: 3", "status_led:\n  pin: 11"));
    assert!(r.errors().any(|d| d.path == "status_led.pin" && d.message.contains("already used")), "{:#?}", r.diagnostics);
    let r = run(&VALID.replace("status_led:\n  pin: 3", "status_led:\n  pin: 99"));
    assert!(has_error(&r, "status_led.pin", "does not exist"), "{:#?}", r.diagnostics);
    // Unknown option / wrong type.
    let r = run("board: esp32c6\nname: t\nstatus_led:\n  pin: 3\n  blink: fast\n");
    assert!(r.has_errors());
}

#[test]
fn status_led_on_the_onboard_led_is_not_warned_about() {
    // The on-board LED is the intended place for a status LED (the wizard writes it): no `onboard` warning.
    let r = run("board: xiao_esp32c6\nname: t\nstatus_led:\n  pin: 15\n  inverted: true\n");
    assert!(!r.has_errors(), "{:#?}", r.diagnostics);
    assert!(!r.diagnostics.iter().any(|d| d.message.contains("wired to")), "{:#?}", r.diagnostics);
}
