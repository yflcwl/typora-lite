# Typora Lite 桌面版实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用 Tauri 2 + Vite + TypeScript + Vditor 做出一个可离线使用的 Windows 桌面 Markdown 编辑器 v0.1，核心交互与 Typora 对齐：Typora 式菜单栏/快捷键/侧边栏文件树与大纲/状态栏/即时渲染/源码模式/专注模式/打字机模式/全屏/浅深主题，以及本地文件读写、未保存三选保护与打包。

**Architecture:** Rust 侧提供三个文件命令（读、写、列目录），前端用官方 dialog / clipboard-manager 插件；编辑器用本地静态化的 Vditor 4.0.1，隐藏其固定工具栏但复用其隐藏工具栏按钮与 API 执行格式命令；`DocumentController` 负责文件状态与未保存流程（依赖注入可单测），`menu.ts`/`shortcuts.ts`/`outline.ts`/`stats.ts` 负责 Typora 交互层，`tree.ts` 负责懒加载目录树，`main.ts` 只做 DOM 绑定与命令分发。

**Tech Stack:** Tauri 2（Rust, MSVC）、Vite、原生 TypeScript、Vditor 4.0.1、Vitest（纯逻辑与 jsdom 组件测试）。

**Spec:** `docs/superpowers/specs/2026-12-20-typora-lite-design.md`

## Global Constraints

- 仅 Windows 10/11 x64；应用离线运行，不依赖 CDN 或任何远程资源。
- 不实现网页版；不实现图片显示/插入/粘贴上传、导出 PDF/HTML/Word、查找替换、命令面板、快速打开、多标签/多窗口、分屏并排预览、文件树重命名/删除/拖拽/文件监听、自动保存/最近文件/恢复上次文件夹、自动更新/代码签名/文件关联、Mermaid 等图表、macOS/Linux；不做 Typora 代码/主题资源的复制或破解。
- Vditor 固定 `4.0.1`，资源本地化到 `public/vditor/dist/`；只保留入口 JS/CSS、`lute`、`katex`、`highlight.js`（全部样式，含 `github` 与 `github-dark`）、`icons/ant.js`、`i18n/zh_CN.js`、`content-theme/light.css` 与 `dark.css`、`images`；不保留 MathJax、Mermaid、Graphviz、ECharts、markmap、abcjs、smiles-drawer、flowchart.js、wavedrom、plantuml。
- 隐藏 Vditor 固定工具栏（`toolbarConfig.hide: true`），但配置工具栏项 `['headings','bold','italic','strike','|','quote','list','ordered-list','check','|','code','inline-code','link','table','|','undo','redo','|','edit-mode']` 以保留隐藏 DOM 供命令触发；不配置 `upload`、`image`、`export`；禁用 Vditor 内置 counter 与 outline。
- Typora 式菜单栏：`文件 / 编辑 / 段落 / 格式 / 视图 / 主题 / 帮助`，访问键 `Alt+F/E/P/O/V/T/H`；菜单项与快捷键按设计文档第 4 节，不得增删或改名。
- 快捷键映射对齐 Typora Windows：文件 `Ctrl+N/O/Shift+O/S/Shift+S`；段落/格式 `Ctrl+1..6/0`、`Ctrl+Shift+Q/[/]/X/K/M`、`Ctrl+T`、`Ctrl+B/I`、`Alt+Shift+5`、`Ctrl+Shift+`` ` ``、`Ctrl+K`；视图 `Ctrl+/`、`F8`、`F9`、`F11`、`Ctrl+Shift+L/1/3`；编辑 `Ctrl+Z/Y/A`（`Ctrl+X/C/V` 编辑器内走原生，不拦截）。快捷键匹配对 `[`、`]`、`` ` ``、`5` 使用 `event.code`，避免 Shift 改变 `event.key`。
- 菜单项点击不能抢走编辑器选区（`mousedown` 阻止默认）。格式/段落命令通过隐藏 Vditor 工具栏按钮或 Vditor API 执行；若实测某按钮 DOM 不可用，记录 Ruling 并改走等价 API，不能改变命令契约。
- 未保存基准：每次载入或保存后，以 Vditor `getValue()` 的规范化文本作为 `savedContent`；保存时整篇写回当前 `getValue()`（源代码模式下同样生效）。
- 未保存弹窗为应用内自绘三选“保存 / 不保存 / 取消”；新建、切换文件、退出共用；取消或保存失败必须中止原操作；未命名选“保存”走另存为；关闭窗口用 `onCloseRequested` 拦截，确认后 `destroy()`；菜单“退出”调用 `getCurrentWindow().close()` 并触发同一拦截。
- 文件树只显示目录与扩展名为 `.md` / `.markdown`（大小写不敏感）的文件，跳过名称以 `.` 开头的项；排序为目录优先、同级按名称不区分大小写。
- 未命名显示 `未命名`，另存为默认文件名 `未命名.md`；标题格式 `● 文件名 — Typora Lite`（有未保存改动时带 `● ` 前缀），否则 `文件名 — Typora Lite`。
- 侧边栏标签页：`文件` / `大纲`；`Ctrl+Shift+L` 切换侧边栏、`Ctrl+Shift+1` 显示大纲、`Ctrl+Shift+3` 显示文件树。大纲提取 ATX 标题（跳过节围栏代码块），点击滚动到 IR 视图对应标题。
- 状态栏显示 `字数 N · 字符 M` 与模式文案 `即时渲染` / `源代码模式`；字数按 CJK 字符逐字 + 拉丁/数字连续词计数，字符数按去除空白后的码点数计数。
- 写作模式：源代码模式用 Vditor `sv` 模式并通过 CSS 隐藏预览面板达到全宽源码；专注模式仅高亮当前顶层块；打字机模式使用 Vditor `typewriterMode` 并在切换时触发重排；全屏使用 Fullscreen API；菜单显示勾选状态。
- 主题 `light` / `dark`，同时切换应用外壳、Vditor 主题、内容主题（`light` / `dark`）与代码高亮（`github` / `github-dark`），持久化在 `localStorage` 键 `typora-lite:theme`。
- Tauri capabilities 最小化：`core:default`、`dialog:default`、`clipboard-manager:default`、`core:window:allow-destroy`、`core:window:allow-close`、`core:window:allow-set-title`；若 clipboard 默认为空则另加 `clipboard-manager:allow-read-text`、`clipboard-manager:allow-write-text`，以实际 schema 校验为准；不开放 shell。
- Rust 命令名固定：`read_markdown_file(path: String) -> Result<String, String>`、`write_markdown_file(path: String, content: String) -> Result<(), String>`、`list_directory(path: String) -> Result<Vec<DirEntry>, String>`；`DirEntry` 序列化为 `{ name, path, isDir }`。

## Review Focus

- **菜单/快捷键执行后选区丢失**：选中文本后用格式菜单或 `Ctrl+B` 加粗，必须作用于原选区而不是丢失选区或整个文档。由 Task 9 手动冒烟逐项验证（菜单项 `mousedown` 阻止默认聚焦丢失，命令使用 Vditor 保存的 range）。
- **Vditor 载入规范化导致误判未保存**：打开含 CRLF 或不同列表符号的文件后，未编辑时 `dirty` 必须为 `false`、标题无 `●`。由 Task 5 `loading_normalized_content_uses_editor_value_as_baseline` 与 Task 8 冒烟覆盖。
- **未保存流程中途取消或写入失败**：另存为取消、写入报错时必须保持原文档与当前路径不变，且不执行后续切换/新建；未命名选“保存”后取消另存为也必须中止。由 Task 5 `cancel_unsaved_aborts_action`、`save_as_cancel_aborts_action`、`write_failure_keeps_document_and_aborts`、`untitled_save_uses_save_as_and_cancel_aborts` 覆盖。
- **Windows 路径与特殊文件名**：反斜杠、中文、空格文件名在标题、另存为默认名和文件树激活项匹配中必须正确。由 Task 3 路径测试与 Task 6 `set_active_matches_windows_path_with_spaces_and_chinese` 覆盖。
- **源代码模式与目录/关闭异常**：`Ctrl+/` 切到源码再切回后内容不丢、编辑会标记未保存、保存写回源码内容；目录不存在/不可读要提示且不崩溃；未保存时关闭窗口选保存后窗口必须真正关闭、选取消保持打开。由 Task 2 缺失路径测试、Task 8 目录错误捕获与 Task 8/9 手动冒烟覆盖。

---

### Task 1: 安装桌面构建工具链并搭建 Tauri 2 + Vite 最小骨架

**Files:**
- Create: `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.ts`, `src/styles.css`, `.gitignore`
- Create: `src-tauri/Cargo.toml`, `src-tauri/build.rs`, `src-tauri/src/main.rs`, `src-tauri/src/lib.rs`, `src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json`
- Create: `src-tauri/icons/*`（通过 `npx tauri icon` 生成）

**Interfaces:**
- Consumes: 无
- Produces: 可 `npm run tauri dev` / `cargo check` 的最小工程；前端脚本 `dev`（端口 1420 strict）、`build`（`tsc --noEmit && vite build`）、`test`（`vitest run`）、`typecheck`（`tsc --noEmit`）、`tauri`（`tauri`）。

- [ ] **Step 1: 安装 Rust 与 MSVC 生成工具**

Run（管理员 PowerShell，耗时较长）：
```powershell
winget install --id Microsoft.VisualStudio.2022.BuildTools -e --accept-package-agreements --accept-source-agreements --override "--quiet --wait --norestart --nocache --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
winget install --id Rustlang.Rustup -e --accept-package-agreements --accept-source-agreements
```
Verify（新 shell，若 PATH 尚未刷新则用 `$env:USERPROFILE\.cargo\bin\rustc.exe`）：
```powershell
& "$env:USERPROFILE\.cargo\bin\rustc.exe" --version
& "$env:USERPROFILE\.cargo\bin\cargo.exe" --version
& "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
```
Expected: 输出 `rustc 1.xx`、`cargo 1.xx`、VS Build Tools 安装路径，均非空。

- [ ] **Step 2: 写最小前端工程配置**

`package.json` 关键内容：`"type": "module"`；scripts 按 Interfaces；dependencies：`@tauri-apps/api@^2`、`@tauri-apps/plugin-dialog@^2`、`@tauri-apps/plugin-clipboard-manager@^2`、`vditor@4.0.1`；devDependencies：`@tauri-apps/cli@^2`、`vite`、`typescript`、`vitest`。执行：
```powershell
npm install
```
`tsconfig.json`：`strict: true`、`target: ES2022`、`module: ESNext`、`moduleResolution: Bundler`、`noEmit: true`、`types: ["vite/client"]`、`include: ["src"]`。
`vite.config.ts`：
```ts
import { defineConfig } from 'vite'

export default defineConfig({
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: { target: 'chrome120' },
})
```
`.gitignore` 包含 `node_modules/`、`dist/`、`src-tauri/target/`、`src-tauri/gen/`、`.superpowers/`。

- [ ] **Step 3: 写最小 Tauri 2 工程**

`src-tauri/Cargo.toml`：包名 `typora-lite`，`edition = "2021"`；`[lib] name = "typora_lite_lib"`、`crate-type = ["staticlib", "cdylib", "rlib"]`；dependencies：`tauri = { version = "2", features = [] }`、`tauri-plugin-dialog = "2"`、`tauri-plugin-clipboard-manager = "2"`、`serde = { version = "1", features = ["derive"] }`、`serde_json = "1"`；build-dependencies：`tauri-build = { version = "2", features = [] }`；dev-dependencies：`tempfile = "3"`。
`build.rs` 调用 `tauri_build::build()`；`src/main.rs` 调 `typora_lite_lib::run()`；`src/lib.rs` 初始：
```rust
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```
`src-tauri/tauri.conf.json`：`productName: "Typora Lite"`、`version: "0.1.0"`、`identifier: "com.typoralite.desktop"`、`build.beforeDevCommand: "npm run dev"`、`build.devUrl: "http://localhost:1420"`、`build.beforeBuildCommand: "npm run build"`、`build.frontendDist: "../dist"`；`app.windows[0]`：`title: "Typora Lite"`、`width: 1100`、`height: 760`、`minWidth: 720`、`minHeight: 480`；`app.security.csp: null`；`bundle.active: true`、`bundle.targets: ["nsis"]`、`bundle.icon` 指向 `icons/` 下 32x32/128x128/128x128@2x/icon.icns/icon.ico。
`src-tauri/capabilities/default.json`：`identifier: "default"`、`windows: ["main"]`、`permissions: ["core:default", "dialog:default", "clipboard-manager:default", "core:window:allow-destroy", "core:window:allow-close", "core:window:allow-set-title"]`。若 `cargo check`/构建提示权限标识无效，按 `src-tauri/gen/schemas` 或编译报错给出的实际权限名修正（如显式加 `clipboard-manager:allow-read-text`、`clipboard-manager:allow-write-text`），并记录 Ruling。

- [ ] **Step 4: 生成应用图标**

生成一张 1024×1024 PNG（蓝色圆角底 + 白色圆点即可）保存为 `app-icon.png`，执行 `npx tauri icon app-icon.png`，确认 `src-tauri/icons/` 含 `icon.ico` 等文件。

- [ ] **Step 5: 写最小页面并验证编译**

`index.html` 先只写最小页面（含 `<div id="app">Typora Lite</div>` 与 `<script type="module" src="/src/main.ts"></script>`，Vditor 的引入留到 Task 4）；`src/main.ts` 先只写 `import './styles.css'` 与 `document.title = 'Typora Lite'`；`src/styles.css` 先写基础样式（`html, body { height: 100%; margin: 0; }`）。
Run:
```powershell
npm run typecheck
npm run build
cargo check --manifest-path src-tauri/Cargo.toml
```
Expected: 三条命令均成功退出（`dist/` 已生成，首次 Rust 编译较慢）。

- [ ] **Step 6: Commit**

```powershell
git add -A
git commit -m "chore: 搭建 Tauri 2 + Vite + TypeScript 最小骨架"
```

---

### Task 2: Rust 文件读写与目录列表命令

**Files:**
- Modify: `src-tauri/src/lib.rs`
- Test: `src-tauri/src/lib.rs` 内 `#[cfg(test)] mod tests`

**Interfaces:**
- Consumes: Task 1 的 Tauri 工程
- Produces:
```rust
#[derive(Debug, serde::Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DirEntry { pub name: String, pub path: String, pub is_dir: bool }

#[tauri::command]
pub fn read_markdown_file(path: String) -> Result<String, String>;
#[tauri::command]
pub fn write_markdown_file(path: String, content: String) -> Result<(), String>;
#[tauri::command]
pub fn list_directory(path: String) -> Result<Vec<DirEntry>, String>;
```
`run()` 的 `invoke_handler` 注册这三个命令。

- [ ] **Step 1: 写失败测试**

在 `src-tauri/src/lib.rs` 增加 `#[cfg(test)] mod tests`，使用 `tempfile::tempdir()`：
- `writes_and_reads_utf8_text`：写入 `"# 标题\n\n正文 😀"` 后读回相等。
- `read_missing_file_returns_error`：读不存在路径返回 `Err`。
- `write_missing_parent_returns_error`：写向不存在父目录的路径返回 `Err`。
- `list_directory_filters_and_sorts`：临时目录创建目录 `b-dir`、`A-dir`、`.git`，文件 `note.md`、`README.MD`、`doc.markdown`、`image.png`、`.hidden.md`；断言结果依次为 `A-dir`(dir)、`b-dir`(dir)、`doc.markdown`、`note.md`、`README.MD`，且 `path` 为完整路径、`DirEntry` 序列化 JSON 含 `isDir` 字段。
- `list_directory_missing_path_returns_error`：不存在目录返回 `Err`。

- [ ] **Step 2: 运行测试确认失败**

Run: `cargo test --manifest-path src-tauri/Cargo.toml`
Expected: 编译失败（函数/结构体尚未定义）。

- [ ] **Step 3: 实现命令并注册**

`read_markdown_file` 用 `std::fs::read_to_string`；`write_markdown_file` 用 `std::fs::write`；失败用 `map_err(|e| e.to_string())`。`list_directory` 用 `std::fs::read_dir`：跳过名称以 `.` 开头的条目；目录或扩展名小写后为 `md` / `markdown` 的文件保留；按 `(not is_dir, name.to_lowercase())` 排序；`path` 用 `entry.path().to_string_lossy().into_owned()`。在 `tauri::Builder::default()` 后加 `.invoke_handler(tauri::generate_handler![read_markdown_file, write_markdown_file, list_directory])`。

- [ ] **Step 4: 运行测试确认通过**

Run: `cargo test --manifest-path src-tauri/Cargo.toml`
Expected: 5 个测试全部通过。

- [ ] **Step 5: Commit**

```powershell
git add src-tauri/src/lib.rs
git commit -m "feat(backend): 增加 Markdown 文件读写与目录列表命令"
```

---

### Task 3: 前端文件状态纯逻辑

**Files:**
- Create: `src/file-state.ts`, `src/file-state.test.ts`

**Interfaces:**
- Consumes: 无
- Produces:
```ts
export type UnsavedChoice = 'save' | 'discard' | 'cancel'
export function isDirty(content: string, savedContent: string): boolean
export function fileNameFromPath(path: string | null): string
export function windowTitle(path: string | null, dirty: boolean): string
```
约定：`path` 为 `null` 或空时 `fileNameFromPath` 返回 `'未命名'`；`windowTitle` 返回 `${dirty ? '● ' : ''}${fileNameFromPath(path)} — Typora Lite`。

- [ ] **Step 1: 写失败测试** `src/file-state.test.ts`

```ts
import { describe, expect, it } from 'vitest'
import { fileNameFromPath, isDirty, windowTitle } from './file-state'

describe('file-state', () => {
  it('isDirty compares current content with saved baseline', () => {
    expect(isDirty('abc', 'abc')).toBe(false)
    expect(isDirty('# 新标题', '# 旧标题')).toBe(true)
  })
  it('fileNameFromPath supports Windows and POSIX paths', () => {
    expect(fileNameFromPath(null)).toBe('未命名')
    expect(fileNameFromPath('')).toBe('未命名')
    expect(fileNameFromPath('C:\\notes\\日记 2026.md')).toBe('日记 2026.md')
    expect(fileNameFromPath('/home/me/a.md')).toBe('a.md')
  })
  it('windowTitle marks dirty documents with a leading dot', () => {
    expect(windowTitle(null, false)).toBe('未命名 — Typora Lite')
    expect(windowTitle('C:\\notes\\日记.md', true)).toBe('● 日记.md — Typora Lite')
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test`
Expected: FAIL，提示找不到 `./file-state`。

- [ ] **Step 3: 实现 `src/file-state.ts`**（按 Interfaces 的三个函数；路径先去掉末尾 `/` 或 `\`，再按 `/` 或 `\` 分段取最后一段）。

- [ ] **Step 4: 运行测试确认通过**

Run: `npm test`
Expected: PASS。

- [ ] **Step 5: Commit**

```powershell
git add src/file-state.ts src/file-state.test.ts
git commit -m "feat(frontend): 增加文件状态纯逻辑与测试"
```

---

### Task 4: 本地化 Vditor 资源、编辑器封装与 Typora 风格页面骨架

**Files:**
- Create: `public/vditor/...`、`src/editor.ts`, `src/vditor.d.ts`
- Replace: `index.html`, `src/styles.css`, `src/main.ts`

**Interfaces:**
- Consumes: Task 1 的 Vite 页面与 `vditor` 依赖
- Produces:
```ts
export type EditorTheme = 'light' | 'dark'
export interface EditorCallbacks { onInput(value: string): void }
export interface EditorHandle {
  getValue(): string
  setValue(markdown: string): void
  setTheme(theme: EditorTheme): void
  focus(): void
  destroy(): void
  getSelectionText(): string
  deleteSelection(): void
  insertText(text: string): void
  selectAll(): void
  clickToolbar(name: string): boolean
  setHeading(level: 0 | 1 | 2 | 3 | 4 | 5 | 6): boolean
  insertMathBlock(): void
  setSourceMode(enabled: boolean): void
  isSourceMode(): boolean
  setTypewriterMode(enabled: boolean): void
}
export function createEditor(container: HTMLElement, theme: EditorTheme, callbacks: EditorCallbacks): EditorHandle
```
HTML 固定元素 id：`#menubar`、`#sidebar`、`#tab-files`、`#tab-outline`、`#panel-files`、`#panel-outline`、`#folder-name`、`#btn-refresh`、`#tree`、`#outline`、`#editor`、`#statusbar`、`#status-count`、`#status-mode`、`#unsaved-modal`、`#unsaved-message`、`#unsaved-save`、`#unsaved-discard`、`#unsaved-cancel`、`#toast`。

- [ ] **Step 1: 复制 Vditor 4.0.1 裁剪后的本地资源**

从 `node_modules/vditor/dist` 复制到 `public/vditor/dist/`：
```powershell
New-Item -ItemType Directory -Force public/vditor/dist/js/lute, public/vditor/dist/js/katex, public/vditor/dist/js/highlight.js, public/vditor/dist/js/icons, public/vditor/dist/js/i18n, public/vditor/dist/css/content-theme, public/vditor/dist/images | Out-Null
Copy-Item node_modules/vditor/dist/index.min.js public/vditor/dist/
Copy-Item node_modules/vditor/dist/index.css public/vditor/dist/
Copy-Item -Recurse node_modules/vditor/dist/js/lute/* public/vditor/dist/js/lute/
Copy-Item -Recurse node_modules/vditor/dist/js/katex/* public/vditor/dist/js/katex/
Copy-Item -Recurse node_modules/vditor/dist/js/highlight.js/* public/vditor/dist/js/highlight.js/
Copy-Item node_modules/vditor/dist/js/icons/ant.js public/vditor/dist/js/icons/
Copy-Item node_modules/vditor/dist/js/i18n/zh_CN.js public/vditor/dist/js/i18n/
Copy-Item node_modules/vditor/dist/css/content-theme/light.css, node_modules/vditor/dist/css/content-theme/dark.css public/vditor/dist/css/content-theme/
Copy-Item -Recurse node_modules/vditor/dist/images/* public/vditor/dist/images/
Copy-Item node_modules/vditor/LICENSE public/vditor/LICENSE
```
确认没有复制 `mathjax`、`mermaid`、`graphviz`、`echarts`、`markmap`、`abcjs`、`smiles-drawer`、`flowchart.js`、`wavedrom`、`plantuml` 目录。

- [ ] **Step 2: 写 Typora 风格页面骨架与样式**

`index.html`：`lang="zh-CN"`，加 data-URI favicon 避免 404；head 引入 `./vditor/dist/index.css`；body：
```html
<div id="app">
  <header id="menubar"></header>
  <div class="workspace">
    <aside id="sidebar">
      <div class="sidebar-tabs">
        <button id="tab-files" type="button" class="active">文件</button>
        <button id="tab-outline" type="button">大纲</button>
      </div>
      <section id="panel-files">
        <div class="sidebar-head"><span id="folder-name">未打开文件夹</span><button id="btn-refresh" type="button" title="刷新">↻</button></div>
        <div id="tree"></div>
      </section>
      <section id="panel-outline" hidden><div id="outline"></div></section>
    </aside>
    <main id="editor-wrap"><div id="editor"></div></main>
  </div>
  <footer id="statusbar">
    <span id="status-count">字数 0 · 字符 0</span>
    <span class="spacer"></span>
    <span id="status-mode">即时渲染</span>
  </footer>
  <div id="unsaved-modal" class="modal-backdrop" hidden>…（#unsaved-message、#unsaved-save、#unsaved-discard、#unsaved-cancel）</div>
  <div id="toast" class="toast" role="status" hidden></div>
</div>
```
末尾先引 `./vditor/dist/index.min.js`，再引 `<script type="module" src="/src/main.ts"></script>`。
`src/styles.css` 全部自绘（clean-room，不复制 Typora 资源）：
- `html, body` 全高无外边距；`#app` flex column 全高；`#menubar` 高约 30px 顶栏；`.workspace` flex row 占满剩余；`#sidebar` 宽约 260px、`#sidebar.collapsed { display: none; }`；`#editor-wrap` flex 1 + 相对定位；`#editor` 绝对定位铺满；`#statusbar` 高约 24px。
- 浅色/深色通过 `html[data-theme="dark"]` CSS 变量切换外壳（背景、文字、边框、菜单、侧边栏、状态栏）。
- 内容排版近似 Typora GitHub 风格：`.vditor` 无边框；`.vditor-reset` 最大宽度约 860px 居中、正文约 16px / 行高 1.7、标题上下间距与分隔线、代码块圆角与背景、引用左边框、表格边框等；深色主题对应配色。
- 模态框遮罩居中、toast 固定在底部居中、错误态 `.toast--error`。
- 源代码模式：`html.source-mode .vditor-preview { display: none !important; }` 并让 `.vditor-sv` 占满可用宽度、隐藏源码区双栏样式（实际选择器以 Task 4 冒烟 DOM 为准调整）。
- 专注模式：`html.focus-mode .vditor-ir .vditor-reset > * { opacity: 0.28; transition: opacity .15s; }`、`html.focus-mode .vditor-ir .vditor-reset > .focus-current { opacity: 1; }`。

- [ ] **Step 3: 实现 `src/vditor.d.ts` 与 `src/editor.ts`**

`vditor.d.ts` 声明 `window.Vditor` 构造签名与实例方法 `getValue/setValue/setTheme/focus/destroy/getSelection/deleteValue/insertValue/insertMD/getCurrentMode`，以及可选内部属性 `vditor.options.typewriterMode`。
`createEditor` 使用 `window.Vditor`，options：
- `cdn: './vditor'`、`mode: 'ir'`、`theme: theme === 'dark' ? 'dark' : 'classic'`、`icon: 'ant'`、`lang: 'zh_CN'`、`height: '100%'`、`width: '100%'`、`value: ''`、`placeholder: '开始写作…'`、`cache: { enable: false }`、`counter: { enable: false }`、`outline: { enable: false, position: 'left' }`、`typewriterMode: false`、`toolbarConfig: { hide: true, pin: false }`、`toolbar: ['headings','bold','italic','strike','|','quote','list','ordered-list','check','|','code','inline-code','link','table','|','undo','redo','|','edit-mode']`、`preview: { theme: { current: theme === 'dark' ? 'dark' : 'light' }, hljs: { style: theme === 'dark' ? 'github-dark' : 'github' } }`、`input: (value) => callbacks.onInput(value)`。
- 实现所有 `EditorHandle` 方法：
  - `setValue` → `vditor.setValue(markdown, true)`；`getValue` → `vditor.getValue()`；`setTheme` → `vditor.setTheme(theme === 'dark' ? 'dark' : 'classic', theme === 'dark' ? 'dark' : 'light', theme === 'dark' ? 'github-dark' : 'github')`。
  - `getSelectionText` → `vditor.getSelection()`；`deleteSelection` → `vditor.deleteValue()`。
  - `insertText(text)` → 先 `focus()`，尝试 `document.execCommand('insertText', false, text)`（返回 false 时回退 `vditor.insertValue(text, true)`）。
  - `selectAll()` → 若源代码模式（`getCurrentMode() === 'sv'`）聚焦对应文本区并 `.select()`，否则聚焦 IR 内容元素后 `document.execCommand('selectAll')`（均需在冒烟中验证）。
  - `clickToolbar(name)` → 在 `container` 内查 `.vditor-toolbar button[data-type="${name}"]` 并 `.click()`，找不到返回 `false`。
  - `setHeading(level)` → `level` 1–6 时点击 `.vditor-toolbar button[data-tag="h${level}"]`；`level` 0 时查找 `button[data-type="headings"]`，若带 `vditor-menu--current` 则点击（取消标题）并返回 true，否则直接返回 true（当前非标题，无需修改）；找不到按钮返回 `false`。
  - `insertMathBlock()` → `focus()` 后调用 `vditor.insertMD('\n$$\n\n$$\n')`（若实测光标/内容不正确，改用等价 `insertValue`/换行拼接，记录 Ruling）。
  - `setSourceMode(enabled)` → 点击隐藏工具栏 `button[data-mode="sv"]`（启用）或 `button[data-mode="ir"]`（关闭），并切换 `document.documentElement.classList.toggle('source-mode', enabled)`；`isSourceMode()` 用 `vditor.getCurrentMode() === 'sv'`。
  - `setTypewriterMode(enabled)` → 设置内部 `vditor.vditor.options.typewriterMode = enabled` 后 `window.dispatchEvent(new Event('resize'))` 触发重排，并在启用时 `focus()`。
  - 创建时把实例保存到闭包，返回对象；所有 DOM 查找限定在 `container` 内避免多实例冲突。

- [ ] **Step 4: 临时 `main.ts` 接入编辑器与主题初始化**

读取 `localStorage.getItem('typora-lite:theme')`（`'dark'` 以外均视为 `'light'`），设置 `document.documentElement.dataset.theme`，调用 `createEditor(container, theme, { onInput: () => {} })`。此时不绑定菜单。

- [ ] **Step 5: 验证**

Run:
```powershell
npm test
npm run typecheck
npm run build
```
Expected: 全部成功；`dist/vditor/dist/index.min.js` 等资源存在。
启动 `npm run dev`，用浏览器打开 `http://localhost:1420`：`.vditor-ir` 出现；控制台无错误且无 404；`document.querySelector('.vditor-toolbar--hide')` 存在；隐藏工具栏内 `button[data-type="bold"]`、`button[data-tag="h1"]`、`button[data-mode="sv"]`、`button[data-mode="ir"]` 均存在；没有任何 `.vditor-toolbar` 可见（高度为 0 / display none）；在 localStorage 写入 `typora-lite:theme=dark` 后刷新，`.vditor--dark` 存在且 `#vditorContentTheme` 的 href 以 `dark.css` 结尾。

- [ ] **Step 6: Commit**

```powershell
git add public/vditor src/editor.ts src/vditor.d.ts index.html src/styles.css src/main.ts
git commit -m "feat(frontend): 本地化 Vditor 并搭建 Typora 风格编辑器与外壳"
```

---

### Task 5: 文档控制器（打开/保存/新建与未保存三选流程）

**Files:**
- Create: `src/files.ts`, `src/files.test.ts`

**Interfaces:**
- Consumes: Task 3 的 `isDirty`、`fileNameFromPath`、`UnsavedChoice`
- Produces:
```ts
export interface FileGateway {
  read(path: string): Promise<string>
  write(path: string, content: string): Promise<void>
  chooseFile(): Promise<string | null>
  chooseSavePath(defaultPath: string): Promise<string | null>
}
export interface EditorPort { getValue(): string; setValue(markdown: string): void }
export interface DocumentState { path: string | null; dirty: boolean }
export interface DocumentControllerOptions {
  gateway: FileGateway
  editor: EditorPort
  promptUnsaved: (fileName: string) => Promise<UnsavedChoice>
  onStateChange?: (state: DocumentState) => void
  onError?: (message: string) => void
}
export class DocumentController {
  constructor(options: DocumentControllerOptions)
  get currentPath(): string | null
  isDirty(): boolean
  notifyInput(): void
  async confirmUnsavedChanges(): Promise<boolean>
  async newDocument(): Promise<boolean>
  async openFile(): Promise<boolean>
  async openPath(path: string): Promise<boolean>
  async save(): Promise<boolean>
  async saveAs(): Promise<boolean>
}
```
行为约定：
- `load(path, content)`：`editor.setValue(content)` 后立即把 `editor.getValue()` 存入 `savedContent`，并 emit state（`dirty: false`）。
- `openPath(path)` 若 `path === currentPath` 直接返回 `true`，不提示、不重载。
- `newDocument` / `openPath` 先调用 `confirmUnsavedChanges()`；返回 `false` 时中止且不改状态。`openFile` 先选文件，取消返回 `false` 且不提示。
- `confirmUnsavedChanges`：不 dirty 返回 `true`；弹窗前文件名用 `fileNameFromPath(currentPath)`；`cancel` 返回 `false`，`discard` 返回 `true`，`save` 调用 `save()`。
- `save`：`currentPath === null` 时走 `saveAs()`。`saveAs` 默认名 `currentPath ? fileNameFromPath(currentPath) : '未命名.md'`；取消返回 `false`；成功更新 `currentPath` 与 `savedContent` 为写入内容并 emit state。写入/读取/对话框抛错时调用 `onError(\`打开文件失败：${detail}\`)` 或 `onError(\`保存失败：${detail}\`)` 并返回 `false`，不改当前路径与基准。

- [ ] **Step 1: 写失败测试** `src/files.test.ts`

用内存假实现：`editor` 的 `setValue` 模拟 Vditor 规范化（例如把 `\r\n` 换成 `\n`）；`gateway` 记录 `write` 调用并可配置抛错/对话框返回值；`promptUnsaved` 用 `vi.fn()`。至少包含：
```ts
it('loading_normalized_content_uses_editor_value_as_baseline', ...)
// gateway.read 返回 "line1\r\nline2\r\n"，editor.setValue 后 getValue 返回 "line1\nline2\n"
// openPath 后 isDirty() === false，state 回调最后为 { path, dirty: false }
it('typing_marks_dirty_and_emits_state', ...)
it('cancel_unsaved_aborts_action', ...) // prompt='cancel' 时 openPath/newDocument 返回 false 且状态不变
it('discard_unsaved_proceeds_to_new_document', ...)
it('untitled_save_uses_save_as_and_cancel_aborts', ...) // dirty + save + chooseSavePath=null → 返回 false，仍 dirty，路径不变
it('save_as_cancel_aborts_action', ...) // 已有路径时选保存但另存为取消：不写入且中止
it('write_failure_keeps_document_and_aborts', ...) // write 抛错：返回 false，onError 被调用，路径/基准不变
it('successful_save_writes_current_value_and_clears_dirty', ...)
it('save_as_defaults_to_untitled_md_and_updates_path', ...)
it('open_file_cancel_does_not_prompt_unsaved', ...)
it('open_same_path_is_noop', ...)
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test`
Expected: FAIL，找不到 `./files`。

- [ ] **Step 3: 实现 `src/files.ts`**（严格按 Interfaces 与行为约定；错误 detail 用 `err instanceof Error ? err.message : String(err)`）。

- [ ] **Step 4: 运行测试确认通过**

Run: `npm test`
Expected: 全部 PASS（含 Task 3 测试）。

- [ ] **Step 5: Commit**

```powershell
git add src/files.ts src/files.test.ts
git commit -m "feat(frontend): 增加文档控制器与未保存流程测试"
```

---

### Task 6: 未保存三选弹窗与懒加载文件树组件

**Files:**
- Create: `src/confirm.ts`, `src/confirm.test.ts`, `src/tree.ts`, `src/tree.test.ts`
- Modify: `package.json`（devDependencies 增加 `jsdom`）

**Interfaces:**
- Consumes: Task 3 的 `UnsavedChoice`
- Produces:
```ts
// src/confirm.ts
export function askUnsaved(displayName: string): Promise<UnsavedChoice>

// src/tree.ts
export interface DirEntry { name: string; path: string; isDir: boolean }
export interface FileTreeOptions {
  listDirectory(path: string): Promise<DirEntry[]>
  onSelectFile(path: string): void
  onError(message: string): void
}
export class FileTree {
  constructor(rootEl: HTMLElement, options: FileTreeOptions)
  async setRoot(rootPath: string | null): Promise<void>
  async refresh(): Promise<void>
  setActive(path: string | null): void
}
```
约定：`askUnsaved` 读取 `index.html` 中固定 id 的模态元素，显示 `#unsaved-modal` 并设置 `#unsaved-message` 为 `“${displayName}”有未保存的更改，是否保存？`；点击 `#unsaved-save`/`#unsaved-discard`/`#unsaved-cancel` 或按 `Escape` 分别 resolve `'save'`/`'discard'`/`'cancel'`，随后隐藏模态并移除本次监听。
`FileTree`：`setRoot(null)` 清空 `#tree` 并显示空态文案 `打开一个文件夹以查看 Markdown 文件`；`setRoot(path)` 存根路径并调用 `listDirectory(path)` 渲染第一层；目录项是 `.tree-dir` 按钮，首次点击才调用 `listDirectory` 加载子级并显示，再次点击折叠/展开；文件项是 `.tree-file` 按钮，点击调用 `onSelectFile(entry.path)`；列表加载失败调用 `onError(message)`。`setActive` 通过遍历 `.tree-file` 比较 `dataset.path === path` 切换 `.active`（不要用 CSS 选择器拼接 Windows 路径）。`refresh` 用已保存根路径重新加载（根路径为 `null` 时无操作）。

- [ ] **Step 1: 安装 jsdom 并写失败测试**

Run: `npm install -D jsdom`
`src/confirm.test.ts` 顶部加 `// @vitest-environment jsdom`，beforeEach 设置 `document.body.innerHTML` 为与 `index.html` 一致的模态结构并清空 `hidden` 状态。测试：`ask_unsaved_resolves_each_choice`（分别点击三个按钮，断言 resolve 值且 `#unsaved-modal.hidden === true`）、`escape_resolves_cancel`。
`src/tree.test.ts` 同样 jsdom，测试：
- `renders_root_entries_and_empty_state`：`setRoot(null)` 显示空态；`setRoot('C:\\notes')` 后列出传入条目。
- `clicking_directory_loads_children_lazily_and_toggles`：第一次点击 `.tree-dir` 调用一次 `listDirectory`，第二次不重复调用且子级隐藏/显示切换。
- `clicking_file_calls_on_select`。
- `set_active_matches_windows_path_with_spaces_and_chinese`：路径 `C:\notes\我的 日记\a.md` 设置为 active 后对应 `.tree-file` 有 `.active`，其他没有。
- `refresh_reloads_root_and_errors_call_on_error`：第二次调用 `listDirectory`；reject 时 `onError` 收到消息且组件不抛出未处理异常。

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test`
Expected: FAIL，找不到 `./confirm`、`./tree`。

- [ ] **Step 3: 实现 `src/confirm.ts` 与 `src/tree.ts`**（严格按 Interfaces 与约定；`tree.ts` 使用 DOM API `createElement`/`textContent`，不要用 `innerHTML` 拼路径或文件名）。

- [ ] **Step 4: 运行测试确认通过**

Run: `npm test`
Expected: 全部 PASS。

- [ ] **Step 5: Commit**

```powershell
git add package.json package-lock.json src/confirm.ts src/confirm.test.ts src/tree.ts src/tree.test.ts
git commit -m "feat(frontend): 增加未保存三选弹窗与文件树组件"
```

---

### Task 7: Typora 式菜单栏、侧边栏大纲与字数统计

**Files:**
- Create: `src/menu.ts`, `src/menu.test.ts`, `src/outline.ts`, `src/outline.test.ts`, `src/stats.ts`, `src/stats.test.ts`

**Interfaces:**
- Consumes: 无
- Produces:
```ts
// src/menu.ts
export type MenuCommand =
  | 'file.new' | 'file.open' | 'file.open-folder' | 'file.save' | 'file.save-as' | 'file.quit'
  | 'edit.undo' | 'edit.redo' | 'edit.cut' | 'edit.copy' | 'edit.paste' | 'edit.select-all'
  | 'paragraph.h1' | 'paragraph.h2' | 'paragraph.h3' | 'paragraph.h4' | 'paragraph.h5' | 'paragraph.h6' | 'paragraph.p'
  | 'paragraph.quote' | 'paragraph.ordered-list' | 'paragraph.unordered-list' | 'paragraph.task-list'
  | 'paragraph.code-block' | 'paragraph.math-block' | 'paragraph.table'
  | 'format.bold' | 'format.italic' | 'format.strike' | 'format.inline-code' | 'format.link'
  | 'view.source' | 'view.focus' | 'view.typewriter' | 'view.fullscreen'
  | 'view.toggle-sidebar' | 'view.outline' | 'view.files'
  | 'theme.light' | 'theme.dark' | 'help.about'
export interface MenuItemDefinition { label: string; command?: MenuCommand; shortcut?: string; separator?: boolean }
export interface MenuDefinition { label: string; accessKey: string; items: MenuItemDefinition[] }
export const MENUS: MenuDefinition[]
export function setupMenuBar(container: HTMLElement, onCommand: (command: MenuCommand) => void): void
export function setMenuChecked(container: HTMLElement, command: MenuCommand, checked: boolean): void

// src/outline.ts
export interface HeadingItem { level: 1 | 2 | 3 | 4 | 5 | 6; text: string; index: number }
export function extractHeadings(markdown: string): HeadingItem[]
export function renderOutline(container: HTMLElement, headings: HeadingItem[], onSelect: (heading: HeadingItem) => void): void

// src/stats.ts
export interface DocumentStats { words: number; characters: number }
export function countStats(markdown: string): DocumentStats
export function formatStats(stats: DocumentStats): string
```
菜单定义固定（`MENUS` 顺序：文件、编辑、段落、格式、视图、主题、帮助；accessKey 分别为 `F/E/P/O/V/T/H`；label 为中文）；菜单项按设计文档第 4 节，分隔线放在逻辑分组之间（文件：打开文件夹后、另存为后；编辑：重做后、粘贴后；段落：正文后、任务列表后；格式：删除线后；视图：全屏后、文件树前）；每项 `shortcut` 文案为设计文档中的文本（如 `Ctrl+Shift+S`、`Alt+Shift+5`、`Ctrl+Shift+` + 反引号、`F8`）。
交互约定：`setupMenuBar` 在 `container` 内构建 `.menubar-menu`（带 `.menubar-label` 与 `.menubar-dropdown`，`hidden` 初始）；点击标签打开/切换关闭其他菜单；点击菜单项触发 `onCommand(command)`（若有）并关闭所有菜单；菜单项 `mousedown` 调用 `event.preventDefault()` 防止抢选区，`click` 执行命令；点击 `container`/document 外部或按 `Escape` 关闭；`keydown` 监听 `Alt+F/E/P/O/V/T/H`（无 Ctrl）打开对应菜单并 `preventDefault`；`setMenuChecked` 给 `[data-command="..."]` 加/去 `.checked` 并设置 `aria-checked`。
`extractHeadings`：逐行扫描，围栏代码块（以 ` ``` ` 或 `~~~` 开头，允许缩进）内忽略；匹配 ATX 标题 `/^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/`，去掉尾部 `#` 与首尾空白，`text` 为空则跳过；`index` 按出现顺序从 0 递增。`renderOutline`：空数组显示 `暂无大纲`；否则用 `.outline-item`、`.outline-level-N` 按钮渲染，文本用 `textContent`，点击调用 `onSelect(heading)`。
`countStats`：`words` = 每个 CJK 字符（`/[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/g`）计 1 + 每个拉丁/数字词（`/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g`）计 1；`characters` = `Array.from(markdown.replace(/\s/g, '')).length`。`formatStats` 返回 `字数 ${words} · 字符 ${characters}`。

- [ ] **Step 1: 写失败测试**

- `src/menu.test.ts`（jsdom）：`renders_all_menus_with_access_keys`（7 个标签文本与 Alt 访问键）；`clicking_menu_item_emits_command_and_closes`；`menu_item_mousedown_prevents_default`；`escape_and_outside_click_close_menu`；`alt_f_opens_file_menu`；`set_checked_updates_aria_and_class`。
- `src/outline.test.ts`（node）：`extracts_atx_headings_with_levels_and_index`（含中文、多级、尾部 `#`）；`ignores_headings_inside_fenced_code_blocks`（``` 与 ~~~）；`returns_empty_for_no_headings`。另加 jsdom 测试 `render_outline_renders_empty_and_clickable_items`（空态文案；点击项回调收到对应 heading）。
- `src/stats.test.ts`：`counts_cjk_chars_and_latin_words`（`'你好 Typora Lite 2026!'` → words 5, characters 17）；`counts_empty_markdown_as_zero`（→ 0/0）；`formats_stats`（`{words:3, characters:8}` → `字数 3 · 字符 8`）。（字符数断言以实际 `replace(/\s/g,'')` 后的码点数为准：`你好TyporaLite2026!` 共 17 个码点。）

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test`
Expected: FAIL，找不到 `./menu`、`./outline`、`./stats`。

- [ ] **Step 3: 实现三个模块**（严格按 Interfaces 与约定；DOM 构造使用 `createElement`/`textContent`，不拼 `innerHTML` 用户文本）。

- [ ] **Step 4: 运行测试确认通过**

Run: `npm test`
Expected: 全部 PASS。

- [ ] **Step 5: Commit**

```powershell
git add src/menu.ts src/menu.test.ts src/outline.ts src/outline.test.ts src/stats.ts src/stats.test.ts
git commit -m "feat(frontend): 增加 Typora 式菜单栏、大纲与字数统计模块"
```

---

### Task 8: 快捷键映射、Tauri 桥接与主流程接线

**Files:**
- Create: `src/shortcuts.ts`, `src/shortcuts.test.ts`, `src/tauri.ts`
- Replace: `src/main.ts`
- Modify: `src/styles.css`、`index.html`（按需补类名/结构）

**Interfaces:**
- Consumes: Task 3 `windowTitle`/`fileNameFromPath`；Task 4 `createEditor`/`EditorHandle`；Task 5 `DocumentController`/`FileGateway`；Task 6 `askUnsaved`/`FileTree`/`DirEntry`；Task 7 `setupMenuBar`/`setMenuChecked`/`MenuCommand`/`extractHeadings`/`renderOutline`/`countStats`/`formatStats`
- Produces:
```ts
// src/shortcuts.ts
import type { MenuCommand } from './menu'
export interface KeyInput { key: string; code?: string; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; metaKey?: boolean }
export function shortcutToCommand(event: KeyInput): MenuCommand | null

// src/tauri.ts
import type { FileGateway } from './files'
import type { DirEntry } from './tree'
export const tauriGateway: FileGateway
export async function chooseFolder(): Promise<string | null>
export async function listDirectory(path: string): Promise<DirEntry[]>
export async function readClipboardText(): Promise<string>
export async function writeClipboardText(text: string): Promise<void>
```
`shortcutToCommand` 映射（无 Ctrl 修饰键要求的仅 F8/F9/F11；匹配时必须精确满足修饰键组合，Ctrl 组合中 `metaKey` 为 true 不算）：
- `Ctrl+N`→file.new，`Ctrl+O`→file.open，`Ctrl+Shift+O`→file.open-folder，`Ctrl+S`→file.save，`Ctrl+Shift+S`→file.save-as；
- `Ctrl+1..6`→paragraph.h1..h6，`Ctrl+0`→paragraph.p；
- `Ctrl+Shift+Q`→paragraph.quote，`Ctrl+Shift+[`→paragraph.ordered-list，`Ctrl+Shift+]`→paragraph.unordered-list，`Ctrl+Shift+X`→paragraph.task-list，`Ctrl+Shift+K`→paragraph.code-block，`Ctrl+Shift+M`→paragraph.math-block，`Ctrl+T`→paragraph.table；
- `Ctrl+B`→format.bold，`Ctrl+I`→format.italic，`Alt+Shift+5`→format.strike，`Ctrl+Shift+`` ` ``→format.inline-code，`Ctrl+K`→format.link；
- `Ctrl+/`→view.source，`F8`→view.focus，`F9`→view.typewriter，`F11`→view.fullscreen，`Ctrl+Shift+L`→view.toggle-sidebar，`Ctrl+Shift+1`→view.outline，`Ctrl+Shift+3`→view.files；
- `Ctrl+Z`→edit.undo，`Ctrl+Y`→edit.redo，`Ctrl+A`→edit.select-all；
- 不映射 `Ctrl+X/C/V`；其余返回 `null`。按键匹配使用 `event.code`（若提供）处理 `BracketLeft`（`[`/`{`）、`BracketRight`（`]`/`}`）、`Backquote`（`` ` ``/`~`）、`Digit5`（`5`/`%`），其余用 `event.key` 小写化（功能键保留 `F8` 等大小写）。
`tauri.ts`：`read/list/write` 命令参数 `{ path, content }` 与 Rust 命令一致；`open({ multiple:false, directory:false, filters:[{ name:'Markdown', extensions:['md','markdown'] }] })`；`save({ defaultPath, filters:[...] })`；`chooseFolder` 用 `open({ multiple:false, directory:true })`；返回值用 `typeof x === 'string' ? x : null` 归一化；剪贴板调用 `@tauri-apps/plugin-clipboard-manager` 的 `readText`/`writeText`。

- [ ] **Step 1: 写 `shortcuts.test.ts` 失败测试**

覆盖：所有文件快捷键；`Ctrl+Shift+S` 优先于 `Ctrl+S`；`Ctrl+1`~`6`/`Ctrl+0`；用 `code: 'BracketLeft', key: '{'` + Ctrl+Shift 得到 ordered-list、`BracketRight/'}'` 得到 unordered-list、`Backquote/'~'` 得到 inline-code、斜杠 `Ctrl+/` 得到 view.source；`Alt+Shift+5` 用 `code:'Digit5', key:'%'` 得到 format.strike；F8/F9/F11（不带修饰键）与带 Ctrl 时返回 null；未映射（如 `Ctrl+C`、`Ctrl+X`、`Ctrl+V`、随机字母）返回 null；`Ctrl+Shift+1/3/L` 得到 outline/files/toggle-sidebar。Run: `npm test`，Expected: FAIL 找不到 `./shortcuts`。

- [ ] **Step 2: 实现 `src/shortcuts.ts`，运行测试通过**

Run: `npm test`，Expected: PASS。

- [ ] **Step 3: 实现 `src/tauri.ts`**（按 Interfaces）。

- [ ] **Step 4: 接线 `src/main.ts`（文件流程 + Typora 外壳）**

- 主题：`loadTheme()` 读取 localStorage `typora-lite:theme`；`applyTheme(theme, persist)` 设置 `document.documentElement.dataset.theme`、`editor.setTheme(theme)`、`setMenuChecked(#menubar,'theme.light', theme==='light')`、`setMenuChecked(...,'theme.dark', theme==='dark')`；持久化写入 localStorage。
- 初始化：`setupMenuBar(#menubar, (command) => void handleCommand(command))`；创建编辑器（初始主题）；创建 `DocumentController`（`gateway: tauriGateway`、`editor`、`promptUnsaved: askUnsaved`、`onStateChange` 更新 `#doc-title` 无（已移除）→ 更新 `document.title` 与 `getCurrentWindow().setTitle(title).catch(() => {})`、`tree.setActive(state.path)`、刷新大纲/统计；`onError: (msg) => showToast(msg, true)`）；创建 `FileTree({ rootEl: #tree, listDirectory, onSelectFile: (path) => void controller.openPath(path), onError: (msg) => showToast(msg, true) })`；初始调用一次状态渲染（`document.title = '未命名 — Typora Lite'`）。
- `showToast(message, isError=false, ms=3000)` 控制 `#toast`；错误持续 4 秒。
- 统计与大纲：`refreshStats()` 用 `editor.getValue()` 算 `formatStats` 写入 `#status-count`；`refreshOutline()` 用 `extractHeadings(editor.getValue())` 与 `renderOutline(#outline, headings, (h) => { const headingsEls = document.querySelectorAll('#editor .vditor-ir .vditor-reset h1, ..., h6'); headingsEls[h.index]?.scrollIntoView({ behavior:'smooth', block:'start' }) })`；输入时刷新统计立即、大纲做 200ms 防抖；`editor` 输入回调和加载文档后都调用；`#status-mode` 初始 `即时渲染`。
- 侧边栏：`showSidebarTab(tab: 'files'|'outline')` 切换 `#panel-files`/`#panel-outline` 的 `hidden` 与标签 `.active`，并移除 `#sidebar.collapsed`；点击 `#tab-files`/`#tab-outline` 调用；`toggleSidebar()` 切换 `#sidebar.collapsed` 并更新菜单勾选 `view.toggle-sidebar`（侧边栏可见即为 true）。
- 打开文件夹：`handleCommand('file.open-folder')` 调 `chooseFolder()`；成功记录 `folderPath`、`#folder-name` 文本为 `fileNameFromPath(folderPath)`、`await tree.setRoot(folderPath)`、展开侧边栏并切到文件标签，失败 `showToast('打开文件夹失败：...', true)`；`#btn-refresh` 在 `folderPath` 存在时 `tree.refresh()`。
- 文件命令：`file.new` → `controller.newDocument()`；`file.open` → `controller.openFile()`；`file.save` → `controller.save()` 成功 `showToast('已保存')`；`file.save-as` → `controller.saveAs()` 成功 `showToast('已保存')`；`file.quit` → `getCurrentWindow().close().catch(...)`（非 Tauri 环境捕获）。打开文件/新建/保存成功后状态回调会刷新标题/大纲/统计。
- 其他 Task 8 已可处理的命令：`theme.light`/`theme.dark` → `applyTheme`；`view.toggle-sidebar`/`view.outline`/`view.files`；`help.about` → `showToast('Typora Lite v0.1.0')`。其余命令先 `console.debug` 占位（Task 9 实现）。
- 快捷键：`window.addEventListener('keydown', (e) => { if (!document.getElementById('unsaved-modal')?.hidden) return; const cmd = shortcutToCommand(e); if (!cmd) return; e.preventDefault(); void handleCommand(cmd); })`。
- 关闭拦截：模块级 `let closing = false`；`getCurrentWindow().onCloseRequested(async (event) => { event.preventDefault(); if (closing) return; if (!(await controller.confirmUnsavedChanges())) return; closing = true; await getCurrentWindow().destroy(); }).catch(() => {})`（非 Tauri 环境捕获拒绝）。
- 命令执行中出现异常时 `showToast('操作失败：...', true)`，不抛出未处理拒绝。

- [ ] **Step 5: 自动化检查**

Run:
```powershell
npm test
npm run typecheck
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```
Expected: 全部成功。

- [ ] **Step 6: Tauri 实际运行冒烟（文件流程与外壳）**

Run: `npm run tauri dev`（确保 1420 端口空闲）。逐项验证并记录结果：
1. 窗口打开，顶部菜单栏有 7 个菜单，无固定 Vditor 工具栏；侧边栏有文件/大纲标签；底部状态栏显示字数/字符与 `即时渲染`；控制台无资源 404。
2. 准备临时目录（含 `a.md`、`.hidden.md`、`img.png`、子目录 `sub/b.md`）；菜单 文件→打开文件夹（或 `Ctrl+Shift+O`）选择它：侧边栏文件标签只显示 `sub` 与 `a.md`；不显示 `.hidden.md`/`img.png`。
3. 展开 `sub` 点击 `b.md` 载入；编辑后窗口标题出现 `●`；`Ctrl+S` 后 `●` 消失且磁盘更新；状态栏字数随编辑变化。
4. 文件→新建（`Ctrl+N`）输入内容，`Ctrl+Shift+S` 另存为临时目录 `新文件.md`，成功后标题为 `新文件.md — Typora Lite`。
5. 未保存时切换文件：出现三选弹窗；点“取消”留在当前文件；点“保存”保存后切换；未命名文档点“保存”弹出另存为，取消后不切换。
6. 未保存时点击窗口关闭并选“取消”窗口保持打开；选“保存成功”或“不保存”后窗口关闭。菜单 文件→退出 也触发同样拦截。
7. 菜单 主题→深色主题，界面与正文配色变为深色且文字可见；重启后仍为深色、菜单勾选正确。
8. 大纲标签显示当前文档标题，点击某标题编辑区滚动到对应位置；`Ctrl+Shift+L` 切换侧边栏显示/隐藏；`Ctrl+Shift+1` 切到大纲，`Ctrl+Shift+3` 切到文件标签。
9. 文件→打开文件选择不存在的路径或不可读目录（可通过删除已选目录/权限模拟）时只弹错误 toast，应用不崩溃。
Expected: 以上全部符合；偏差先修复再继续。

- [ ] **Step 7: Commit**

```powershell
git add src/shortcuts.ts src/shortcuts.test.ts src/tauri.ts src/main.ts src/styles.css index.html
git commit -m "feat(frontend): 接入 Typora 外壳、快捷键、文件流程与未保存保护"
```

---

### Task 9: Typora 编辑命令与写作模式（源码/专注/打字机/全屏）

**Files:**
- Modify: `src/main.ts`, `src/styles.css`（如需微调 `src/editor.ts` 修正命令实现）
- Test: 复用 Task 8 `shortcuts.test.ts`；命令执行通过 Tauri 冒烟验证

**Interfaces:**
- Consumes: Task 4 `EditorHandle` 所有方法；Task 7 `MenuCommand`；Task 8 `handleCommand` 与 `tauri.ts` 剪贴板封装
- Produces: `handleCommand(command)` 对 `MenuCommand` 全集完整处理；编辑区菜单与快捷键行为对齐 Typora 核心交互。

- [ ] **Step 1: 在 `main.ts` 的 `handleCommand` 补齐命令分发**

- 编辑：`edit.undo`/`edit.redo` → `editor.clickToolbar('undo'|'redo')`；`edit.copy` → 有选区时 `await writeClipboardText(sel)`，无选区不操作；`edit.cut` → 有选区时 `writeClipboardText(sel)` 后 `editor.deleteSelection()`，无选区不操作；`edit.paste` → `const text = await readClipboardText(); if (text) editor.insertText(text)`；`edit.select-all` → `editor.selectAll()`；剪贴板失败 `showToast('剪贴板操作失败：...', true)`。
- 段落：`paragraph.h1`~`h6` → `editor.setHeading(1..6)`；`paragraph.p` → `editor.setHeading(0)`；`paragraph.quote` → `editor.clickToolbar('quote')`；`paragraph.ordered-list` → `clickToolbar('ordered-list')`；`paragraph.unordered-list` → `clickToolbar('list')`；`paragraph.task-list` → `clickToolbar('check')`；`paragraph.code-block` → `clickToolbar('code')`；`paragraph.table` → `clickToolbar('table')`；`paragraph.math-block` → `editor.insertMathBlock()`。
- 格式：`format.bold`/`italic`/`strike`/`inline-code`/`link` 分别 `clickToolbar('bold'|'italic'|'strike'|'inline-code'|'link')`。
- 视图：
  - `view.source`：`const next = !editor.isSourceMode(); editor.setSourceMode(next);` 更新 `#status-mode` 文案（`源代码模式` / `即时渲染`）、菜单勾选 `view.source`；切回即时渲染后刷新大纲与统计。
  - `view.focus`：切换 `document.documentElement.classList.toggle('focus-mode')` 与菜单勾选；开启时监听 `selectionchange` 并在当前选区锚点所在顶层块（`.vditor-ir .vditor-reset` 的直接子元素）上加 `.focus-current`，先移除旧的；关闭时移除所有 `.focus-current` 与监听（若关闭监听需要保存处理函数引用；可在焦点模式开启时只添加一次并在回调里判断是否仍开启）。
  - `view.typewriter`：`editor.setTypewriterMode(!typewriterOn)` 切换状态与菜单勾选，必要时 `editor.focus()`。
  - `view.fullscreen`：若 `document.fullscreenElement` 则 `document.exitFullscreen()`，否则 `document.documentElement.requestFullscreen()`；失败 `showToast('全屏切换失败：...', true)`；监听 `fullscreenchange` 同步菜单勾选。
- 所有命令触发的格式操作若 `clickToolbar`/`setHeading` 返回 false，`showToast('当前操作不可用', true)`，不静默失败。
- 菜单点击后保持编辑器选区：Task 7 已 `mousedown.preventDefault()`；命令执行不额外改变选区（除非需要 `focus()` 的 `selectAll`/`insertText`/`insertMathBlock` 等）。

- [ ] **Step 2: 如实测发现命令实现偏差，按 systematic-debugging 修正 `editor.ts`/`styles.css`**

重点核对：`setSourceMode` 后源码全宽且预览隐藏、`isSourceMode()` 正确、切回 IR 后内容与光标/大纲同步；`insertMathBlock` 插入的公式块可编辑；`setTypewriterMode` 切换后输入时视口居中；专注模式高亮块随光标更新；复制/剪切/粘贴通过剪贴板插件正常工作；全选覆盖 IR 与源代码模式。

- [ ] **Step 3: 自动化检查**

Run:
```powershell
npm test
npm run typecheck
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```
Expected: 全部成功。

- [ ] **Step 4: Tauri 实际运行冒烟（Typora 编辑交互逐项验证）**

Run: `npm run tauri dev`。新建文档或打开临时 `interaction.md`，逐项验证并记录结果：
1. 菜单 文件/编辑/段落/格式/视图/主题/帮助 均可展开；菜单项显示正确快捷键；`Alt+F` 等访问键可打开对应菜单；`Esc`/点外部关闭。
2. 输入 `第一段文字`，鼠标选中 `第一段`：菜单 格式→加粗（及 `Ctrl+B`）只把选区变成 `**第一段**`（切入源码模式或保存查看确认），选区不丢；斜体 `Ctrl+I`、删除线 `Alt+Shift+5`、行内代码 `Ctrl+Shift+`` ` ``、超链接 `Ctrl+K` 同样作用于选区。
3. `Ctrl+1`~`6` 将当前块变为对应级别标题；`Ctrl+0` 恢复正文；菜单 段落 各项（引用、有序列表、无序列表、任务列表、代码块、公式块、表格）在空段落/选区上产生对应 Markdown 结构且可继续编辑。
4. `Ctrl+Z`/`Ctrl+Y` 正常撤销重做；菜单 编辑→复制/剪切/粘贴 对选中文本生效（可粘贴到另一处验证）；编辑器内 `Ctrl+C/V/X` 原生行为正常；菜单 编辑→全选 选中整篇（含源码模式）。
5. `Ctrl+/` 进入源代码模式：显示全宽 Markdown 源码且无预览面板，状态栏显示 `源代码模式`，视图菜单勾选；在源码中修改文字再按 `Ctrl+/` 返回即时渲染，修改保留且未保存标记出现；保存后写入磁盘为修改后的内容。
6. `F8` 专注模式：非当前段落变淡、当前段落高亮，光标移动后高亮跟随；再按 `F8` 恢复。
7. `F9` 打字机模式：开启后输入时当前行保持在编辑区垂直居中附近；再按 `F9` 关闭。
8. `F11` 进入全屏，再按 `F11` 退出；视图菜单勾选同步。
9. 视图菜单 大纲/文件树/切换侧边栏 与快捷键 `Ctrl+Shift+1/3/L` 生效；主题菜单切换浅/深并勾选正确。
Expected: 以上全部符合；发现问题修复并重跑相关项后再提交。

- [ ] **Step 5: Commit**

```powershell
git add src/main.ts src/styles.css src/editor.ts
git commit -m "feat(frontend): 实现 Typora 编辑命令与源码/专注/打字机/全屏模式"
```

---

### Task 10: Windows 打包与使用说明

**Files:**
- Create: `README.md`
- Modify: `.gitignore`（必要时排除构建产物，保留 `src-tauri/icons`）

**Interfaces:**
- Consumes: Task 1–9 全部成果
- Produces: `npm run tauri build` 产出的 Windows NSIS 安装包与可执行文件；README 使用说明。

- [ ] **Step 1: 构建发布包**

Run: `npm run tauri build`
Expected: 成功退出；`src-tauri/target/release/typora-lite.exe` 存在；`src-tauri/target/release/bundle/nsis/` 下生成 `Typora Lite_0.1.0_x64-setup.exe`（名称可能含空格/下划线差异）。记录安装包与 exe 大小。

- [ ] **Step 2: 验证发布版**

运行 `src-tauri/target/release/typora-lite.exe`，重复 Task 8 冒烟中的第 1、3、5、6、7 项与 Task 9 冒烟中的第 2、5、6、7、8 项关键流程（确认 release 下 Vditor 资源、对话框、剪贴板、关闭拦截、源码/专注/打字机/全屏都正常）。
Expected: 行为与 dev 一致；无资源加载错误（结合界面表现确认）。

- [ ] **Step 3: 写 README.md**

包含：项目简介与 Typora 核心交互对齐说明、v0.1 功能与快捷键表、已知限制（不支持图片/导出/查找替换/多标签等，对照设计的非目标；不复制 Typora 资源）、开发环境要求与命令（`npm install`、`npm run tauri dev`、`npm test`、`npm run tauri build`）、产物路径。

- [ ] **Step 4: 最终检查与提交**

Run:
```powershell
npm test
npm run typecheck
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
git status --short
```
Expected: 检查全部通过；只提交源代码、资源、README、必要配置（不提交 `node_modules/`、`dist/`、`src-tauri/target/`、`src-tauri/gen/`、`.superpowers/`）。
```powershell
git add -A
git commit -m "docs: 增加使用说明并完成 Windows 打包验证"
```
