use std::fs;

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
        if !is_dir {
            let extension = entry_path
                .extension()
                .and_then(|value| value.to_str())
                .map(|value| value.to_ascii_lowercase());
            if !matches!(extension.as_deref(), Some("md") | Some("markdown")) {
                continue;
            }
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

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .invoke_handler(tauri::generate_handler![
            read_markdown_file,
            write_markdown_file,
            list_directory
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
}
