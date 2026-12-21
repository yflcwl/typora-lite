use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};

fn is_markdown_path(path: &Path) -> bool {
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_ascii_lowercase());
    matches!(extension.as_deref(), Some("md") | Some("markdown"))
}

fn find_startup_file<I>(args: I) -> Option<String>
where
    I: IntoIterator<Item = OsString>,
{
    for arg in args {
        let value = arg.to_string_lossy();
        if value.starts_with('-') {
            continue;
        }
        let path = PathBuf::from(&*value);
        if path.is_file() && is_markdown_path(&path) {
            return Some(path.to_string_lossy().into_owned());
        }
    }
    None
}

#[derive(Debug, serde::Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DirEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
}

#[tauri::command]
fn read_markdown_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|error| error.to_string())
}

#[tauri::command]
fn write_markdown_file(path: String, content: String) -> Result<(), String> {
    fs::write(&path, content).map_err(|error| error.to_string())
}

#[tauri::command]
fn list_directory(path: String) -> Result<Vec<DirEntry>, String> {
    let mut entries = Vec::new();
    for entry_result in fs::read_dir(&path).map_err(|error| error.to_string())? {
        let entry = entry_result.map_err(|error| error.to_string())?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') {
            continue;
        }
        let entry_path = entry.path();
        let is_dir = entry_path.is_dir();
        if !is_dir && !is_markdown_path(&entry_path) {
            continue;
        }
        entries.push(DirEntry {
            name,
            path: entry_path.to_string_lossy().into_owned(),
            is_dir,
        });
    }
    entries.sort_by(|left, right| {
        (!left.is_dir, left.name.to_lowercase()).cmp(&(!right.is_dir, right.name.to_lowercase()))
    });
    Ok(entries)
}

#[tauri::command]
fn get_startup_file() -> Option<String> {
    find_startup_file(std::env::args_os().skip(1))
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .invoke_handler(tauri::generate_handler![
            read_markdown_file,
            write_markdown_file,
            list_directory,
            get_startup_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::Path;
    use tempfile::tempdir;

    #[test]
    fn writes_and_reads_utf8_text() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("note.md");
        let content = "# 标题\n\n正文 😀";

        write_markdown_file(path.to_string_lossy().into_owned(), content.to_string()).unwrap();

        assert_eq!(
            read_markdown_file(path.to_string_lossy().into_owned()).unwrap(),
            content
        );
    }

    #[test]
    fn read_missing_file_returns_error() {
        let dir = tempdir().unwrap();
        let missing = dir.path().join("missing.md");

        assert!(read_markdown_file(missing.to_string_lossy().into_owned()).is_err());
    }

    #[test]
    fn write_missing_parent_returns_error() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("missing").join("note.md");

        assert!(write_markdown_file(path.to_string_lossy().into_owned(), "x".to_string()).is_err());
    }

    #[test]
    fn list_directory_filters_and_sorts() {
        let dir = tempdir().unwrap();
        fs::create_dir(dir.path().join("b-dir")).unwrap();
        fs::create_dir(dir.path().join("A-dir")).unwrap();
        fs::create_dir(dir.path().join(".git")).unwrap();
        fs::write(dir.path().join("note.md"), "").unwrap();
        fs::write(dir.path().join("README.MD"), "").unwrap();
        fs::write(dir.path().join("doc.markdown"), "").unwrap();
        fs::write(dir.path().join("image.png"), "").unwrap();
        fs::write(dir.path().join(".hidden.md"), "").unwrap();

        let entries = list_directory(dir.path().to_string_lossy().into_owned()).unwrap();
        let summary: Vec<(&str, bool)> = entries
            .iter()
            .map(|entry| (entry.name.as_str(), entry.is_dir))
            .collect();

        assert_eq!(
            summary,
            vec![
                ("A-dir", true),
                ("b-dir", true),
                ("doc.markdown", false),
                ("note.md", false),
                ("README.MD", false),
            ]
        );
        assert!(entries
            .iter()
            .all(|entry| Path::new(&entry.path).is_absolute()));
        let json = serde_json::to_value(&entries[0]).unwrap();
        assert_eq!(json["isDir"], true);
    }

    #[test]
    fn list_directory_missing_path_returns_error() {
        let dir = tempdir().unwrap();
        let missing = dir.path().join("does-not-exist");

        assert!(list_directory(missing.to_string_lossy().into_owned()).is_err());
    }

    #[test]
    fn finds_markdown_file_in_startup_args() {
        let dir = tempdir().unwrap();
        let note = dir.path().join("笔记.md");
        fs::write(&note, "# 标题").unwrap();
        let other = dir.path().join("image.png");
        fs::write(&other, "").unwrap();

        let args = vec![
            OsString::from("--some-flag"),
            other.to_string_lossy().into_owned().into(),
            dir.path().to_string_lossy().into_owned().into(),
            note.to_string_lossy().into_owned().into(),
        ];

        assert_eq!(
            find_startup_file(args),
            Some(note.to_string_lossy().into_owned())
        );
    }

    #[test]
    fn ignores_non_markdown_startup_args() {
        let dir = tempdir().unwrap();
        let missing = dir.path().join("missing.md");
        let other = dir.path().join("note.txt");
        fs::write(&other, "").unwrap();

        let args = vec![
            missing.to_string_lossy().into_owned().into(),
            other.to_string_lossy().into_owned().into(),
        ];

        assert_eq!(find_startup_file(args), None);
    }
}
