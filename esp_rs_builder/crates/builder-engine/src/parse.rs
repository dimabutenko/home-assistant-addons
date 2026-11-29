//! YAML text -> JSON-shaped config for the UI editor (`POST /api/parse`), task 13.
//!
//! Unlike `secrets::parse_resolved` this does **not** resolve anything: `!secret name` stays a marked
//! value `{"$secret": "name"}` so the UI can show it and write it back. Unknown keys are kept as they are.

use serde_json::{Map, Value};
use serde_yaml::Value as Yaml;

/// The key of the marker object that stands for a `!secret name` tag.
pub const SECRET_MARKER: &str = "$secret";

/// A YAML problem with the position serde_yaml reports (1-based line and column; `None` when unknown).
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct ParseError {
    pub message: String,
    pub line: Option<usize>,
    pub column: Option<usize>,
}

/// Parse device YAML keeping `!secret name` as `{"$secret": "name"}`.
/// Other tags (`!lambda`, ...) and non-string mapping keys are errors, as everywhere else in the engine.
pub fn parse_marked(text: &str) -> Result<Value, ParseError> {
    let yaml: Yaml = serde_yaml::from_str(text).map_err(|e| {
        let loc = e.location();
        // serde_yaml appends " at line L column C" to its message; the position is its own field here.
        let message = e.to_string();
        let message = message.split(" at line ").next().unwrap_or(&message).to_owned();
        ParseError { message, line: loc.as_ref().map(|l| l.line()), column: loc.as_ref().map(|l| l.column()) }
    })?;
    convert(&yaml, "")
}

fn err(message: String) -> ParseError {
    ParseError { message, line: None, column: None }
}

fn convert(y: &Yaml, path: &str) -> Result<Value, ParseError> {
    Ok(match y {
        Yaml::Null => Value::Null,
        Yaml::Bool(b) => Value::Bool(*b),
        Yaml::Number(n) => serde_json::to_value(n).map_err(|e| err(e.to_string()))?,
        Yaml::String(s) => Value::String(s.clone()),
        Yaml::Sequence(items) => {
            let mut out = Vec::with_capacity(items.len());
            for (i, item) in items.iter().enumerate() {
                out.push(convert(item, &format!("{path}[{i}]"))?);
            }
            Value::Array(out)
        }
        Yaml::Mapping(map) => {
            let mut out = Map::new();
            for (k, v) in map {
                let Yaml::String(key) = k else {
                    return Err(err(format!("mapping keys must be strings (at `{}`)", if path.is_empty() { "<root>" } else { path })));
                };
                let child = if path.is_empty() { key.clone() } else { format!("{path}.{key}") };
                out.insert(key.clone(), convert(v, &child)?);
            }
            Value::Object(out)
        }
        Yaml::Tagged(t) => {
            if t.tag != "secret" {
                return Err(err(format!("unsupported YAML tag `{}` at `{path}`", t.tag)));
            }
            let Yaml::String(name) = &t.value else {
                return Err(err(format!("`!secret` needs a secret name at `{path}`")));
            };
            let mut m = Map::new();
            m.insert(SECRET_MARKER.into(), Value::String(name.clone()));
            Value::Object(m)
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn secret_stays_a_marker_and_unknown_keys_are_kept() {
        let v = parse_marked("name: x\nwifi:\n  ssid: a\n  password: !secret wp\n  extra_key: [1, 2]\nmystery:\n  a: 1\n").unwrap();
        assert_eq!(v["wifi"]["password"], json!({"$secret": "wp"}));
        assert_eq!(v["wifi"]["extra_key"], json!([1, 2]));
        assert_eq!(v["mystery"], json!({"a": 1}));
    }

    #[test]
    fn syntax_error_has_a_position() {
        let e = parse_marked("a: 1\nb: [1, 2\nc: 3\n").unwrap_err();
        assert!(e.line.is_some() && e.column.is_some(), "{e:?}");
        assert!(!e.message.contains(" at line "), "{e:?}");
    }

    #[test]
    fn other_tags_and_bad_secret_arguments_are_errors() {
        assert!(parse_marked("a: !lambda x\n").unwrap_err().message.contains("lambda"));
        assert!(parse_marked("a: !secret [1]\n").is_err());
        assert!(parse_marked("1: x\n").is_err());
    }
}
