# 图片支持 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 Typora Lite 增加本地图片显示、插入、粘贴和拖拽保存能力，图片存入文档旁 `<文档名>.assets/` 并使用相对路径引用。

**Architecture:** Rust 新增原始字节图片读写命令（`save_image` / `read_image_file`），前端通过 Tauri 原始 IPC 传输字节；新增 `src/images.ts` 负责图片显示（MutationObserver 扫描 + Blob URL 缓存）和导入流程；`src/editor.ts` 配置 Vditor `upload.handler` 并暴露选区快照/插入方法；`src/main.ts` 负责装配、菜单选图和全局拖拽防护。

**Tech Stack:** Tauri 2（Rust）、Vite、TypeScript、Vditor 4.0.1、Vitest（jsdom）、Rust 单元测试。

**Spec:** `docs/superpowers/specs/2026-12-21-image-support-design.md`

## Global Constraints

- 应用离线运行，不加载 `http://` / `https://` 远程图片，不接入图床。
- 图片保存到文档同目录的 `<文档名>.assets/`，Markdown 使用相对路径 `![alt](./<文档名>.assets/<file>)`，路径分隔符统一 `/`。
- 支持扩展名：`png`、`jpg`、`jpeg`、`gif`、`webp`、`bmp`、`svg`、`ico`（大小写不敏感）。
- 生成文件名时把 Windows 非法字符、空白及 `()[]#%` 替换为 `_`；alt 使用清理后的文件名主干。
- 不把 `blob:` / `data:` URL 写入 Markdown；显示层只替换 `<img>` 的 `src`，保留 `.vditor-ir__marker--link` 原始路径。
- CSP 保持 `img-src 'self' data: blob:`；不开启 asset protocol；不新增 Tauri capability；不引入新的第三方依赖。
- `tauri.conf.json` 主窗口设置 `dragDropEnabled: false`；页面全局拦截 `dragover` / `drop` 默认行为，但不阻断编辑器内事件。
- `read_image_file` 允许本地相对路径（含 `../`）和本地绝对路径；拒绝远程 scheme 和 UNC 网络路径（`\\server\share`、`//server/share`）。
- 未保存文档导入图片前调用 `DocumentController.saveAs()`；取消/失败则中止插入。

## Review Focus

- **文件名危险字符与路径穿越**：`../Screenshot (1)#%.png` 必须被清理并写到 `<文档名>.assets/` 内，不能逃逸目录或破坏 Markdown 链接；由 Task 1 Rust 测试覆盖。
- **已有 Markdown 的复杂图片路径**：带 `<...>`、空格、括号、中文、`../`、绝对路径的图片能显示，远程/UNC 路径被拒绝；由 Task 1 + Task 3 测试覆盖。
- **Vditor 重渲染与 Blob URL 生命周期**：块重绘后 `<img src>` 被重置回原路径时能重新替换；切换文档/销毁时 Blob URL 被 revoke 且缓存清空；由 Task 3 测试覆盖。
- **未保存文档取消另存为**：导入图片不得先写资源文件或插入 Markdown；由 Task 3 测试覆盖。
- **非编辑器区域拖入文件不触发 WebView 导航**：全局 `dragover`/`drop` 默认行为被阻止，编辑器内 drop 仍可到达 Vditor；由 Task 2 `installDropGuard` 测试 + Task 5 接入覆盖。

---

### Task 1: Rust 图片读写命令

**Files:**
- Modify: `src-tauri/src/lib.rs`
- Test: `src-tauri/src/lib.rs` 内 `#[cfg(test)] mod tests`

**Interfaces:**
- Consumes: 现有 `tempfile` dev-dependency、`serde`、Tauri `Request` / `Response`。
- Produces:
  - `#[tauri::command] fn save_image(request: tauri::ipc::Request<'_>) -> Result<String, String>`
  - `#[tauri::command] fn read_image_file(document_path: String, image_src: String) -> Result<tauri::ipc::Response, String>`
  - 内部函数：`fn is_image_path(path: &Path) -> bool`、`fn percent_decode(value: &str) -> String`、`fn sanitize_image_file_name(file_name: &str) -> Result<String, String>`、`fn save_image_bytes(document_path: &str, file_name: &str, bytes: &[u8]) -> Result<String, String>`、`fn read_image_bytes(document_path: &str, image_src: &str) -> Result<Vec<u8>, String>`

- [ ] **Step 1: 写失败的 Rust 测试**

在 `mod tests` 增加测试，断言：
```rust
#[test]
fn saves_image_to_assets_dir_and_returns_relative_path() {
    let dir = tempdir().unwrap();
    let doc = dir.path().join("note.md");
    let rel = save_image_bytes(&doc.to_string_lossy(), "photo.png", &[1, 2, 3]).unwrap();
    assert_eq!(rel, "./note.assets/photo.png");
    assert_eq!(fs::read(dir.path().join("note.assets").join("photo.png")).unwrap(), vec![1, 2, 3]);
}

#[test]
fn adds_suffix_for_duplicate_image_names() {
    let dir = tempdir().unwrap();
    let doc = dir.path().join("note.md").to_string_lossy().into_owned();
    assert_eq!(save_image_bytes(&doc, "photo.png", &[1]).unwrap(), "./note.assets/photo.png");
    assert_eq!(save_image_bytes(&doc, "photo.png", &[2]).unwrap(), "./note.assets/photo-1.png");
}

#[test]
fn sanitizes_image_name_and_blocks_path_traversal() {
    let dir = tempdir().unwrap();
    let doc = dir.path().join("note.md").to_string_lossy().into_owned();
    let rel = save_image_bytes(&doc, "../截图 (1)#%.png", &[1]).unwrap();
    assert_eq!(rel, "./note.assets/截图__1___.png");
    assert!(dir.path().join("note.assets").join("截图__1___.png").is_file());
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
    assert_eq!(read_image_bytes(&doc, "./assets/a.png").unwrap(), vec![9, 8]);
    assert_eq!(read_image_bytes(&doc, "../outside.png").unwrap(), vec![7]);
    let abs = doc_dir.join("assets").join("a.png").to_string_lossy().into_owned();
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
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cargo test --manifest-path src-tauri/Cargo.toml`
Expected: 编译失败，提示上述函数未定义。

- [ ] **Step 3: 实现 Rust 图片命令**

在 `src-tauri/src/lib.rs`：

- 定义扩展名白名单常量与 `is_image_path`（按扩展名小写判断）。
- `percent_decode` 解析 `%XX` 为字节后 UTF-8 解码。
- `sanitize_image_file_name`：取 `Path::new(file_name).file_name()` 最后一段；扩展名必须通过白名单并转为小写；主干中把 `<>:"/\|?*()`、`[]#%`、控制字符和空白替换为 `_`；清理后主干为空则返回错误；返回 `format!("{stem}.{ext}")`。
- `save_image_bytes`：以 `Path::new(document_path).parent()` 为父目录，目录名 `<doc_stem>.assets`；`create_dir_all`；按 `original.ext`、`stem-1.ext`… 找不存在路径；写入字节；返回 `format!("./{dir_name}/{final_name}")`（统一 `/`）。
- `read_image_bytes`：拒绝空路径、`http://`、`https://`、`data:`、`blob:`、`file:`、`\\`、`//` 前缀；相对路径基于文档父目录拼接；要求白名单扩展名且 `is_file()`；`fs::read` 返回字节。
- `save_image` 命令：从 `request.body()` 取 `InvokeBody::Raw(bytes)`，用请求头 `x-document-path` / `x-file-name`（`percent_decode`）调用 `save_image_bytes`。
- `read_image_file` 命令：调用 `read_image_bytes` 并包成 `tauri::ipc::Response::new(bytes)`。
- 在 `invoke_handler` 注册 `save_image`、`read_image_file`。

- [ ] **Step 4: 运行 Rust 测试通过**

Run: `cargo test --manifest-path src-tauri/Cargo.toml`
Expected: 所有测试 PASS。

- [ ] **Step 5: 提交**

```bash
git add src-tauri/src/lib.rs
git commit -m "feat: add image file Rust commands"
```

---

### Task 2: 前端图片辅助函数、网关与拖拽守卫

**Files:**
- Create: `src/images.ts`
- Create: `src/images.test.ts`
- Modify: `src/tauri.ts`

**Interfaces:**
- Consumes: `@tauri-apps/api/core` 的 `invoke`（支持 `Uint8Array` + `{ headers }` 原始请求）。
- Produces:
  - `export interface ImageGateway { saveImage(documentPath: string, fileName: string, bytes: Uint8Array): Promise<string>; readImage(documentPath: string, imageSrc: string): Promise<ArrayBuffer> }`
  - `export const IMAGE_FILE_EXTENSIONS: readonly string[]`
  - `export function imageMimeType(src: string): string`
  - `export function isLocalImageSrc(src: string): boolean`
  - `export function isSupportedImageFileName(name: string): boolean`
  - `export function buildImageMarkdown(relativePath: string): string`
  - `export function installDropGuard(target: Window): () => void`
  - `src/tauri.ts` 导出 `export const imageGateway: ImageGateway`

- [ ] **Step 1: 写失败的 vitest 测试**

`src/images.test.ts`（jsdom 环境）：
```ts
// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import {
  buildImageMarkdown,
  imageMimeType,
  installDropGuard,
  isLocalImageSrc,
  isSupportedImageFileName,
} from './images'

describe('image helpers', () => {
  it('maps_supported_extensions_to_mime_types', () => {
    expect(imageMimeType('./a.PNG')).toBe('image/png')
    expect(imageMimeType('./a.jpg')).toBe('image/jpeg')
    expect(imageMimeType('./a.jpeg')).toBe('image/jpeg')
    expect(imageMimeType('./a.gif')).toBe('image/gif')
    expect(imageMimeType('./a.webp')).toBe('image/webp')
    expect(imageMimeType('./a.bmp')).toBe('image/bmp')
    expect(imageMimeType('./a.svg')).toBe('image/svg+xml')
    expect(imageMimeType('./a.ico')).toBe('image/x-icon')
  })

  it('detects_local_image_sources', () => {
    expect(isLocalImageSrc('./a.png')).toBe(true)
    expect(isLocalImageSrc('assets/a.png')).toBe(true)
    expect(isLocalImageSrc('C:\\docs\\a.png')).toBe(true)
    expect(isLocalImageSrc('/tmp/a.png')).toBe(true)
    for (const src of ['', 'http://x/a.png', 'https://x/a.png', 'data:image/png;base64,AA', 'blob:http://x/1']) {
      expect(isLocalImageSrc(src)).toBe(false)
    }
  })

  it('checks_supported_image_file_names', () => {
    expect(isSupportedImageFileName('a.PNG')).toBe(true)
    expect(isSupportedImageFileName('Screenshot (1).png')).toBe(true)
    expect(isSupportedImageFileName('a.txt')).toBe(false)
    expect(isSupportedImageFileName('noext')).toBe(false)
  })

  it('builds_markdown_with_escaped_alt_and_relative_path', () => {
    expect(buildImageMarkdown('./Doc.assets/Screenshot__1_.png')).toBe(
      '![Screenshot__1_](./Doc.assets/Screenshot__1_.png)',
    )
    expect(buildImageMarkdown('./Doc.assets/a[b].png')).toBe(
      '![a\\[b\\]](./Doc.assets/a[b].png)',
    )
  })

  it('installs_global_dragover_and_drop_guard', () => {
    const dispose = installDropGuard(window)
    const over = new Event('dragover', { bubbles: true, cancelable: true })
    window.dispatchEvent(over)
    expect(over.defaultPrevented).toBe(true)
    const drop = new Event('drop', { bubbles: true, cancelable: true })
    window.dispatchEvent(drop)
    expect(drop.defaultPrevented).toBe(true)
    dispose()
    const after = new Event('drop', { bubbles: true, cancelable: true })
    window.dispatchEvent(after)
    expect(after.defaultPrevented).toBe(false)
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/images.test.ts`
Expected: FAIL，模块/导出不存在。

- [ ] **Step 3: 实现辅助函数与 IPC 网关**

`src/images.ts` 实现上述导出：

- MIME 映射覆盖 8 个扩展名，未知返回 `'application/octet-stream'`。
- `isLocalImageSrc` 仅排除空串和 `http:`、`https:`、`data:`、`blob:`、`file:` 前缀；`C:\...` 视为本地路径。
- `isSupportedImageFileName` 取最后一个 `.` 后扩展名小写判断。
- `buildImageMarkdown` 取 `relativePath` 最后一段、去扩展名作 alt，把 `\`、`[`、`]` 前加 `\`，返回 `![alt](relativePath)`。
- `installDropGuard` 在 `target` 上 bubble 监听 `dragover`/`drop` 并 `preventDefault()`，返回移除函数。

`src/tauri.ts` 增加：
```ts
import type { ImageGateway } from './images'
import { invoke } from '@tauri-apps/api/core'

export const imageGateway: ImageGateway = {
  saveImage: (documentPath, fileName, bytes) =>
    invoke<string>('save_image', bytes, {
      headers: {
        'x-document-path': encodeURIComponent(documentPath),
        'x-file-name': encodeURIComponent(fileName),
      },
    }),
  readImage: (documentPath, imageSrc) =>
    invoke<ArrayBuffer>('read_image_file', { documentPath, imageSrc }),
}
```

- [ ] **Step 4: 运行测试与类型检查**

Run: `npx vitest run src/images.test.ts && npm run typecheck`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/images.ts src/images.test.ts src/tauri.ts
git commit -m "feat: add image helpers and IPC gateway"
```

---

### Task 3: ImageSupport 显示加载与导入流程

**Files:**
- Modify: `src/images.ts`
- Modify: `src/images.test.ts`

**Interfaces:**
- Consumes: Task 2 的 `ImageGateway`、`imageMimeType`、`isLocalImageSrc`、`isSupportedImageFileName`、`buildImageMarkdown`。
- Produces:
  - `export interface EditorSelectionSnapshot { mode: 'ir' | 'sv'; range: Range | null; start: number; end: number }`
  - `export interface ImageSupportOptions`：
    - `container: HTMLElement`
    - `gateway: ImageGateway`
    - `getDocumentPath(): string | null`
    - `ensureDocumentPath(): Promise<string | null>`
    - `captureSelection(): EditorSelectionSnapshot`
    - `insertMarkdownAt(markdown: string, selection: EditorSelectionSnapshot): void`
    - `onError(message: string): void`
  - `export class ImageSupport`：
    - `constructor(options: ImageSupportOptions)`
    - `start(): void`
    - `setDocumentPath(path: string | null): void`
    - `importFiles(files: File[], selection?: EditorSelectionSnapshot): Promise<void>`
    - `dispose(): void`

- [ ] **Step 1: 写失败的 vitest 测试**

在 `src/images.test.ts` 增加测试（可 mock `URL.createObjectURL` / `URL.revokeObjectURL`）：
```ts
it('loads_local_markdown_images_as_blob_urls_and_caches_reads', async () => {
  document.body.innerHTML = `<div id="editor"><div class="vditor-ir"><pre class="vditor-reset">
    <p><span class="vditor-ir__node" data-type="img">
      <span class="vditor-ir__marker--link">./Doc.assets/a.png</span>
      <img src="./Doc.assets/a.png">
    </span></p></pre></div></div>`
  const readImage = vi.fn().mockResolvedValue(new Uint8Array([1, 2]).buffer)
  const createUrl = vi.fn(() => 'blob:mock-1')
  vi.stubGlobal('URL', { ...URL, createObjectURL: createUrl, revokeObjectURL: vi.fn() })
  const support = new ImageSupport(mockOptions({ readImage }))
  support.start()
  await flushPromises()
  const img = document.querySelector('img') as HTMLImageElement
  expect(img.getAttribute('src')).toBe('blob:mock-1')
  expect(readImage).toHaveBeenCalledWith('C:\\docs\\Doc.md', './Doc.assets/a.png')
  expect(createUrl).toHaveBeenCalledTimes(1)
  // 同一路径第二次扫描不应重复读取
  document.querySelector('.vditor-reset')!.appendChild(document.createElement('p'))
  await flushPromises()
  expect(readImage).toHaveBeenCalledTimes(1)
})

it('skips_remote_images_and_keeps_failed_images_unchanged', async () => {
  // 分别用 marker 路径为 https://... 与 readImage reject 的节点，断言 readImage 不被调用/原 src 保留且不抛错
})

it('reapplies_blob_url_after_rerender_and_revokes_on_document_change', async () => {
  // 首次加载后把 img 外层 outerHTML 重写回原始 src，触发 MutationObserver 后再成 blob
  // setDocumentPath('C:\\docs\\Other.md') 后 expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-1')
})

it('imports_image_files_after_ensuring_saved_document', async () => {
  const selection = { mode: 'ir' as const, range: null, start: 0, end: 0 }
  const saveImage = vi.fn().mockResolvedValue('./Doc.assets/Screenshot__1_.png')
  const insertMarkdownAt = vi.fn()
  const file = {
    name: 'Screenshot (1).png',
    arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
  } as File
  const support = new ImageSupport(
    mockOptions({ saveImage, insertMarkdownAt, captureSelection: () => selection }),
  )
  await support.importFiles([file])
  expect(saveImage).toHaveBeenCalledWith('C:\\docs\\Doc.md', 'Screenshot (1).png', new Uint8Array([1, 2, 3]))
  expect(insertMarkdownAt).toHaveBeenCalledWith(
    '![Screenshot__1_](./Doc.assets/Screenshot__1_.png)',
    selection,
  )
})

it('aborts_import_when_unsaved_document_save_is_cancelled', async () => {
  const saveImage = vi.fn()
  const insertMarkdownAt = vi.fn()
  const ensureDocumentPath = vi.fn().mockResolvedValue(null)
  const support = new ImageSupport(
    mockOptions({ getDocumentPath: () => null, ensureDocumentPath, saveImage, insertMarkdownAt }),
  )
  await support.importFiles([fakePng])
  expect(ensureDocumentPath).toHaveBeenCalledTimes(1)
  expect(saveImage).not.toHaveBeenCalled()
  expect(insertMarkdownAt).not.toHaveBeenCalled()
})

it('reports_save_errors_and_skips_insert_when_no_image_succeeds', async () => {
  // saveImage reject，断言 onError 收到含 “图片保存失败：” 的消息且 insertMarkdownAt 未调用
})

it('uses_preselected_selection_for_menu_file_picker', async () => {
  // importFiles([file], presetSelection) 时 captureSelection 不被调用，insertMarkdownAt 收到 presetSelection
})
```

测试辅助：`flushPromises` 用 `await new Promise(resolve => setTimeout(resolve, 0))`；`mockOptions` 提供默认 `getDocumentPath: () => 'C:\\docs\\Doc.md'`、`ensureDocumentPath: async () => 'C:\\docs\\Doc.md'`、`captureSelection`、`insertMarkdownAt`、`onError`、`gateway`。

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/images.test.ts`
Expected: FAIL，`ImageSupport` 未导出。

- [ ] **Step 3: 实现 `ImageSupport`**

在 `src/images.ts` 实现：

- 字段：`documentPath: string | null = null`、`observer: MutationObserver | null`、`cache = new Map<string, Promise<string | null>>()`、`objectUrls = new Map<string, string>()`。
- `start()`：找到 `container.querySelector('.vditor-ir .vditor-reset')`，若存在则创建 `MutationObserver(() => this.scan())` 并 `observe(reset, { childList: true, subtree: true })`，然后调用 `this.scan()`。
- `setDocumentPath(path)`：若与当前值相同直接返回；调用 `this.clearCache()`，赋值后调用 `this.scan()`。
- `scan()`：查询 `.vditor-ir__node[data-type="img"]`；每个节点的 `marker = node.querySelector('.vditor-ir__marker--link')`、`img = node.querySelector('img')`，`rawSrc = marker?.textContent?.trim() ?? ''`；跳过无 `img`、无 `rawSrc`、`!isLocalImageSrc(rawSrc)`、无 `documentPath` 的情况；key 为 `` `${documentPath}\0${rawSrc}` ``；缓存不存在时创建 `gateway.readImage(documentPath, rawSrc).then(bytes => URL.createObjectURL(new Blob([bytes], { type: imageMimeType(rawSrc) }))).catch(() => null)` 并记录创建的 URL；解析后若 `img.isConnected` 且 marker 文本仍等于 `rawSrc`，把 `img.src` 设为 Blob URL。
- `clearCache()`：对 `objectUrls` 每个 URL 调用 `URL.revokeObjectURL`，清空 `cache` 与 `objectUrls`。
- `importFiles(files, selection = this.options.captureSelection())`：
  - 过滤 `files.filter(file => isSupportedImageFileName(file.name))`；为空时调用 `onError('没有可插入的图片文件')` 并返回。
  - `let documentPath = getDocumentPath()`；为空时 `documentPath = await ensureDocumentPath()`，仍为空则返回。
  - 逐个保存：`const bytes = new Uint8Array(await file.arrayBuffer()); const relativePath = await gateway.saveImage(documentPath, file.name, bytes); markdowns.push(buildImageMarkdown(relativePath))`；单个失败 catch 后 `onError('图片保存失败：' + detail)` 并继续。
  - 若有成功结果，调用 `insertMarkdownAt(markdowns.join('\n'), selection)`。
- `dispose()`：断开 observer，`clearCache()`。

- [ ] **Step 4: 运行测试与类型检查**

Run: `npx vitest run src/images.test.ts && npm run typecheck`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/images.ts src/images.test.ts
git commit -m "feat: add ImageSupport loader and import flow"
```

---

### Task 4: 编辑器选区快照、Markdown 插入与上传接管

**Files:**
- Modify: `src/editor.ts`
- Modify: `src/images.ts`（如需将 `EditorSelectionSnapshot` 类型导入 editor 时保持仅类型导入）

**Interfaces:**
- Consumes: Task 3 的 `EditorSelectionSnapshot` 类型。
- Produces:
  - `EditorCallbacks` 增加 `onUploadImages?(files: File[]): Promise<void>`
  - `EditorHandle` 增加：
    - `captureSelection(): EditorSelectionSnapshot`
    - `insertMarkdownAt(markdown: string, selection: EditorSelectionSnapshot): void`
  - Vditor 配置增加 `upload: { accept: 'image/*', multiple: true, handler: async (files) => { await callbacks.onUploadImages?.(files); return null } }`

- [ ] **Step 1: 实现编辑器接口**

在 `src/editor.ts`：

- 顶部 `import type { EditorSelectionSnapshot } from './images'`。
- `EditorCallbacks` 增加 `onUploadImages?(files: File[]): Promise<void>`。
- `EditorHandle` 增加 `captureSelection` 与 `insertMarkdownAt`。
- Vditor 选项对象加入：
```ts
upload: {
  accept: 'image/*',
  multiple: true,
  handler: async (files: File[]) => {
    await callbacks.onUploadImages?.(files)
    return null
  },
},
```
- `captureSelection`：
  - 未 ready 时返回 `{ mode: 'ir', range: null, start: 0, end: 0 }`；
  - `sv` 模式从 `.vditor-sv` 读取 `selectionStart` / `selectionEnd`，返回 `{ mode: 'sv', range: null, start, end }`；
  - 其余从 `window.getSelection()` 取 `getRangeAt(0).cloneRange()`，无选区时 `range: null`，返回 `{ mode: 'ir', range, start: 0, end: 0 }`。
- `insertMarkdownAt(markdown, snapshot)`：
  - 未 ready 时返回；
  - `sv` 模式：`vditor.focus()`，找 `.vditor-sv` 设置 `setSelectionRange(snapshot.start, snapshot.end)`，调用 `vditor.insertMD(markdown)`；
  - IR 模式：`vditor.focus()`，若 `snapshot.range` 存在且其 `commonAncestorContainer` 仍在 `.vditor-ir .vditor-reset` 内则恢复选区，再调用 `vditor.insertMD(markdown)`。

- [ ] **Step 2: 运行类型检查与构建**

Run: `npm run typecheck && npm run build`
Expected: PASS。

- [ ] **Step 3: 提交**

```bash
git add src/editor.ts
git commit -m "feat: expose editor selection and image upload hook"
```

---

### Task 5: 菜单、快捷键、主流程装配与拖拽配置

**Files:**
- Modify: `src/menu.ts`、`src/menu.test.ts`
- Modify: `src/shortcuts.ts`、`src/shortcuts.test.ts`
- Modify: `src/main.ts`
- Modify: `src-tauri/tauri.conf.json`
- Modify: `src/styles.css`

**Interfaces:**
- Consumes: Task 1 命令、Task 2 `imageGateway` / `installDropGuard`、Task 3 `ImageSupport`、Task 4 编辑器选区与上传接口。
- Produces: `MenuCommand` 增加 `'format.image'`；菜单“格式 → 插入图片…”（`Ctrl+Shift+I`）和编辑器内粘贴/拖拽均走 `ImageSupport.importFiles`。

- [ ] **Step 1: 写失败的菜单/快捷键测试**

`src/menu.test.ts` 增加：
```ts
it('format_menu_has_insert_image_item_with_shortcut', () => {
  const { container, onCommand } = mount()
  labelFor('格式').click()
  const item = container.querySelector<HTMLButtonElement>('[data-command="format.image"]')!
  expect(item.textContent).toContain('插入图片…')
  expect(item.textContent).toContain('Ctrl+Shift+I')
  item.click()
  expect(onCommand).toHaveBeenCalledWith('format.image')
})
```

`src/shortcuts.test.ts` 的 `maps_paragraph_and_format_shortcuts` 增加：
```ts
expect(shortcutToCommand(key('I', { ctrlKey: true, shiftKey: true }))).toBe('format.image')
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/menu.test.ts src/shortcuts.test.ts`
Expected: FAIL，命令/快捷键未映射。

- [ ] **Step 3: 实现菜单、快捷键和装配**

- `src/menu.ts`：`MenuCommand` 增加 `'format.image'`；“格式”菜单“超链接”后增加 `SEPARATOR` 与 `{ label: '插入图片…', command: 'format.image', shortcut: 'Ctrl+Shift+I' }`。
- `src/shortcuts.ts`：`Ctrl+Shift` 分支增加 `case 'i': return 'format.image'`（不影响已有 `Ctrl+I` 斜体）。
- `src-tauri/tauri.conf.json`：`app.windows[0]` 增加 `"dragDropEnabled": false`。
- `src/styles.css`：增加 `#editor .vditor-reset img { max-width: 100%; height: auto; }`。
- `src/main.ts`：
  - 导入 `ImageSupport, installDropGuard` 与 `imageGateway`。
  - 声明 `let imageSupport: ImageSupport | undefined` 与 `let pickerSelection: EditorSelectionSnapshot | undefined`（类型从 `./images` 导入）。
  - `createEditor` 回调增加 `onUploadImages: async (files) => { await imageSupport?.importFiles(files) }`。
  - 创建隐藏 `<input type="file" accept="image/*" multiple hidden>` 追加到 `document.body`；`change` 时取出 `File[]` 并清空 input，然后 `void imageSupport?.importFiles(files, pickerSelection)` 并重置 `pickerSelection = undefined`。
  - 控制器创建后创建 `imageSupport = new ImageSupport({ container: editorContainer, gateway: imageGateway, getDocumentPath: () => controller.currentPath, ensureDocumentPath: async () => (controller.currentPath ?? ((await controller.saveAs()) ? controller.currentPath : null)), captureSelection: () => editor.captureSelection(), insertMarkdownAt: (markdown, selection) => editor.insertMarkdownAt(markdown, selection), onError: (message) => showToast(message, true) })`，随后 `imageSupport.start()` 与 `installDropGuard(window)`。
  - `onStateChange` 中调用 `imageSupport?.setDocumentPath(state.path)`。
  - `handleCommand` 增加：
```ts
case 'format.image':
  pickerSelection = editor.captureSelection()
  imageInput.value = ''
  imageInput.click()
  break
```

- [ ] **Step 4: 运行全部前端测试与构建**

Run: `npm test && npm run typecheck && npm run build`
Expected: 全部 PASS，构建成功。

- [ ] **Step 5: 提交**

```bash
git add src/menu.ts src/menu.test.ts src/shortcuts.ts src/shortcuts.test.ts src/main.ts src-tauri/tauri.conf.json src/styles.css
git commit -m "feat: wire image insertion menu and drag drop"
```

---

## 最终验证

- [ ] `cargo test --manifest-path src-tauri/Cargo.toml`
- [ ] `cargo fmt --manifest-path src-tauri/Cargo.toml --check`（若本机 rustfmt 可用）
- [ ] `npm test`
- [ ] `npm run typecheck`
- [ ] `npm run build`
- [ ] 应用手动冒烟：粘贴截图、拖入 png、菜单选择图片；确认文件落在 `<文档名>.assets/`、Markdown 为相对路径、保存重开后正常显示；未保存文档取消另存为不插入；已有带空格/括号/中文路径图片能显示；源代码模式插入生成 Markdown 文本；缺失图片不崩溃。
