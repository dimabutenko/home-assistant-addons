//! `!secret <name>` support: the secrets map, its file format and YAML parsing with resolution.
//!
//! A secrets file is a flat YAML map `name: value` (strings only). A device config may use
//! `!secret name` in place of any scalar; it is replaced by the value **after** YAML parsing and
//! **before** schema validation, so the schema checks the real value while diagnostic paths stay
//! those of the written config. Values never appear in diagnostics or errors, only names.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;
use serde_yaml::Value as Yaml;

use crate::error::{EngineError, Report};

/// Longest accepted secret name.
pub const MAX_NAME_LEN: usize = 64;
/// Longest accepted secret value (bytes).
pub const MAX_VALUE_BYTES: usize = 4 * 1024;
/// Largest accepted secrets file (bytes).
pub const MAX_FILE_BYTES: usize = 64 * 1024;
/// Reserved: `/api/secrets/file` is the raw-file endpoint, so no secret may use this name.
pub const RESERVED_NAME: &str = "file";

/// Name -> value. Sorted, so serialisation is stable.
#[derive(Clone, Default, PartialEq, Eq)]
pub struct Secrets(BTreeMap<String, String>);

// Never print values, not even through `{:?}`.
impl std::fmt::Debug for Secrets {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_list().entries(self.0.keys()).finish()
    }
}

/// `[A-Za-z0-9_]+`, at most [`MAX_NAME_LEN`] characters, not [`RESERVED_NAME`].
pub fn check_name(name: &str) -> Result<(), String> {
    if name.is_empty() || name.len() > MAX_NAME_LEN || !name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_') {
        return Err(format!("secret name must match [A-Za-z0-9_]+ and be at most {MAX_NAME_LEN} characters"));
    }
    if name == RESERVED_NAME {
        return Err(format!("secret name \"{RESERVED_NAME}\" is reserved"));
    }
    Ok(())
}

impl Secrets {
    pub fn new() -> Self {
        Self::default()
    }

    /// Parse the text of a secrets file. An empty (or comment-only) file is an empty map.
    /// Errors name the offending key but never contain a value.
    pub fn parse(text: &str) -> Result<Self, String> {
        if text.len() > MAX_FILE_BYTES {
            return Err(format!("secrets file is larger than {MAX_FILE_BYTES} bytes"));
        }
        let root: Yaml = serde_yaml::from_str(text).map_err(|e| format!("secrets file is not valid YAML: {e}"))?;
        let mut out = Secrets::new();
        let map = match root {
            Yaml::Null => return Ok(out),
            Yaml::Mapping(m) => m,
            _ => return Err("secrets file must be a flat map `name: value`".into()),
        };
        for (k, v) in map {
            let Yaml::String(name) = k else {
                return Err("secrets file: every key must be a string".into());
            };
            check_name(&name).map_err(|e| format!("secrets file: `{name}`: {e}"))?;
            let Yaml::String(value) = v else {
                return Err(format!("secrets file: `{name}` must be a string value (quote numbers and booleans)"));
            };
            out.set(&name, value)?;
        }
        Ok(out)
    }

    /// Insert or replace one secret.
    pub fn set(&mut self, name: &str, value: String) -> Result<(), String> {
        check_name(name)?;
        if value.is_empty() {
            return Err(format!("secret `{name}` must not be empty"));
        }
        if value.chars().any(char::is_control) {
            return Err(format!("secret `{name}` must not contain newlines or control characters (strip a trailing newline)"));
        }
        if value.len() > MAX_VALUE_BYTES {
            return Err(format!("secret `{name}` is larger than {MAX_VALUE_BYTES} bytes"));
        }
        self.0.insert(name.to_owned(), value);
        Ok(())
    }

    pub fn remove(&mut self, name: &str) -> bool {
        self.0.remove(name).is_some()
    }

    pub fn get(&self, name: &str) -> Option<&str> {
        self.0.get(name).map(String::as_str)
    }

    /// Names only, sorted.
    pub fn names(&self) -> Vec<String> {
        self.0.keys().cloned().collect()
    }

    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    /// Serialise as a flat YAML map (comments of a hand-written file are not kept).
    pub fn to_yaml(&self) -> Result<String, String> {
        if self.0.is_empty() {
            return Ok(String::new());
        }
        serde_yaml::to_string(&self.0).map_err(|e| e.to_string())
    }
}

/// A parsed device config with every `!secret` resolved.
pub(crate) struct Parsed {
    pub(crate) root: Value,
    /// Resolved values of every `!secret` that was used, sorted and deduplicated.
    pub(crate) used: Vec<String>,
    /// Paths whose value could not be resolved; schema errors at or below them are noise.
    pub(crate) unresolved: Vec<String>,
    /// (path, value) of every resolved tag; the JSON Schema messages quote the value, so they are scrubbed.
    resolved: Vec<(String, String)>,
}

impl Parsed {
    /// Remove noise and leaks from the diagnostics produced after `keep_from` (the tag errors before it stay).
    pub(crate) fn tidy(&self, report: &mut Report, keep_from: usize) {
        let mut i = 0;
        report.diagnostics.retain(|d| {
            let idx = i;
            i += 1;
            idx < keep_from
                || !self.unresolved.iter().any(|p| {
                    d.path == *p || d.path.strip_prefix(p.as_str()).is_some_and(|r| r.starts_with('.') || r.starts_with('['))
                })
        });
        // jsonschema quotes instances as JSON (escaped, inside quotes), also when it reports on a
        // parent object; scrub that form everywhere and the bare form at the secret's own path.
        for d in report.diagnostics.iter_mut().skip(keep_from) {
            for (path, value) in &self.resolved {
                if let Ok(quoted) = serde_json::to_string(value) {
                    d.message = d.message.replace(&quoted, "\"<secret>\"");
                }
                if d.path == *path {
                    d.message = d.message.replace(value.as_str(), "<secret>");
                }
            }
        }
    }
}

/// Parse device YAML and resolve `!secret name` against `secrets`.
/// Problems with a tag (unknown name, bad argument, other tags) are reported in `report` at the
/// path of the tagged value.
pub(crate) fn parse_resolved(text: &str, secrets: &Secrets, report: &mut Report) -> Result<Parsed, EngineError> {
    let yaml: Yaml = serde_yaml::from_str(text).map_err(|e| EngineError::Yaml(e.to_string()))?;
    let mut ctx = Ctx { secrets, report, used: BTreeSet::new(), unresolved: Vec::new(), resolved: Vec::new() };
    let root = convert(&yaml, "", &mut ctx)?;
    Ok(Parsed { root, used: ctx.used.into_iter().collect(), unresolved: ctx.unresolved, resolved: ctx.resolved })
}

struct Ctx<'a> {
    secrets: &'a Secrets,
    report: &'a mut Report,
    used: BTreeSet<String>,
    unresolved: Vec<String>,
    resolved: Vec<(String, String)>,
}

impl Ctx<'_> {
    fn fail(&mut self, path: &str, message: String) -> Value {
        self.report.error(path, message);
        self.unresolved.push(path.to_owned());
        Value::Null
    }
}

fn convert(y: &Yaml, path: &str, ctx: &mut Ctx<'_>) -> Result<Value, EngineError> {
    Ok(match y {
        Yaml::Null => Value::Null,
        Yaml::Bool(b) => Value::Bool(*b),
        Yaml::Number(n) => serde_json::to_value(n).map_err(|e| EngineError::Yaml(e.to_string()))?,
        Yaml::String(s) => Value::String(s.clone()),
        Yaml::Sequence(items) => {
            let mut out = Vec::with_capacity(items.len());
            for (i, item) in items.iter().enumerate() {
                out.push(convert(item, &format!("{path}[{i}]"), ctx)?);
            }
            Value::Array(out)
        }
        Yaml::Mapping(map) => {
            let mut out = serde_json::Map::new();
            for (k, v) in map {
                let Yaml::String(key) = k else {
                    return Err(EngineError::Yaml("mapping keys must be strings".into()));
                };
                let child = if path.is_empty() { key.clone() } else { format!("{path}.{key}") };
                out.insert(key.clone(), convert(v, &child, ctx)?);
            }
            Value::Object(out)
        }
        Yaml::Tagged(t) => {
            if t.tag != "secret" {
                return Ok(ctx.fail(path, format!("unsupported YAML tag `{}`", t.tag)));
            }
            let Yaml::String(name) = &t.value else {
                return Ok(ctx.fail(path, "`!secret` needs a secret name, e.g. `!secret wifi_password`".into()));
            };
            match ctx.secrets.get(name) {
                Some(value) => {
                    ctx.used.insert(value.to_owned());
                    ctx.resolved.push((path.to_owned(), value.to_owned()));
                    Value::String(value.to_owned())
                }
                None => ctx.fail(path, format!("unknown secret \"{name}\"")),
            }
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_are_checked() {
        assert!(check_name("wifi_password").is_ok());
        for bad in ["", "a b", "a-b", "file", "ä", &"x".repeat(65)] {
            assert!(check_name(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn parse_rules() {
        assert!(Secrets::parse("").unwrap().is_empty());
        assert!(Secrets::parse("# only a comment\n").unwrap().is_empty());
        assert_eq!(Secrets::parse("a: b\nc_1: d").unwrap().names(), ["a", "c_1"]);
        for bad in ["- a\n- b", "a: 1", "a: [x]", "a: ''", "bad-name: x", "1: x"] {
            assert!(Secrets::parse(bad).is_err(), "{bad}");
        }
        let err = Secrets::parse("name: 12345").unwrap_err();
        assert!(!err.contains("12345"), "value leaked: {err}");
    }

    #[test]
    fn round_trips_and_debug_hides_values() {
        let mut s = Secrets::new();
        s.set("a", "x: y # z".into()).unwrap();
        s.set("b", "multi \"quoted\" line".into()).unwrap();
        assert_eq!(Secrets::parse(&s.to_yaml().unwrap()).unwrap(), s);
        assert!(!format!("{s:?}").contains("multi"));
    }
}
