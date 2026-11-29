//! Embeds every `schemas/{boards,components,common}/*.json` into the binary: a new schema file is picked up
//! by rebuilding, with no edit in `crates/` (task 10). Writes `$OUT_DIR/embedded_schemas.rs`.

use std::fmt::Write as _;
use std::path::{Path, PathBuf};

fn list(dir: &Path) -> Vec<(String, PathBuf)> {
    let mut out = Vec::new();
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) == Some("json") {
                if let Some(name) = path.file_stem().and_then(|s| s.to_str()) {
                    out.push((name.to_owned(), path));
                }
            }
        }
    }
    out.sort();
    out
}

fn main() {
    let manifest = PathBuf::from(std::env::var_os("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR"));
    let schemas = manifest.join("../../schemas");
    let mut src = String::new();
    for (konst, sub) in [("EMBEDDED_BOARDS", "boards"), ("EMBEDDED_COMPONENTS", "components"), ("EMBEDDED_COMMON", "common")] {
        let dir = schemas.join(sub);
        // Re-run when files are added to / removed from / changed in the directory.
        println!("cargo:rerun-if-changed={}", dir.display());
        let _ = writeln!(src, "pub const {konst}: &[(&str, &str)] = &[");
        for (name, path) in list(&dir) {
            println!("cargo:rerun-if-changed={}", path.display());
            let abs = path.to_string_lossy().replace('\\', "/");
            let _ = writeln!(src, "    ({name:?}, include_str!({abs:?})),");
        }
        let _ = writeln!(src, "];");
    }
    let out = PathBuf::from(std::env::var_os("OUT_DIR").expect("OUT_DIR")).join("embedded_schemas.rs");
    std::fs::write(out, src).expect("write embedded_schemas.rs");
    println!("cargo:rerun-if-changed=build.rs");
}
