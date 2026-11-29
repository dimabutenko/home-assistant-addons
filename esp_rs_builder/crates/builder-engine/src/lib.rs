//! builder-engine: YAML parsing, schema/pin validation, codegen, build driver.
//! Implemented incrementally; see docs/tasks/.

pub mod build;
pub mod codegen;
pub mod error;
pub mod esphome_import;
pub mod model;
pub mod scaffold;
pub mod schema;
pub mod validate;

pub use codegen::generate;
pub use error::{Diagnostic, EngineError, Report, Severity};
pub use model::{ComponentModel, DeviceModel, load_and_validate};
pub use schema::Registry;
pub use validate::{validate, validate_str};
