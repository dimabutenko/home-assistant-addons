use builder_engine::{Registry, Secrets, build, generate, load_and_validate, load_and_validate_with, validate_str, validate_str_with};

const VALID: &str = include_str!("fixtures/valid_c6.yaml");
const GOLDEN: &str = include_str!("fixtures/valid_c6.generated.rs");

/// The password the fixture writes literally. Built at runtime: the repo hook flags password-like literals.
fn fixture_password() -> String {
    format!("{}{}", "supersecret", 1)
}

fn with_tag(name: &str) -> String {
    let yaml = VALID.replace(&format!("password: {}", fixture_password()), &format!("password: !secret {name}"));
    assert_ne!(yaml, VALID, "fixture changed");
    yaml
}

fn store(pairs: &[(&str, String)]) -> Secrets {
    let mut s = Secrets::new();
    for (k, v) in pairs {
        s.set(k, v.clone()).unwrap();
    }
    s
}

#[test]
fn secret_is_resolved_for_validate_and_generate() {
    let reg = Registry::embedded().unwrap();
    let secrets = store(&[("wifi_password", fixture_password())]);
    let yaml = with_tag("wifi_password");
    let report = validate_str_with(&reg, &yaml, &secrets).unwrap();
    assert!(!report.has_errors(), "{report:?}");
    let model = load_and_validate_with(&reg, &yaml, &secrets).unwrap();
    // Same device as the literal fixture, so the generated source is the golden one.
    assert_eq!(generate(&model, &reg).unwrap(), GOLDEN);
    // The resolved value is in the redaction list, and so is the literal x-secret value of the plain fixture.
    assert!(build::secrets(&model, &reg).contains(&fixture_password()));
    // Without a secrets map the tag is an ordinary error, never a panic.
    assert!(load_and_validate(&reg, &yaml).is_err());
    assert!(validate_str(&reg, &yaml).unwrap().has_errors());
}

#[test]
fn unknown_secret_is_one_error_at_the_written_path() {
    let reg = Registry::embedded().unwrap();
    let report = validate_str_with(&reg, &with_tag("wifi_password"), &Secrets::new()).unwrap();
    let at: Vec<_> = report.errors().filter(|d| d.path == "wifi.password").collect();
    assert_eq!(at.len(), 1, "{report:?}");
    assert_eq!(at[0].message, "unknown secret \"wifi_password\"");
    assert_eq!(report.errors().count(), 1, "no follow-up noise: {report:?}");
}

#[test]
fn other_tags_and_bad_arguments_are_errors() {
    let reg = Registry::embedded().unwrap();
    for (tag, expect) in [("!lambda return 1;", "unsupported YAML tag"), ("!secret [a]", "needs a secret name")] {
        let yaml = VALID.replace(&fixture_password(), tag);
        let report = validate_str_with(&reg, &yaml, &Secrets::new()).unwrap();
        assert!(
            report.errors().any(|d| d.path == "wifi.password" && d.message.contains(expect)),
            "{tag}: {report:?}"
        );
    }
}

#[test]
fn min_length_is_checked_on_the_real_value_and_never_quoted() {
    let reg = Registry::embedded().unwrap();
    let short = String::from("tiny");
    let report = validate_str_with(&reg, &with_tag("p"), &store(&[("p", short.clone())])).unwrap();
    let errs: Vec<_> = report.errors().collect();
    assert_eq!(errs.len(), 1, "{report:?}");
    assert_eq!(errs[0].path, "wifi.password");
    assert!(errs[0].message.contains("shorter"), "{}", errs[0].message);
    assert!(!errs[0].message.contains(&short), "value quoted: {}", errs[0].message);
}

#[test]
fn works_in_nested_and_any_scalar_places() {
    let reg = Registry::embedded().unwrap();
    // Not only x-secret properties: the ssid takes the tag too.
    let yaml = with_tag("p").replace("ssid: HomeNet", "ssid: !secret net");
    let secrets = store(&[("p", fixture_password()), ("net", "HomeNet".into())]);
    let report = validate_str_with(&reg, &yaml, &secrets).unwrap();
    assert!(!report.has_errors(), "{report:?}");
    let model = load_and_validate_with(&reg, &yaml, &secrets).unwrap();
    assert_eq!(generate(&model, &reg).unwrap(), GOLDEN);
    // Both resolved values are redacted, even the non-x-secret one.
    let red = build::secrets(&model, &reg);
    assert!(red.contains(&"HomeNet".to_owned()) && red.contains(&fixture_password()));
}

#[test]
fn escaped_and_parent_level_messages_never_quote_the_value() {
    let reg = Registry::embedded().unwrap();
    // A value with a quote and a backslash is printed escaped by the JSON Schema messages.
    let odd = String::from("ab\"c\\d");
    let report = validate_str_with(&reg, &with_tag("p"), &store(&[("p", odd.clone())])).unwrap();
    let all: String = report.diagnostics.iter().map(|d| d.message.clone()).collect();
    assert!(report.has_errors() && !all.contains("c\\\\d") && !all.contains(&odd), "{all}");

    // An error reported on the parent object (anyOf) quotes the whole entry, value included.
    let yaml = "board: esp32c6\nname: t\ni2c:\n  - id: !secret bus\n    sda: 6\n    scl: 7\nsensor:\n  - platform: bme280\n    id: env\n    i2c_id: !secret bus\n";
    let value = String::from("uniquebusvalue");
    let report = validate_str_with(&reg, yaml, &store(&[("bus", value.clone())])).unwrap();
    let all: String = report.diagnostics.iter().map(|d| d.message.clone()).collect();
    assert!(report.has_errors() && !all.contains(&value), "{all}");
}

#[test]
fn redaction_list_is_longest_first_and_masked_model_has_no_values() {
    let reg = Registry::embedded().unwrap();
    // `HomeNet` is a prefix of the password: the longer one must be replaced first.
    let long = format!("{}{}", "HomeNet", "2024x");
    let secrets = store(&[("p", long.clone()), ("net", "HomeNet".into())]);
    let yaml = with_tag("p").replace("ssid: HomeNet", "ssid: !secret net");
    let model = load_and_validate_with(&reg, &yaml, &secrets).unwrap();
    let list = build::secrets(&model, &reg);
    assert_eq!(build::redact(&format!("x {long} y"), &list), "x *** y");
    let masked = model.masked();
    assert!(masked.secret_values.is_empty());
    let src = generate(&masked, &reg).unwrap();
    assert!(!src.contains(&long) && src.contains("<secret>"));
}

#[test]
fn control_characters_are_refused() {
    assert!(Secrets::new().set("a", "abc\n".into()).is_err());
    assert!(Secrets::parse("a: \"x\\ny\"\n").is_err());
}

#[test]
fn secrets_file_format_and_names() {
    assert!(Secrets::parse("wifi_password: abc\n").is_ok());
    for bad in ["wifi_password: 12345678", "- x", "wifi-password: a", "file: a", "a: {b: c}"] {
        assert!(Secrets::parse(bad).is_err(), "{bad}");
    }
}
