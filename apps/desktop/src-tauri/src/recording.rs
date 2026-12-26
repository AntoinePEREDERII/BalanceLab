//! Saves a `.blrec` recording where the person chooses (REC-01). The webview
//! gets no file access: it hands over the text, and only the file picked in the
//! system dialog is written.

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::{fs, io};

use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

use crate::error::NativeError;

const COMMAND: &str = "recording_save";

/// Asks where to save, then writes. Returns `false` when the dialog is cancelled.
///
/// # Errors
///
/// [`NativeError::Storage`] when the file cannot be written.
#[allow(
    clippy::needless_pass_by_value,
    reason = "Tauri deserialises command arguments into owned values"
)]
#[tauri::command(async)]
pub fn recording_save(app: AppHandle, name: String, text: String) -> Result<bool, NativeError> {
    let Some(chosen) = app
        .dialog()
        .file()
        .set_file_name(name)
        .add_filter("BalanceLab", &["blrec"])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let path = chosen
        .into_path()
        .map_err(|e| NativeError::storage(COMMAND, e.to_string()))?;
    write_whole(&path, text.as_bytes())
        .map_err(|e| NativeError::storage(COMMAND, e.to_string()))?;
    Ok(true)
}

/// Writes next to the target, then renames: a full disk never leaves half a
/// recording under the chosen name, nor destroys the file it replaces.
fn write_whole(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let part = part_path(path);
    let written = fs::File::create(&part)
        .and_then(|mut file| {
            io::Write::write_all(&mut file, bytes)?;
            file.sync_all()
        })
        .and_then(|()| fs::rename(&part, path));
    if written.is_err() {
        let _ = fs::remove_file(&part);
    }
    written
}

fn part_path(path: &Path) -> PathBuf {
    let mut name = path.file_name().map_or_else(OsString::new, OsString::from);
    name.push(".part");
    path.with_file_name(name)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> io::Result<PathBuf> {
        let dir = std::env::temp_dir().join(format!("balancelab-{name}-{}", std::process::id()));
        fs::create_dir_all(&dir)?;
        Ok(dir)
    }

    #[test]
    fn writes_the_whole_file_and_replaces_an_old_one() -> io::Result<()> {
        let dir = temp_dir("save")?;
        let path = dir.join("a.blrec");
        write_whole(&path, b"first, longer")?;
        write_whole(&path, b"second")?;
        assert_eq!(fs::read(&path)?, b"second");
        assert!(!part_path(&path).exists());
        fs::remove_dir_all(dir)
    }

    #[test]
    fn a_failed_write_reports_the_error_and_leaves_nothing() -> io::Result<()> {
        let dir = temp_dir("fail")?;
        let path = dir.join("missing-folder").join("a.blrec");
        assert!(write_whole(&path, b"x").is_err());
        assert!(!path.exists() && !part_path(&path).exists());
        fs::remove_dir_all(dir)
    }

    #[test]
    fn storage_error_serialises_as_the_ui_expects() {
        let json =
            serde_json::to_value(NativeError::storage(COMMAND, "disk full")).unwrap_or_default();
        assert_eq!(
            json,
            serde_json::json!({
                "kind": "storage", "command": "recording_save", "message": "disk full"
            })
        );
    }
}
