//! Persistent `secrets.yaml`: a flat `name: value` map on disk (mode `0600` on Unix, atomic writes).
//!
//! Errors returned from here mention names and paths, never values.

use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use builder_engine::Secrets;

pub struct SecretStore {
    path: PathBuf,
    /// Serialises read-modify-write cycles (the file is tiny; no await while held).
    lock: Mutex<()>,
}

impl SecretStore {
    pub fn new(path: PathBuf) -> Self {
        SecretStore { path, lock: Mutex::new(()) }
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Create an empty file when missing (first start).
    pub fn ensure_exists(&self) -> Result<(), String> {
        let _g = self.guard();
        if self.path.exists() {
            return Ok(());
        }
        self.write("")
    }

    /// The parsed secrets; a missing file is an empty map.
    pub fn load(&self) -> Result<Secrets, String> {
        let _g = self.guard();
        Secrets::parse(&self.read()?)
    }

    /// The raw file text (the only place values leave the store).
    pub fn raw(&self) -> Result<String, String> {
        let _g = self.guard();
        self.read()
    }

    /// Validate `text` as a secrets file and store it unchanged.
    pub fn put_raw(&self, text: &str) -> Result<(), String> {
        Secrets::parse(text)?;
        let _g = self.guard();
        self.write(text)
    }

    pub fn put(&self, name: &str, value: String) -> Result<(), String> {
        let _g = self.guard();
        let mut all = Secrets::parse(&self.read()?)?;
        all.set(name, value)?;
        let text = all.to_yaml()?;
        if text.len() > builder_engine::secrets::MAX_FILE_BYTES {
            return Err(format!("secrets file would exceed {} bytes; delete unused secrets first", builder_engine::secrets::MAX_FILE_BYTES));
        }
        self.write(&text)
    }

    /// `Ok(false)` when there was no such secret.
    pub fn delete(&self, name: &str) -> Result<bool, String> {
        let _g = self.guard();
        let mut all = Secrets::parse(&self.read()?)?;
        if !all.remove(name) {
            return Ok(false);
        }
        self.write(&all.to_yaml()?)?;
        Ok(true)
    }

    fn guard(&self) -> std::sync::MutexGuard<'_, ()> {
        self.lock.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    fn read(&self) -> Result<String, String> {
        match std::fs::read_to_string(&self.path) {
            Ok(t) => Ok(t),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(String::new()),
            Err(e) => Err(format!("cannot read {}: {}", self.path.display(), e.kind())),
        }
    }

    fn write(&self, text: &str) -> Result<(), String> {
        write_atomic(&self.path, text)
    }
}

/// Temp file next to the target (owner-only from the start), fsync, rename over it. Creates the folder.
/// Errors name the path, never the content.
pub(crate) fn write_atomic(path: &Path, text: &str) -> Result<(), String> {
    let fail = |what: &str, e: std::io::Error| format!("cannot {what} {}: {}", path.display(), e.kind());
    let mut tmp = path.to_path_buf().into_os_string();
    tmp.push(".tmp");
    let tmp = PathBuf::from(tmp);
    if let Some(dir) = path.parent().filter(|d| !d.as_os_str().is_empty()) {
        std::fs::create_dir_all(dir).map_err(|e| fail("create folder for", e))?;
    }
    let mut opts = std::fs::OpenOptions::new();
    opts.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }
    let mut f = opts.open(&tmp).map_err(|e| fail("write", e))?;
    #[cfg(unix)]
    {
        // A leftover temp file may predate the mode; force it.
        use std::os::unix::fs::PermissionsExt;
        f.set_permissions(std::fs::Permissions::from_mode(0o600)).map_err(|e| fail("protect", e))?;
    }
    f.write_all(text.as_bytes()).and_then(|()| f.sync_all()).map_err(|e| fail("write", e))?;
    drop(f);
    std::fs::rename(&tmp, path).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        fail("replace", e)
    })
}
