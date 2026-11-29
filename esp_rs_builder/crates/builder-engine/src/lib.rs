//! builder-engine: YAML parsing, schema/pin validation, codegen, build driver.
//! Implemented incrementally; see docs/tasks/.

pub mod build;
pub mod codegen;
pub mod error;
pub mod esphome_import;
pub mod model;
pub mod parse;
pub mod scaffold;
pub mod schema;
pub mod secrets;
pub mod validate;

pub use codegen::generate;
pub use error::{Diagnostic, EngineError, Report, Severity};
pub use model::{ComponentModel, DeviceModel, load_and_validate, load_and_validate_with};
pub use parse::{ParseError, parse_marked};
pub use schema::Registry;
pub use secrets::Secrets;
pub use validate::{validate, validate_str, validate_str_with};
