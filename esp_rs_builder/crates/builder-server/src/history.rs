//! Build history per device (task 19).
//!
//! Layout: `<builds>/<device>/<job>/meta.json` + `build.log` (small, in backups) and `<artifacts>/<job>.bin`
//! (large, outside backups). The device id is the folder name (it is the truth, so a renamed device only needs a
//! folder rename). Everything is read from disk on demand; a corrupt `meta.json` is skipped with a warning.
//! The log is the already redacted live log; `meta.json` holds no user data beyond ids, board and version.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::devices::valid_id;
use crate::jobs::Status;
use crate::secrets::write_atomic;

/// Builds kept per device (the newest successful one is kept on top of these).
pub const KEEP_PER_DEVICE: usize = 10;
/// Firmware images kept on disk, oldest dropped first (the last successful image of each device stays).
pub const MAX_ARTIFACT_BYTES: u64 = 1024 * 1024 * 1024;

const META: &str = "meta.json";
const LOG: &str = "build.log";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Meta {
    pub id: String,
    pub status: Status,
    /// Milliseconds since the Unix epoch.
    pub started: u64,
    pub finished: Option<u64>,
    pub duration_s: Option<u64>,
    pub firmware_size: Option<u64>,
    pub board: String,
    /// Add-on version that ran the build.
    pub version: String,
    /// Why a build ended without a normal result (`interrupted`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

/// A stored build as the API shows it.
#[derive(Debug, Clone, Serialize)]
pub struct BuildInfo {
    #[serde(flatten)]
    pub meta: Meta,
    pub device: String,
    /// The image is still on disk (it may have been pruned by the size cap).
    pub has_firmware: bool,
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
}

pub struct History {
    builds: PathBuf,
    artifacts: PathBuf,
    keep: usize,
    max_artifact_bytes: u64,
    lock: Mutex<()>,
}

fn num(id: &str) -> u64 {
    id.parse().unwrap_or(0)
}

impl History {
    pub fn new(builds: PathBuf, artifacts: PathBuf) -> Self {
        History { builds, artifacts, keep: KEEP_PER_DEVICE, max_artifact_bytes: MAX_ARTIFACT_BYTES, lock: Mutex::new(()) }
    }

    #[must_use]
    pub fn with_limits(mut self, keep: usize, max_artifact_bytes: u64) -> Self {
        self.keep = keep.max(1);
        self.max_artifact_bytes = max_artifact_bytes;
        self
    }

    fn guard(&self) -> std::sync::MutexGuard<'_, ()> {
        self.lock.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    fn job_dir(&self, device: &str, id: &str) -> Option<PathBuf> {
        (valid_id(device) && id.parse::<u64>().is_ok()).then(|| self.builds.join(device).join(id))
    }

    fn artifact(&self, id: &str) -> PathBuf {
        self.artifacts.join(format!("{id}.bin"))
    }

    /// Folder names under `dir` that are directories.
    fn subdirs(dir: &Path) -> Vec<String> {
        let Ok(rd) = std::fs::read_dir(dir) else { return Vec::new() };
        rd.flatten()
            .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
            .filter_map(|e| e.file_name().to_str().map(str::to_owned))
            .collect()
    }

    fn read_meta(path: &Path) -> Option<Meta> {
        let text = std::fs::read_to_string(path).ok()?;
        match serde_json::from_str::<Meta>(&text) {
            Ok(m) => Some(m),
            Err(_) => {
                eprintln!("warning: skipping unreadable build record {}", path.display());
                None
            }
        }
    }

    fn write_meta(&self, device: &str, meta: &Meta) -> Result<(), String> {
        let dir = self.job_dir(device, &meta.id).ok_or("bad build id")?;
        let text = serde_json::to_string_pretty(meta).map_err(|e| e.to_string())?;
        write_atomic(&dir.join(META), &text)
    }

    /// Builds of one device, newest first. Records whose id does not match their folder are skipped.
    fn read_device(&self, device: &str) -> Vec<Meta> {
        let base = self.builds.join(device);
        let mut out: Vec<Meta> = Self::subdirs(&base)
            .into_iter()
            .filter(|id| id.parse::<u64>().is_ok())
            .filter_map(|id| Self::read_meta(&base.join(&id).join(META)).filter(|m| m.id == id))
            .collect();
        out.sort_by_key(|m| std::cmp::Reverse(num(&m.id)));
        out
    }

    fn info(&self, device: &str, meta: Meta) -> BuildInfo {
        let has_firmware = meta.status == Status::Succeeded && self.artifact(&meta.id).is_file();
        BuildInfo { meta, device: device.to_owned(), has_firmware }
    }

    /// On start: builds left `queued`/`running` by a restart become `failed (interrupted)`; returns the highest
    /// job id seen so new ids never collide with stored ones.
    pub fn recover(&self) -> u64 {
        let _g = self.guard();
        let mut max = 0;
        for device in Self::subdirs(&self.builds) {
            if !valid_id(&device) {
                continue;
            }
            let base = self.builds.join(&device);
            for id in Self::subdirs(&base).into_iter().filter(|i| i.parse::<u64>().is_ok()) {
                max = max.max(num(&id));
                let Some(mut meta) = Self::read_meta(&base.join(&id).join(META)) else { continue };
                if !meta.status.is_final() {
                    meta.status = Status::Failed;
                    meta.finished = Some(now_ms());
                    meta.note = Some("interrupted".to_owned());
                    let line = "build interrupted by an add-on restart\n";
                    let _ = write_atomic(&base.join(&id).join(LOG), line);
                    let _ = self.write_meta(&device, &meta);
                }
            }
        }
        max
    }

    /// Record a build that has just started (status `running`), so a reload shows it and a crash is detected.
    pub fn begin(&self, device: &str, id: &str, board: &str, version: &str) -> Result<(), String> {
        let _g = self.guard();
        let meta = Meta {
            id: id.to_owned(),
            status: Status::Running,
            started: now_ms(),
            finished: None,
            duration_s: None,
            firmware_size: None,
            board: board.to_owned(),
            version: version.to_owned(),
            note: None,
        };
        self.write_meta(device, &meta)
    }

    /// Store the result: the redacted log, the final record, a copy of the image; then apply retention.
    /// Returns the stored image path on success (the work-folder image is pruned later).
    pub fn finish(&self, device: &str, id: &str, status: Status, lines: &[String], image: Option<&Path>) -> Result<Option<PathBuf>, String> {
        let _g = self.guard();
        let dir = self.job_dir(device, id).ok_or("bad build id")?;
        let mut meta = Self::read_meta(&dir.join(META)).ok_or("no record of this build")?;
        let mut kept = None;
        if let (Status::Succeeded, Some(image)) = (status, image) {
            let dest = self.artifact(id);
            std::fs::create_dir_all(&self.artifacts).map_err(|e| format!("cannot create artifacts folder: {}", e.kind()))?;
            std::fs::copy(image, &dest).map_err(|e| format!("cannot store the firmware image: {}", e.kind()))?;
            meta.firmware_size = std::fs::metadata(&dest).ok().map(|m| m.len());
            kept = Some(dest);
        }
        let finished = now_ms();
        meta.status = status;
        meta.finished = Some(finished);
        meta.duration_s = Some(finished.saturating_sub(meta.started) / 1000);
        let mut log = lines.join("\n");
        log.push('\n');
        write_atomic(&dir.join(LOG), &log)?;
        self.write_meta(device, &meta)?;
        self.prune(device);
        Ok(kept)
    }

    /// Per device: keep the newest `keep` builds plus the newest successful one. Globally: drop the oldest
    /// images above the size cap (the log and record stay; the last successful image of a device stays).
    fn prune(&self, device: &str) {
        let metas = self.read_device(device);
        let last_ok = metas.iter().find(|m| m.status == Status::Succeeded).map(|m| m.id.clone());
        for m in metas.iter().skip(self.keep).filter(|m| Some(&m.id) != last_ok.as_ref()) {
            self.remove_build(device, &m.id);
        }
        self.enforce_size_cap();
    }

    fn remove_build(&self, device: &str, id: &str) {
        if let Some(dir) = self.job_dir(device, id) {
            let _ = std::fs::remove_dir_all(dir);
            let _ = std::fs::remove_file(self.artifact(id));
        }
    }

    fn enforce_size_cap(&self) {
        // Images of the newest successful build of every device are protected.
        let mut protected = Vec::new();
        for device in Self::subdirs(&self.builds).into_iter().filter(|d| valid_id(d)) {
            if let Some(m) = self.read_device(&device).into_iter().find(|m| m.status == Status::Succeeded) {
                protected.push(m.id);
            }
        }
        let mut files: Vec<(u64, u64, String)> = Vec::new(); // (id number, size, id)
        let Ok(rd) = std::fs::read_dir(&self.artifacts) else { return };
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            let Some(id) = name.strip_suffix(".bin") else { continue };
            if id.parse::<u64>().is_err() {
                continue;
            }
            files.push((num(id), e.metadata().map_or(0, |m| m.len()), id.to_owned()));
        }
        files.sort();
        let mut total: u64 = files.iter().map(|f| f.1).sum();
        for (_, size, id) in files {
            if total <= self.max_artifact_bytes {
                break;
            }
            if protected.contains(&id) {
                continue;
            }
            if std::fs::remove_file(self.artifact(&id)).is_ok() {
                total -= size;
            }
        }
    }

    /// Stored builds of a device, newest first.
    pub fn list(&self, device: &str) -> Vec<BuildInfo> {
        if !valid_id(device) {
            return Vec::new();
        }
        let _g = self.guard();
        self.read_device(device).into_iter().map(|m| self.info(device, m)).collect()
    }

    /// The newest build of a device (any status).
    pub fn last(&self, device: &str) -> Option<Meta> {
        self.list(device).into_iter().next().map(|b| b.meta)
    }

    /// Find a stored build by job id (the device is the folder it lives in).
    pub fn find(&self, id: &str) -> Option<BuildInfo> {
        if id.parse::<u64>().is_err() {
            return None;
        }
        let _g = self.guard();
        for device in Self::subdirs(&self.builds).into_iter().filter(|d| valid_id(d)) {
            if let Some(m) = Self::read_meta(&self.builds.join(&device).join(id).join(META)).filter(|m| m.id == id) {
                return Some(self.info(&device, m));
            }
        }
        None
    }

    pub fn log(&self, id: &str) -> Option<String> {
        let b = self.find(id)?;
        let _g = self.guard();
        std::fs::read_to_string(self.job_dir(&b.device, id)?.join(LOG)).ok()
    }

    /// Image path of a stored successful build, when it is still on disk.
    pub fn firmware(&self, id: &str) -> Option<PathBuf> {
        let b = self.find(id)?;
        (b.has_firmware).then(|| self.artifact(id))
    }

    /// Delete one stored build. `false` when there is none.
    pub fn delete(&self, id: &str) -> bool {
        let Some(b) = self.find(id) else { return false };
        let _g = self.guard();
        self.remove_build(&b.device, id);
        true
    }

    /// The device was deleted: its history goes with it.
    pub fn delete_device(&self, device: &str) {
        if !valid_id(device) {
            return;
        }
        let _g = self.guard();
        for m in self.read_device(device) {
            let _ = std::fs::remove_file(self.artifact(&m.id));
        }
        let _ = std::fs::remove_dir_all(self.builds.join(device));
    }

    /// The device was renamed: move its history (the folder name is the device id).
    pub fn rename_device(&self, from: &str, to: &str) {
        if !valid_id(from) || !valid_id(to) {
            return;
        }
        let _g = self.guard();
        let (src, dst) = (self.builds.join(from), self.builds.join(to));
        if src.is_dir() && !dst.exists() {
            let _ = std::fs::rename(src, dst);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dirs(name: &str) -> (PathBuf, PathBuf) {
        let base = std::env::temp_dir().join(format!("builder-history-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        (base.join("builds"), base.join("artifacts"))
    }

    fn build(h: &History, device: &str, id: u32, status: Status, image: Option<&Path>) {
        let id = id.to_string();
        h.begin(device, &id, "esp32c6", "1.0.0").unwrap();
        h.finish(device, &id, status, &["line one".to_owned(), "line two".to_owned()], image).unwrap();
    }

    fn image(base: &Path, bytes: usize) -> PathBuf {
        std::fs::create_dir_all(base).unwrap();
        let p = base.join(format!("img-{bytes}.bin"));
        std::fs::write(&p, vec![7u8; bytes]).unwrap();
        p
    }

    #[test]
    fn stores_log_record_and_image_and_survives_a_restart() {
        let (b, a) = dirs("store");
        let img = image(&b.with_file_name("work"), 10);
        let h = History::new(b.clone(), a.clone());
        build(&h, "kitchen", 1, Status::Succeeded, Some(&img));
        let again = History::new(b, a);
        let list = again.list("kitchen");
        assert_eq!(list.len(), 1);
        assert!(list[0].has_firmware && list[0].meta.firmware_size == Some(10) && list[0].meta.duration_s.is_some());
        assert_eq!(again.log("1").unwrap(), "line one\nline two\n");
        assert_eq!(std::fs::read(again.firmware("1").unwrap()).unwrap().len(), 10);
        assert_eq!(again.find("1").unwrap().device, "kitchen");
        assert!(again.find("2").is_none() && again.log("2").is_none());
    }

    #[test]
    fn interrupted_builds_are_marked_failed_and_ids_continue() {
        let (b, a) = dirs("interrupted");
        let h = History::new(b.clone(), a.clone());
        h.begin("kitchen", "7", "esp32c6", "1.0.0").unwrap();
        let again = History::new(b, a);
        assert_eq!(again.recover(), 7);
        let m = again.last("kitchen").unwrap();
        assert_eq!((m.status, m.note.as_deref()), (Status::Failed, Some("interrupted")));
        assert!(again.log("7").unwrap().contains("interrupted"));
    }

    #[test]
    fn keeps_the_newest_builds_and_the_last_successful_one() {
        let (b, a) = dirs("retention");
        let img = image(&b.with_file_name("work"), 4);
        let h = History::new(b, a).with_limits(3, u64::MAX);
        build(&h, "kitchen", 1, Status::Succeeded, Some(&img));
        for id in 2..=5 {
            build(&h, "kitchen", id, Status::Failed, None);
        }
        build(&h, "garage", 6, Status::Failed, None);
        let ids: Vec<String> = h.list("kitchen").into_iter().map(|x| x.meta.id).collect();
        assert_eq!(ids, ["5", "4", "3", "1"], "newest 3 plus the last successful build");
        assert!(h.firmware("1").is_some());
        assert_eq!(h.list("garage").len(), 1, "another device is not touched");
        // The 11th build removes the oldest with the default limit.
        let (b2, a2) = dirs("retention-default");
        let h2 = History::new(b2, a2);
        for id in 1..=11 {
            build(&h2, "kitchen", id, Status::Failed, None);
        }
        let ids: Vec<u64> = h2.list("kitchen").into_iter().map(|x| num(&x.meta.id)).collect();
        assert_eq!(ids.len(), KEEP_PER_DEVICE);
        assert_eq!((ids[0], ids[ids.len() - 1]), (11, 2));
    }

    #[test]
    fn size_cap_drops_the_oldest_images_but_keeps_the_last_one() {
        let (b, a) = dirs("cap");
        let img = image(&b.with_file_name("work"), 10);
        let h = History::new(b, a).with_limits(10, 25);
        for id in 1..=4 {
            build(&h, "kitchen", id, Status::Succeeded, Some(&img));
        }
        let has: Vec<(String, bool)> = h.list("kitchen").into_iter().map(|x| (x.meta.id, x.has_firmware)).collect();
        assert_eq!(has, [("4".into(), true), ("3".into(), true), ("2".into(), false), ("1".into(), false)]);
        assert!(h.log("1").is_some(), "the log stays when the image goes");
    }

    #[test]
    fn corrupt_records_and_foreign_names_are_skipped() {
        let (b, a) = dirs("corrupt");
        let img = image(&b.with_file_name("work"), 3);
        let h = History::new(b.clone(), a);
        build(&h, "kitchen", 1, Status::Succeeded, Some(&img));
        std::fs::create_dir_all(b.join("kitchen").join("2")).unwrap();
        std::fs::write(b.join("kitchen").join("2").join(META), "{not json").unwrap();
        std::fs::create_dir_all(b.join("kitchen").join("abc")).unwrap();
        std::fs::create_dir_all(b.join("Bad Name").join("3")).unwrap();
        assert_eq!(h.list("kitchen").len(), 1);
        assert!(h.find("2").is_none());
        assert_eq!(h.recover(), 2);
    }

    #[test]
    fn delete_and_rename_follow_the_device() {
        let (b, a) = dirs("follow");
        let img = image(&b.with_file_name("work"), 3);
        let h = History::new(b, a);
        build(&h, "kitchen", 1, Status::Succeeded, Some(&img));
        h.rename_device("kitchen", "pantry");
        assert!(h.list("kitchen").is_empty());
        assert_eq!(h.find("1").unwrap().device, "pantry");
        assert!(h.delete("1") && !h.delete("1"));
        build(&h, "pantry", 2, Status::Succeeded, Some(&img));
        h.delete_device("pantry");
        assert!(h.find("2").is_none() && h.firmware("2").is_none());
    }
}
