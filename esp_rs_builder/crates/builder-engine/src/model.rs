//! Typed IR between validation and codegen.

use serde_json::Value;

use crate::error::Report;
use crate::schema::Registry;
use crate::secrets::{Secrets, parse_resolved};
use crate::validate::{collect_instances, validate_into};

/// A validated device: the board plus every declared component in stable order
/// (yaml key alphabetically, then declaration order).
#[derive(Debug, Clone, PartialEq)]
pub struct DeviceModel {
    pub board: String,
    pub name: String,
    pub components: Vec<ComponentModel>,
    /// Resolved values of every `!secret` the config used (for redaction; never log them).
    pub secret_values: Vec<String>,
}

/// One declared component occurrence.
#[derive(Debug, Clone, PartialEq)]
pub struct ComponentModel {
    /// Component schema id (`bme280`, `wifi`, ...).
    pub component: String,
    /// YAML path of the entry (`sensor[0]`, `wifi`).
    pub path: String,
    /// The entry with every `!secret` replaced by its value (defaults are applied by codegen from the schema).
    pub config: Value,
}

impl DeviceModel {
    /// A copy where every string equal to a resolved `!secret` value is replaced by `<secret>`,
    /// for output that is shown to the user (generated-source preview). Builds use the real model.
    #[must_use]
    pub fn masked(&self) -> DeviceModel {
        fn mask(v: &Value, secrets: &[String]) -> Value {
            match v {
                Value::String(s) if secrets.contains(s) => Value::String("<secret>".into()),
                Value::Array(a) => Value::Array(a.iter().map(|x| mask(x, secrets)).collect()),
                Value::Object(m) => Value::Object(m.iter().map(|(k, x)| (k.clone(), mask(x, secrets))).collect()),
                other => other.clone(),
            }
        }
        let mut out = self.clone();
        for c in &mut out.components {
            c.config = mask(&c.config, &self.secret_values);
        }
        out.secret_values.clear();
        out
    }
}

/// Parse and validate YAML text; returns the model only when there are no validation errors.
/// Warnings are not part of the result; call [`crate::validate_str`] to see them.
/// `!secret` is unresolvable here; use [`load_and_validate_with`].
pub fn load_and_validate(reg: &Registry, text: &str) -> Result<DeviceModel, Report> {
    load_and_validate_with(reg, text, &Secrets::new())
}

/// Like [`load_and_validate`], resolving `!secret name` against `secrets`.
pub fn load_and_validate_with(reg: &Registry, text: &str, secrets: &Secrets) -> Result<DeviceModel, Report> {
    let mut report = Report::default();
    let parsed = match parse_resolved(text, secrets, &mut report) {
        Ok(p) => p,
        Err(e) => {
            let mut report = Report::default();
            report.error("", e.to_string());
            return Err(report);
        }
    };
    let tag_errors = report.diagnostics.len();
    validate_into(reg, &parsed.root, &mut report);
    parsed.tidy(&mut report, tag_errors);
    if report.has_errors() {
        return Err(report);
    }
    let mut scratch = Report::default();
    let map = parsed.root.as_object().cloned().unwrap_or_default();
    let components = collect_instances(reg, &map, &mut scratch)
        .into_iter()
        .map(|i| ComponentModel {
            component: i.comp.id.clone(),
            path: i.path,
            config: i.cfg.clone(),
        })
        .collect();
    let text_of = |key: &str| map.get(key).and_then(Value::as_str).unwrap_or_default().to_owned();
    Ok(DeviceModel {
        board: text_of("board"),
        name: text_of("name"),
        components,
        secret_values: parsed.used,
    })
}
