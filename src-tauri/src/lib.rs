use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};

const IMAGE_EXTENSIONS: [&str; 8] = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "ico"];

fn is_markdown_path(path: &Path) -> bool {
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_ascii_lowercase());
    matches!(extension.as_deref(), Some("md") | Some("markdown"))
}

fn is_image_path(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .map(|value| IMAGE_EXTENSIONS.contains(&value.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn hex_value(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

fn percent_decode(value: &str) -> String {
    let bytes = value.as_bytes();
    let mut decoded = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' && index + 2 < bytes.len() {
            if let (Some(high), Some(low)) =
                (hex_value(bytes[index + 1]), hex_value(bytes[index + 2]))
            {
                decoded.push((high << 4) | low);
                index += 3;
                continue;
            }
        }
        decoded.push(bytes[index]);
        index += 1;
    }
    String::from_utf8_lossy(&decoded).into_owned()
}

fn sanitize_name_component(value: &str) -> String {
    value
        .chars()
        .map(|character| {
            if character.is_control()
                || character.is_whitespace()
                || matches!(
                    character,
                    '<' | '>'
                        | ':'
                        | '"'
                        | '/'
                        | '\\'
                        | '|'
                        | '?'
                        | '*'
                        | '('
                        | ')'
                        | '['
                        | ']'
                        | '#'
                        | '%'
                )
            {
                '_'
            } else {
                character
            }
        })
        .collect()
}

fn sanitize_image_file_name(file_name: &str) -> Result<String, String> {
    let last_segment = Path::new(file_name)
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "无效的图片文件名".to_string())?;
    let (stem, extension) = last_segment
        .rsplit_once('.')
        .ok_or_else(|| "缺少图片扩展名".to_string())?;
    let extension = extension.to_ascii_lowercase();
    if !IMAGE_EXTENSIONS.contains(&extension.as_str()) {
        return Err(format!("不支持的图片格式：{extension}"));
    }
    let sanitized_stem = sanitize_name_component(stem);
    if sanitized_stem.is_empty() {
        return Err("图片文件名为空".to_string());
    }
    Ok(format!("{sanitized_stem}.{extension}"))
}

fn save_image_bytes(document_path: &str, file_name: &str, bytes: &[u8]) -> Result<String, String> {
    let doc_path = Path::new(document_path);
    let parent = doc_path
        .parent()
        .filter(|value| !value.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    let doc_stem = doc_path
        .file_stem()
        .and_then(|value| value.to_str())
        .filter(|value| !value.is_empty())
        .ok_or_else(|| "无效的文档路径".to_string())?;
    let dir_name = format!("{}.assets", sanitize_name_component(doc_stem));
    let dir_path = parent.join(&dir_name);
    fs::create_dir_all(&dir_path).map_err(|error| error.to_string())?;
    let sanitized = sanitize_image_file_name(file_name)?;
    let (stem, extension) = sanitized.rsplit_once('.').unwrap();
    let mut target = dir_path.join(&sanitized);
    let mut index = 1;
    while target.exists() {
        target = dir_path.join(format!("{stem}-{index}.{extension}"));
        index += 1;
    }
    fs::write(&target, bytes).map_err(|error| error.to_string())?;
    let final_name = target
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "无效的图片文件名".to_string())?;
    Ok(format!("./{dir_name}/{final_name}"))
}

fn read_image_bytes(document_path: &str, image_src: &str) -> Result<Vec<u8>, String> {
    let image_src = image_src.trim();
    if image_src.is_empty() {
        return Err("图片路径为空".to_string());
    }
    let lower = image_src.to_ascii_lowercase();
    if lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("data:")
        || lower.starts_with("blob:")
        || lower.starts_with("file:")
        || image_src.starts_with("\\\\")
        || image_src.starts_with("//")
    {
        return Err("不支持读取远程或网络图片".to_string());
    }
    let src_path = Path::new(image_src);
    let resolved = if src_path.is_absolute() {
        src_path.to_path_buf()
    } else {
        let doc_path = Path::new(document_path);
        let parent = doc_path
            .parent()
            .filter(|value| !value.as_os_str().is_empty())
            .unwrap_or_else(|| Path::new("."));
        parent.join(src_path)
    };
    if !is_image_path(&resolved) {
        return Err("不支持的图片格式".to_string());
    }
    if !resolved.is_file() {
        return Err("图片文件不存在".to_string());
    }
    fs::read(&resolved).map_err(|error| error.to_string())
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
fn save_image(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("无效的图片数据".to_string());
    };
    let header_value = |name: &str| -> Result<String, String> {
        request
            .headers()
            .get(name)
            .and_then(|value| value.to_str().ok())
            .map(percent_decode)
            .ok_or_else(|| format!("缺少请求头：{name}"))
    };
    let document_path = header_value("x-document-path")?;
    let file_name = header_value("x-file-name")?;
    save_image_bytes(&document_path, &file_name, bytes)
}

#[tauri::command]
fn read_image_file(
    document_path: String,
    image_src: String,
) -> Result<tauri::ipc::Response, String> {
    read_image_bytes(&document_path, &image_src).map(tauri::ipc::Response::new)
}

fn is_reserved_device_name(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or("").to_ascii_uppercase();
    if matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL") {
        return true;
    }
    let bytes = stem.as_bytes();
    (stem.starts_with("COM") || stem.starts_with("LPT"))
        && bytes.len() == 4
        && bytes[3].is_ascii_digit()
        && bytes[3] != b'0'
}

fn validate_entry_name(name: &str) -> Result<(), String> {
    if name.is_empty() {
        return Err("名称不能为空".to_string());
    }
    if name == "." || name == ".." || name.starts_with('.') {
        return Err("名称无效".to_string());
    }
    if name.chars().any(|character| {
        character.is_control()
            || matches!(
                character,
                '/' | '\\' | '<' | '>' | ':' | '"' | '|' | '?' | '*'
            )
    }) {
        return Err("名称包含非法字符".to_string());
    }
    if name.ends_with(' ') || name.ends_with('.') {
        return Err("名称不能以空格或点结尾".to_string());
    }
    if is_reserved_device_name(name) {
        return Err("名称为 Windows 保留设备名".to_string());
    }
    Ok(())
}

fn rename_path_impl(source: &str, new_name: &str) -> Result<String, String> {
    validate_entry_name(new_name)?;
    let source_path = Path::new(source);
    if !source_path.exists() {
        return Err("源文件或目录不存在".to_string());
    }
    let current_name = source_path
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "无效的源路径".to_string())?;
    let mut target_name = new_name.to_string();
    if source_path.is_file() && is_markdown_path(source_path) {
        match Path::new(&target_name)
            .extension()
            .and_then(|value| value.to_str())
        {
            None => target_name.push_str(".md"),
            Some(extension)
                if matches!(extension.to_ascii_lowercase().as_str(), "md" | "markdown") => {}
            Some(_) => {
                return Err("Markdown 文件只能重命名为 .md 或 .markdown".to_string());
            }
        }
    }
    if target_name == current_name {
        return Ok(source_path.to_string_lossy().into_owned());
    }
    let parent = source_path
        .parent()
        .filter(|value| !value.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    let target = parent.join(&target_name);
    if target.exists() {
        let same_entry = match (fs::canonicalize(source_path), fs::canonicalize(&target)) {
            (Ok(left), Ok(right)) => left == right,
            _ => false,
        };
        if !same_entry {
            return Err("目标已存在同名文件或目录".to_string());
        }
    }
    fs::rename(source_path, &target).map_err(|error| error.to_string())?;
    Ok(target.to_string_lossy().into_owned())
}

fn move_path_impl(source: &str, target_dir: &str) -> Result<String, String> {
    let source_path = Path::new(source);
    if !source_path.exists() {
        return Err("源文件或目录不存在".to_string());
    }
    let dir_path = Path::new(target_dir);
    if !dir_path.is_dir() {
        return Err("目标目录不存在".to_string());
    }
    let file_name = source_path
        .file_name()
        .ok_or_else(|| "无效的源路径".to_string())?;
    let target = dir_path.join(file_name);
    if target.to_string_lossy().to_lowercase() == source_path.to_string_lossy().to_lowercase() {
        return Ok(source_path.to_string_lossy().into_owned());
    }
    if target.exists() {
        return Err("目标目录已存在同名文件或目录".to_string());
    }
    if source_path.is_dir() {
        let source_canonical = fs::canonicalize(source_path).map_err(|error| error.to_string())?;
        let target_canonical = fs::canonicalize(dir_path).map_err(|error| error.to_string())?;
        if target_canonical == source_canonical || target_canonical.starts_with(&source_canonical) {
            return Err("不能将目录移动到自身或其子目录".to_string());
        }
    }
    fs::rename(source_path, &target).map_err(|error| error.to_string())?;
    Ok(target.to_string_lossy().into_owned())
}

fn delete_path_impl(path: &str) -> Result<(), String> {
    let target = Path::new(path);
    if !target.exists() {
        return Err("文件或目录不存在".to_string());
    }
    if target.parent().is_none() {
        return Err("不能删除根目录".to_string());
    }
    if target.is_dir() {
        fs::remove_dir_all(target).map_err(|error| error.to_string())
    } else {
        fs::remove_file(target).map_err(|error| error.to_string())
    }
}

fn create_directory_impl(parent: &str, name: &str) -> Result<String, String> {
    validate_entry_name(name)?;
    let parent_path = Path::new(parent);
    if !parent_path.is_dir() {
        return Err("父目录不存在".to_string());
    }
    let target = parent_path.join(name);
    if target.exists() {
        return Err("目标位置已存在同名文件或目录".to_string());
    }
    fs::create_dir(&target).map_err(|error| error.to_string())?;
    Ok(target.to_string_lossy().into_owned())
}

#[tauri::command]
fn rename_path(source: String, new_name: String) -> Result<String, String> {
    rename_path_impl(&source, &new_name)
}

#[tauri::command]
fn move_path(source: String, target_dir: String) -> Result<String, String> {
    move_path_impl(&source, &target_dir)
}

#[tauri::command]
fn delete_path(path: String) -> Result<(), String> {
    delete_path_impl(&path)
}

#[tauri::command]
fn create_directory(parent: String, name: String) -> Result<String, String> {
    create_directory_impl(&parent, &name)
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
            rename_path,
            move_path,
            delete_path,
            create_directory,
            get_startup_file,
            save_image,
            read_image_file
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

    #[test]
    fn saves_image_to_assets_dir_and_returns_relative_path() {
        let dir = tempdir().unwrap();
        let doc = dir.path().join("note.md");
        let rel = save_image_bytes(&doc.to_string_lossy(), "photo.png", &[1, 2, 3]).unwrap();
        assert_eq!(rel, "./note.assets/photo.png");
        assert_eq!(
            fs::read(dir.path().join("note.assets").join("photo.png")).unwrap(),
            vec![1, 2, 3]
        );
    }

    #[test]
    fn adds_suffix_for_duplicate_image_names() {
        let dir = tempdir().unwrap();
        let doc = dir.path().join("note.md").to_string_lossy().into_owned();
        assert_eq!(
            save_image_bytes(&doc, "photo.png", &[1]).unwrap(),
            "./note.assets/photo.png"
        );
        assert_eq!(
            save_image_bytes(&doc, "photo.png", &[2]).unwrap(),
            "./note.assets/photo-1.png"
        );
    }

    #[test]
    fn sanitizes_image_name_and_blocks_path_traversal() {
        let dir = tempdir().unwrap();
        let doc = dir.path().join("note.md").to_string_lossy().into_owned();
        let rel = save_image_bytes(&doc, "../截图 (1)#%.png", &[1]).unwrap();
        assert_eq!(rel, "./note.assets/截图__1___.png");
        assert!(dir
            .path()
            .join("note.assets")
            .join("截图__1___.png")
            .is_file());
    }

    #[test]
    fn uses_sanitized_assets_dir_for_document_names_with_spaces_and_parens() {
        let dir = tempdir().unwrap();
        let doc = dir.path().join("My Notes (1).md");
        let rel = save_image_bytes(&doc.to_string_lossy(), "photo.png", &[1, 2]).unwrap();
        assert_eq!(rel, "./My_Notes__1_.assets/photo.png");
        assert_eq!(
            fs::read(dir.path().join("My_Notes__1_.assets").join("photo.png")).unwrap(),
            vec![1, 2]
        );

        let chinese_doc = dir.path().join("设计 文档.md");
        let rel = save_image_bytes(&chinese_doc.to_string_lossy(), "图.png", &[3]).unwrap();
        assert_eq!(rel, "./设计_文档.assets/图.png");
    }

    #[test]
    fn reads_images_with_spaces_and_chinese_in_paths() {
        let dir = tempdir().unwrap();
        let doc_dir = dir.path().join("My Notes");
        fs::create_dir_all(doc_dir.join("assets")).unwrap();
        fs::write(doc_dir.join("assets").join("my image 图.png"), [4, 5]).unwrap();
        let doc = doc_dir.join("My Notes.md").to_string_lossy().into_owned();
        assert_eq!(
            read_image_bytes(&doc, "./assets/my image 图.png").unwrap(),
            vec![4, 5]
        );
    }

    #[test]
    fn rejects_unsupported_extensions_and_empty_names() {
        let dir = tempdir().unwrap();
        let doc = dir.path().join("note.md").to_string_lossy().into_owned();
        assert!(save_image_bytes(&doc, "note.txt", &[1]).is_err());
        assert!(save_image_bytes(&doc, "", &[1]).is_err());
    }

    #[test]
    fn reads_relative_absolute_and_parent_relative_images() {
        let dir = tempdir().unwrap();
        let doc_dir = dir.path().join("docs");
        fs::create_dir_all(doc_dir.join("assets")).unwrap();
        fs::write(doc_dir.join("assets").join("a.png"), [9, 8]).unwrap();
        fs::write(dir.path().join("outside.png"), [7]).unwrap();
        let doc = doc_dir.join("note.md").to_string_lossy().into_owned();
        assert_eq!(
            read_image_bytes(&doc, "./assets/a.png").unwrap(),
            vec![9, 8]
        );
        assert_eq!(read_image_bytes(&doc, "../outside.png").unwrap(), vec![7]);
        let abs = doc_dir
            .join("assets")
            .join("a.png")
            .to_string_lossy()
            .into_owned();
        assert_eq!(read_image_bytes(&doc, &abs).unwrap(), vec![9, 8]);
    }

    #[test]
    fn rejects_remote_and_unc_image_sources() {
        let dir = tempdir().unwrap();
        let doc = dir.path().join("note.md").to_string_lossy().into_owned();
        for src in [
            "https://example.com/a.png",
            "http://example.com/a.png",
            "data:image/png;base64,AAAA",
            "blob:http://localhost/x",
            r"\\server\share\a.png",
            "//server/share/a.png",
        ] {
            assert!(read_image_bytes(&doc, src).is_err(), "should reject {src}");
        }
    }

    #[test]
    fn decodes_percent_encoded_headers() {
        assert_eq!(percent_decode("a%20b%E4%B8%AD"), "a b中");
    }

    #[test]
    fn renames_file_and_directory() {
        let dir = tempdir().unwrap();
        let note = dir.path().join("note.md");
        fs::write(&note, "x").unwrap();
        let renamed = rename_path_impl(note.to_string_lossy().as_ref(), "renamed.md").unwrap();
        assert_eq!(Path::new(&renamed).file_name().unwrap(), "renamed.md");
        assert!(dir.path().join("renamed.md").is_file());
        assert!(!note.exists());

        let folder = dir.path().join("folder");
        fs::create_dir(&folder).unwrap();
        let renamed_dir = rename_path_impl(folder.to_string_lossy().as_ref(), "folder2").unwrap();
        assert_eq!(Path::new(&renamed_dir).file_name().unwrap(), "folder2");
        assert!(dir.path().join("folder2").is_dir());
    }

    #[test]
    fn rename_appends_markdown_extension_and_allows_case_only_rename() {
        let dir = tempdir().unwrap();
        let note = dir.path().join("note.md");
        fs::write(&note, "x").unwrap();
        let renamed = rename_path_impl(note.to_string_lossy().as_ref(), "renamed").unwrap();
        assert_eq!(Path::new(&renamed).file_name().unwrap(), "renamed.md");
        let cased = rename_path_impl(renamed.as_str(), "Renamed").unwrap();
        assert_eq!(Path::new(&cased).file_name().unwrap(), "Renamed.md");
    }

    #[test]
    fn rename_rejects_invalid_names_conflicts_and_missing_source() {
        let dir = tempdir().unwrap();
        let a = dir.path().join("a.md");
        let b = dir.path().join("b.md");
        fs::write(&a, "").unwrap();
        fs::write(&b, "").unwrap();
        assert!(rename_path_impl(a.to_string_lossy().as_ref(), "b.md").is_err());
        assert!(rename_path_impl(a.to_string_lossy().as_ref(), "").is_err());
        assert!(rename_path_impl(a.to_string_lossy().as_ref(), "x/y.md").is_err());
        assert!(rename_path_impl(a.to_string_lossy().as_ref(), "bad:name.md").is_err());
        assert!(rename_path_impl(a.to_string_lossy().as_ref(), "trailing.").is_err());
        assert!(rename_path_impl(a.to_string_lossy().as_ref(), "..").is_err());
        assert!(rename_path_impl(a.to_string_lossy().as_ref(), ".hidden.md").is_err());
        assert!(rename_path_impl(a.to_string_lossy().as_ref(), "CON.md").is_err());
        assert!(rename_path_impl(a.to_string_lossy().as_ref(), "com1").is_err());
        assert!(rename_path_impl(a.to_string_lossy().as_ref(), "a.txt").is_err());
        assert!(rename_path_impl(a.to_string_lossy().as_ref(), "a.bak.md").is_ok());
        let missing = dir.path().join("missing.md");
        assert!(rename_path_impl(missing.to_string_lossy().as_ref(), "c.md").is_err());
    }

    #[test]
    fn moves_file_and_directory_into_target_directory() {
        let dir = tempdir().unwrap();
        let target = dir.path().join("target");
        fs::create_dir(&target).unwrap();
        let note = dir.path().join("note.md");
        fs::write(&note, "x").unwrap();
        let moved = move_path_impl(
            note.to_string_lossy().as_ref(),
            target.to_string_lossy().as_ref(),
        )
        .unwrap();
        assert!(target.join("note.md").is_file());
        assert_eq!(Path::new(&moved), target.join("note.md"));

        let folder = dir.path().join("folder");
        fs::create_dir(&folder).unwrap();
        let moved_dir = move_path_impl(
            folder.to_string_lossy().as_ref(),
            target.to_string_lossy().as_ref(),
        )
        .unwrap();
        assert!(target.join("folder").is_dir());
        assert_eq!(Path::new(&moved_dir), target.join("folder"));
    }

    #[test]
    fn move_rejects_conflicts_self_descendant_and_missing_target() {
        let dir = tempdir().unwrap();
        let target = dir.path().join("target");
        fs::create_dir(&target).unwrap();
        let note = dir.path().join("note.md");
        fs::write(&note, "").unwrap();
        fs::write(target.join("note.md"), "").unwrap();
        assert!(move_path_impl(
            note.to_string_lossy().as_ref(),
            target.to_string_lossy().as_ref()
        )
        .is_err());

        let folder = dir.path().join("folder");
        let child = folder.join("child");
        fs::create_dir_all(&child).unwrap();
        assert!(move_path_impl(
            folder.to_string_lossy().as_ref(),
            child.to_string_lossy().as_ref()
        )
        .is_err());
        assert!(move_path_impl(
            folder.to_string_lossy().as_ref(),
            folder.to_string_lossy().as_ref()
        )
        .is_err());
        let missing = dir.path().join("missing");
        assert!(move_path_impl(
            note.to_string_lossy().as_ref(),
            missing.to_string_lossy().as_ref()
        )
        .is_err());
    }

    #[test]
    fn creates_directory_and_rejects_conflicts_invalid_names() {
        let dir = tempdir().unwrap();
        let created =
            create_directory_impl(dir.path().to_string_lossy().as_ref(), "新建目录").unwrap();
        assert!(dir.path().join("新建目录").is_dir());
        assert_eq!(Path::new(&created), dir.path().join("新建目录"));
        assert!(create_directory_impl(dir.path().to_string_lossy().as_ref(), "新建目录").is_err());
        assert!(create_directory_impl(dir.path().to_string_lossy().as_ref(), "").is_err());
        assert!(create_directory_impl(dir.path().to_string_lossy().as_ref(), "a/b").is_err());
        assert!(create_directory_impl(dir.path().to_string_lossy().as_ref(), ".hidden").is_err());
        assert!(create_directory_impl(dir.path().to_string_lossy().as_ref(), "NUL").is_err());
        let missing = dir.path().join("missing");
        assert!(create_directory_impl(missing.to_string_lossy().as_ref(), "x").is_err());
    }

    #[test]
    fn deletes_file_and_directory_recursively() {
        let dir = tempdir().unwrap();
        let note = dir.path().join("note.md");
        fs::write(&note, "").unwrap();
        delete_path_impl(note.to_string_lossy().as_ref()).unwrap();
        assert!(!note.exists());

        let folder = dir.path().join("folder");
        fs::create_dir_all(folder.join("nested")).unwrap();
        fs::write(folder.join("nested").join("a.md"), "").unwrap();
        delete_path_impl(folder.to_string_lossy().as_ref()).unwrap();
        assert!(!folder.exists());

        let missing = dir.path().join("missing");
        assert!(delete_path_impl(missing.to_string_lossy().as_ref()).is_err());
    }

    #[test]
    fn rejects_deleting_filesystem_root() {
        let root = std::env::current_dir()
            .unwrap()
            .ancestors()
            .last()
            .unwrap()
            .to_path_buf();
        assert!(delete_path_impl(root.to_string_lossy().as_ref()).is_err());
    }
}
