use std::path::PathBuf;
use std::process::ExitCode;

use builder_engine::{EngineError, Registry, Secrets, esphome_import, generate, load_and_validate_with, scaffold, validate_str_with};

const DEFAULT_OUT: &str = "firmware/src/generated.rs";

fn registry() -> Result<Registry, EngineError> {
    match std::env::var_os("BUILDER_SCHEMAS_DIR") {
        Some(dir) => Registry::from_dir(&PathBuf::from(dir)),
        None => Registry::embedded(),
    }
}

fn read(file: &str) -> Result<String, EngineError> {
    std::fs::read_to_string(file).map_err(|e| EngineError::Io {
        path: file.to_owned(),
        source: e,
    })
}

/// Secrets for `!secret`: the file named by `BUILDER_SECRETS_FILE`, or none.
fn secrets() -> Result<Secrets, EngineError> {
    let Some(path) = std::env::var_os("BUILDER_SECRETS_FILE") else { return Ok(Secrets::new()) };
    let path = path.to_string_lossy().into_owned();
    Secrets::parse(&read(&path)?).map_err(EngineError::Yaml)
}

/// Print all diagnostics; returns `true` when there are no errors.
fn check(reg: &Registry, file: &str, text: &str) -> Result<bool, EngineError> {
    let report = validate_str_with(reg, text, &secrets()?)?;
    for d in &report.diagnostics {
        eprintln!("{d}");
    }
    if report.has_errors() {
        eprintln!("{file}: validation failed");
    }
    Ok(!report.has_errors())
}

fn run(args: &[String]) -> Result<bool, EngineError> {
    match args {
        [cmd, file] if cmd == "validate" => {
            let text = read(file)?;
            let ok = check(&registry()?, file, &text)?;
            if ok {
                println!("{file}: OK");
            }
            Ok(ok)
        }
        [cmd, file, rest @ ..] if cmd == "generate" => {
            let out = match rest {
                [] => DEFAULT_OUT,
                [flag, path] if flag == "-o" => path.as_str(),
                _ => return Ok(usage(false)),
            };
            let text = read(file)?;
            let reg = registry()?;
            if !check(&reg, file, &text)? {
                eprintln!("{file}: generation refused");
                return Ok(false);
            }
            let Ok(model) = load_and_validate_with(&reg, &text, &secrets()?) else {
                return Err(EngineError::Codegen("config became invalid between validation passes".into()));
            };
            let source = generate(&model, &reg)?;
            std::fs::write(out, source).map_err(|e| EngineError::Io {
                path: out.to_owned(),
                source: e,
            })?;
            println!("{file}: generated {out}");
            Ok(true)
        }
        [cmd, id, rest @ ..] if cmd == "new-component" => {
            let (mut kind, mut root) = (None, PathBuf::from("."));
            let mut it = rest.iter();
            while let Some(flag) = it.next() {
                match (flag.as_str(), it.next()) {
                    ("--kind", Some(v)) => kind = Some(v.as_str()),
                    ("--root", Some(v)) => root = PathBuf::from(v),
                    _ => return Ok(usage(false)),
                }
            }
            let Some(kind) = kind else { return Ok(usage(false)) };
            let done = scaffold::new_component(&root, id, kind)?;
            println!("wrote {}", done.schema_path.display());
            println!("wrote {}", done.module_path.display());
            println!("remaining manual steps:");
            for (i, step) in done.steps.iter().enumerate() {
                println!("  {}. {step}", i + 1);
            }
            Ok(true)
        }
        [cmd, rest @ ..] if cmd == "import-esphome" => import_esphome(rest),
        _ => Ok(usage(args.is_empty())),
    }
}

/// `import-esphome --from <schema dir> --esphome-version <v> [--out <schemas dir>] [--kind <k>] [--list] [--id <id>] <name[.domain]>...`
fn import_esphome(args: &[String]) -> Result<bool, EngineError> {
    let (mut from, mut out, mut version, mut kind, mut list, mut id) = (None, PathBuf::from("schemas"), None, None, false, None);
    let mut specs = Vec::new();
    let mut it = args.iter();
    while let Some(arg) = it.next() {
        let flag = arg.as_str();
        if matches!(flag, "--from" | "--out" | "--esphome-version" | "--kind" | "--id") && it.as_slice().is_empty() {
            eprintln!("error: {flag} needs a value");
            return Ok(false);
        }
        match flag {
            "--from" => from = it.next().map(PathBuf::from),
            "--out" => out = it.next().map(PathBuf::from).unwrap_or(out),
            "--esphome-version" => version = it.next().cloned(),
            "--kind" => kind = it.next().cloned(),
            "--list" => list = true,
            "--id" => id = it.next().cloned(),
            flag if flag.starts_with("--") => return Ok(usage(false)),
            spec => specs.push(spec.to_owned()),
        }
    }
    let (Some(from), Some(esphome_version)) = (from, version) else { return Ok(usage(false)) };
    if specs.is_empty() {
        return Ok(usage(false));
    }
    let opts = esphome_import::Options { from, out, esphome_version, kind, list, id };
    for done in esphome_import::import(&opts, &specs)? {
        println!("wrote {} ({} unsupported notes)", done.path.display(), done.notes);
    }
    Ok(true)
}

fn usage(ok: bool) -> bool {
    println!("builder-engine {}", env!("CARGO_PKG_VERSION"));
    println!("usage: builder-engine validate <config.yaml>");
    println!("       builder-engine generate <config.yaml> [-o {DEFAULT_OUT}]");
    println!("       builder-engine new-component <id> --kind <sensor|binary_sensor|switch|bus> [--root <repo dir>]");
    println!("       builder-engine import-esphome --from <esphome schema dir> --esphome-version <v> [--out schemas] [--kind <kind>] [--list] [--id <id>] <name[.domain]>...");
    println!("env:   BUILDER_SCHEMAS_DIR=<dir> to use schemas from disk instead of the embedded copy");
    println!("       BUILDER_SECRETS_FILE=<file> secrets.yaml used to resolve `!secret name`");
    ok
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match run(&args) {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::from(1),
        Err(e) => {
            eprintln!("error: {e}");
            ExitCode::from(2)
        }
    }
}
