//! Device store: one `<id>.yaml` file per saved device in a folder (`/data/devices` in the image).
//!
//! The store keeps the bytes it was given (no parsing, no normalising); drafts that do not validate are fine.
//! Ids are `[a-z0-9][a-z0-9-]{0,62}` and are checked before they are ever joined to a path.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

use crate::secrets::write_atomic;

/// At most this many devices.
pub const MAX_DEVICES: usize = 200;
/// At most this many bytes of YAML in total.
pub const MAX_TOTAL_BYTES: u64 = 8 * 1024 * 1024;

#[derive(Debug, PartialEq, Eq)]
pub enum StoreError {
    BadId,
    NotFound,
    Exists,
    /// Too many devices or too much data.
    Full(&'static str),
    Io(String),
}

pub type Result<T> = std::result::Result<T, StoreError>;

/// A device as seen on disk, before the YAML is looked at.
pub struct Entry {
    pub id: String,
    pub text: Option<String>,
    /// Milliseconds since the Unix epoch.
    pub modified: u64,
}

pub struct DeviceStore {
    dir: PathBuf,
    /// Serialises every operation (the folder is small; no await while held).
    lock: Mutex<()>,
}

/// `[a-z0-9][a-z0-9-]{0,62}`: lowercase only, so the file name is the same on every file system.
pub fn valid_id(id: &str) -> bool {
    let b = id.as_bytes();
    (1..=63).contains(&b.len())
        && (b[0].is_ascii_lowercase() || b[0].is_ascii_digit())
        && b.iter().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'-')
}

fn io(path: &Path, what: &str, e: &std::io::Error) -> StoreError {
    StoreError::Io(format!("cannot {what} {}: {}", path.display(), e.kind()))
}

impl DeviceStore {
    pub fn new(dir: PathBuf) -> Self {
        DeviceStore { dir, lock: Mutex::new(()) }
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    /// Create the folder when missing (first start).
    pub fn ensure_exists(&self) -> Result<()> {
        std::fs::create_dir_all(&self.dir).map_err(|e| io(&self.dir, "create", &e))
    }

    fn guard(&self) -> std::sync::MutexGuard<'_, ()> {
        self.lock.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    /// Only called with an id that passed `valid_id`.
    fn path(&self, id: &str) -> Result<PathBuf> {
        if !valid_id(id) {
            return Err(StoreError::BadId);
        }
        Ok(self.dir.join(format!("{id}.yaml")))
    }

    /// `(id, size)` of every `<id>.yaml` file; stray files and odd names are ignored.
    fn files(&self) -> Result<Vec<(String, u64)>> {
        let rd = match std::fs::read_dir(&self.dir) {
            Ok(rd) => rd,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
            Err(e) => return Err(io(&self.dir, "read", &e)),
        };
        let mut out = Vec::new();
        for item in rd.flatten() {
            let Some(name) = item.file_name().to_str().map(str::to_owned) else { continue };
            let Some(id) = name.strip_suffix(".yaml") else { continue };
            let Ok(meta) = item.metadata() else { continue };
            if meta.is_file() && valid_id(id) {
                out.push((id.to_owned(), meta.len()));
            }
        }
        Ok(out)
    }

    /// Every device with its text (`None` when the file is unreadable or not UTF-8), newest first.
    pub fn list(&self) -> Result<Vec<Entry>> {
        let _g = self.guard();
        let mut out = Vec::new();
        for (id, size) in self.files()? {
            let path = self.path(&id)?;
            let modified = std::fs::metadata(&path)
                .and_then(|m| m.modified())
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX));
            let text = if size > crate::MAX_YAML_BYTES as u64 { None } else { std::fs::read_to_string(&path).ok() };
            out.push(Entry { id, text, modified });
        }
        out.sort_by(|a, b| b.modified.cmp(&a.modified).then_with(|| a.id.cmp(&b.id)));
        Ok(out)
    }

    pub fn read(&self, id: &str) -> Result<String> {
        let path = self.path(id)?;
        let _g = self.guard();
        std::fs::read_to_string(&path).map_err(|e| match e.kind() {
            std::io::ErrorKind::NotFound => StoreError::NotFound,
            _ => io(&path, "read", &e),
        })
    }

    /// Room for `new_len` bytes under `id` (a replaced file's old size is not counted twice).
    fn check_room(&self, files: &[(String, u64)], id: &str, new_len: u64) -> Result<()> {
        let existing = files.iter().find(|(i, _)| i == id).map(|(_, s)| *s);
        if existing.is_none() && files.len() >= MAX_DEVICES {
            return Err(StoreError::Full("too many devices (200 at most); delete unused ones first"));
        }
        let total: u64 = files.iter().map(|(_, s)| *s).sum::<u64>() - existing.unwrap_or(0) + new_len;
        if total > MAX_TOTAL_BYTES {
            return Err(StoreError::Full("the device folder would exceed 8 MiB; delete unused devices first"));
        }
        Ok(())
    }

    pub fn put(&self, id: &str, text: &str) -> Result<()> {
        let path = self.path(id)?;
        let _g = self.guard();
        self.check_room(&self.files()?, id, text.len() as u64)?;
        write_atomic(&path, text).map_err(StoreError::Io)
    }

    pub fn delete(&self, id: &str) -> Result<()> {
        let path = self.path(id)?;
        let _g = self.guard();
        std::fs::remove_file(&path).map_err(|e| match e.kind() {
            std::io::ErrorKind::NotFound => StoreError::NotFound,
            _ => io(&path, "delete", &e),
        })
    }

    /// Move `from` to `to`; `to` must not exist.
    pub fn rename(&self, from: &str, to: &str) -> Result<()> {
        let (src, dst) = (self.path(from)?, self.path(to)?);
        let _g = self.guard();
        if !src.is_file() {
            return Err(StoreError::NotFound);
        }
        if dst.exists() {
            return Err(StoreError::Exists);
        }
        std::fs::rename(&src, &dst).map_err(|e| io(&src, "rename", &e))
    }

    /// Copy `from` to the new `to`; `to` must not exist.
    pub fn clone_to(&self, from: &str, to: &str) -> Result<()> {
        let (src, dst) = (self.path(from)?, self.path(to)?);
        let _g = self.guard();
        let text = std::fs::read_to_string(&src).map_err(|e| match e.kind() {
            std::io::ErrorKind::NotFound => StoreError::NotFound,
            _ => io(&src, "read", &e),
        })?;
        if dst.exists() {
            return Err(StoreError::Exists);
        }
        self.check_room(&self.files()?, to, text.len() as u64)?;
        write_atomic(&dst, &text).map_err(StoreError::Io)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store(name: &str) -> DeviceStore {
        let dir = std::env::temp_dir().join(format!("devices-unit-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        DeviceStore::new(dir)
    }

    #[test]
    fn ids() {
        for ok in ["a", "0", "living-room", "con", "a-", &"a".repeat(63)] {
            assert!(valid_id(ok), "{ok}");
        }
        for bad in ["", "-a", "A", "a_b", "..", "a/b", "a\\b", "a.b", "é", "a b", &"a".repeat(64)] {
            assert!(!valid_id(bad), "{bad}");
        }
    }

    #[test]
    fn roundtrip_is_byte_exact_and_restart_safe() {
        let s = store("rt");
        let text = "board: esp32c6\r\nname: x # comment\n\n  weird: [1,\n";
        s.put("x", text).unwrap();
        assert_eq!(s.read("x").unwrap(), text);
        let again = DeviceStore::new(s.dir().to_path_buf());
        assert_eq!(again.read("x").unwrap(), text);
        assert_eq!(again.list().unwrap().len(), 1);
        std::fs::remove_dir_all(s.dir()).unwrap();
    }

    #[test]
    fn atomic_write_leaves_no_temp_file_and_stray_files_are_ignored() {
        let s = store("tmp");
        s.put("a", "one").unwrap();
        s.put("a", "two").unwrap();
        std::fs::write(s.dir().join("notes.txt"), "x").unwrap();
        std::fs::write(s.dir().join("Bad.yaml"), "x").unwrap();
        let names: Vec<_> = std::fs::read_dir(s.dir()).unwrap().flatten().map(|e| e.file_name().into_string().unwrap()).collect();
        assert!(!names.iter().any(|n| n.ends_with(".tmp")), "{names:?}");
        let ids: Vec<_> = s.list().unwrap().into_iter().map(|e| e.id).collect();
        assert_eq!(ids, ["a"]);
        std::fs::remove_dir_all(s.dir()).unwrap();
    }

    #[test]
    fn rename_clone_delete_and_errors() {
        let s = store("ops");
        assert_eq!(s.read("..").unwrap_err(), StoreError::BadId);
        assert_eq!(s.read("nope").unwrap_err(), StoreError::NotFound);
        assert_eq!(s.delete("nope").unwrap_err(), StoreError::NotFound);
        s.put("a", "A").unwrap();
        s.put("b", "B").unwrap();
        assert_eq!(s.rename("a", "b").unwrap_err(), StoreError::Exists);
        assert_eq!(s.rename("zz", "c").unwrap_err(), StoreError::NotFound);
        assert_eq!(s.rename("a", "../c").unwrap_err(), StoreError::BadId);
        s.rename("a", "c").unwrap();
        assert_eq!(s.read("a").unwrap_err(), StoreError::NotFound);
        assert_eq!(s.read("c").unwrap(), "A");
        assert_eq!(s.clone_to("c", "b").unwrap_err(), StoreError::Exists);
        s.clone_to("c", "d").unwrap();
        assert_eq!((s.read("c").unwrap(), s.read("d").unwrap()), ("A".into(), "A".into()));
        s.delete("d").unwrap();
        assert_eq!(s.list().unwrap().len(), 2);
        std::fs::remove_dir_all(s.dir()).unwrap();
    }

    #[test]
    fn list_is_newest_first() {
        let s = store("order");
        for id in ["a", "b", "c"] {
            s.put(id, id).unwrap();
        }
        let base = std::time::SystemTime::now();
        for (id, back) in [("a", 10), ("b", 30), ("c", 20)] {
            let f = std::fs::File::options().write(true).open(s.dir().join(format!("{id}.yaml"))).unwrap();
            f.set_modified(base - std::time::Duration::from_secs(back)).unwrap();
        }
        let ids: Vec<_> = s.list().unwrap().into_iter().map(|e| e.id).collect();
        assert_eq!(ids, ["a", "c", "b"]);
        std::fs::remove_dir_all(s.dir()).unwrap();
    }

    #[test]
    fn limits() {
        let s = store("limits");
        for i in 0..MAX_DEVICES {
            s.put(&format!("d{i}"), "x").unwrap();
        }
        assert!(matches!(s.put("extra", "x"), Err(StoreError::Full(_))));
        assert!(matches!(s.clone_to("d0", "extra"), Err(StoreError::Full(_))));
        s.put("d0", "replaced").unwrap(); // replacing needs no new slot
        std::fs::remove_dir_all(s.dir()).unwrap();

        let s = store("bytes");
        let big = "x".repeat(crate::MAX_YAML_BYTES);
        for i in 0..32 {
            s.put(&format!("big{i}"), &big).unwrap();
        }
        assert!(matches!(s.put("more", "x"), Err(StoreError::Full(_))));
        s.put("big0", "small").unwrap();
        std::fs::remove_dir_all(s.dir()).unwrap();
    }
}
