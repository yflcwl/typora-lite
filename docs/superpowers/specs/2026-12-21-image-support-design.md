# Typora Lite 图片支持设计

日期：2026-12-21  
状态：已批准

## 1. 背景与目标

Typora Lite v0.1 明确不支持图片。本轮新增图片能力：在编辑器中显示本地图片，支持插入本地图片，支持粘贴或拖拽图片文件，并把图片保存到文档同目录的资源目录中使用相对路径引用。目标是离线可用、Markdown 可移植、交互接近 Typora。

本轮只做图片；多标签/多窗口、分屏预览、文件树管理与监听后续分别设计。

## 2. 范围

### 做

- 即时渲染（IR）模式下显示 Markdown 图片：
  - 相对路径按当前文档所在目录解析；
  - 支持本地绝对路径；
  - 不加载 `http://` / `https://` 远程图片，保持离线。
- 插入图片入口：
  - 粘贴剪贴板图片（截图或复制的图片文件）；
  - 拖拽本地图片文件到编辑器；
  - 菜单“格式 → 插入图片…”（`Ctrl+Shift+I`）选择本地图片。
- 图片保存规则：
  - 复制到当前文档同目录的 `<文档名>.assets/` 目录，例如 `ReAct.md` 对应 `ReAct.assets/`；
  - 文档内写入相对路径 `![名称](./ReAct.assets/文件名.png)`，路径分隔符统一使用 `/`；
  - 目标文件重名时自动追加 `-1`、`-2` 等序号；
  - 文件名保留原名，清理 Windows 非法字符与空白字符，去掉目录部分。
- 未保存的新文档插入图片时，先触发“另存为”；用户取消或保存失败则中止插入。
- 源代码模式下也支持插入 Markdown 图片语法（粘贴/拖拽/菜单），源码模式不负责图片预览。
- 图片保存或读取失败时使用现有 toast 提示，不崩溃。

### 不做

- 远程图片加载、图床、网络上传。
- 图片编辑、裁剪、缩放、调整大小、图注（caption）。
- 剪贴板历史、最近图片、图片资源清理/迁移。
- 文档移动时自动搬迁资源目录。
- 文件树对 `.assets` 目录做特殊展示或隐藏。

### 非目标 / 反目标

- 不把 `blob:` 或 `data:` URL 写进 Markdown 文件。
- 不改变已有 Markdown 中的图片原始路径；只替换编辑器里的 `<img>` 显示。
- 不引入网络依赖，不要求用户配置图床。
- 不把大图片经 JSON 数组或 base64 来回传输，避免 IPC/内存开销过大。

## 3. 约束与已知事实

- 技术栈保持 Tauri 2 + Vite + TypeScript + Vditor 4.0.1；不新增前端框架。
- 自定义 Tauri 命令不需要新增 capability；CSP 保持 `img-src 'self' data: blob:`，`blob:` 已允许图片显示。
- Vditor 4.0.1 的 `upload.handler(files)` 可接管粘贴、拖拽和选择文件后的上传流程；`upload.handler` 分支不会保存光标位置，异步处理后需要自行恢复光标。
- Vditor IR 的图片 DOM 同时包含原始路径标记 `.vditor-ir__marker--link` 和 `<img src="原始路径">`。Lute 的 `SpinVditorIRDOM` 与 `VditorIRDOM2Md` 以路径标记为准；把 `<img>` 的 `src` 改成 `blob:` URL 不会改变 Markdown，但 Vditor 重渲染某个块后会把 `src` 重置回原始路径，需要重新替换。
- Tauri 2 的 `invoke` 支持 `Uint8Array` 原始请求体；Rust 命令用单个 `tauri::ipc::Request` 读取字节，其他元数据通过请求头发送。Rust 命令可以返回 `tauri::ipc::Response`，前端得到 `ArrayBuffer`。
- Tauri 窗口默认 `dragDropEnabled: true`，在 Windows 上会把文件拖放拦截为原生事件，页面里的 HTML5 `drop` 不会触发。本轮在 `tauri.conf.json` 将主窗口设为 `dragDropEnabled: false`，让 WebView2 把图片拖放交给页面；同时在页面全局拦截 `dragover` / `drop` 的默认行为，防止非编辑器区域的拖放导致 WebView 导航。
- 剪贴板粘贴以 WebView2 粘贴事件提供的 `File` 为准，覆盖截图/位图粘贴以及浏览器能作为文件暴露的已复制图片文件；本轮不新增额外的 Tauri 剪贴板图片读取权限。复制的网页图片如果只带远程 HTML URL（无本地文件），不处理。
- 支持图片扩展名：`png`、`jpg`、`jpeg`、`gif`、`webp`、`bmp`、`svg`、`ico`。

## 4. 方案选择

考虑过三种显示方案：

1. **Tauri asset protocol**：开启 `assetProtocol`、放宽目录范围和 CSP，用 `convertFileSrc` 加载本地文件。官方机制、性能好，但需要给用户目录较大访问权限并修改 CSP。
2. **Rust 读取图片字节 + 前端 Blob URL（已选）**：Rust 按当前文档目录解析路径并读取图片字节，前端创建 Blob URL 填到 `<img>`。无需开放 asset 协议、不改 CSP，读取范围可控；代价是前端需要维护 DOM 同步和 Blob URL 缓存。
3. **直接写入 base64 data URL**：实现最简单，但 Markdown 体积大、可读性差，不符合 Typora 习惯，放弃。

用户确认采用方案 2。

## 5. 设计

### 5.1 Rust 后端

在 `src-tauri/src/lib.rs` 增加两个命令和可单测的内部函数：

- `save_image(request: tauri::ipc::Request<'_>) -> Result<String, String>`
  - 请求体为图片原始字节；
  - 请求头 `x-document-path`、`x-file-name` 由前端 `encodeURIComponent` 编码，Rust 做百分号解码；
  - 内部函数 `save_image_bytes(document_path, file_name, bytes) -> Result<String, String>` 负责校验、创建目录、处理重名、写入文件；
  - 返回 Markdown 相对路径，例如 `./ReAct.assets/image.png`。
- `read_image_file(document_path: String, image_src: String) -> Result<tauri::ipc::Response, String>`
  - 内部函数 `read_image_bytes(document_path, image_src) -> Result<Vec<u8>, String>`；
  - `image_src` 为本地相对路径或本地绝对路径；相对路径基于文档父目录解析（允许 `../`）；
  - 允许读取本机磁盘上白名单扩展名的图片文件（与现有“打开任意本地 Markdown”能力一致）；拒绝 `http://`、`https://`、`data:`、`blob:` 等非本地地址，也拒绝 UNC/网络路径（`\\server\share`、`//server/share`）；
  - 校验扩展名在白名单内且目标是普通文件，读取字节并返回原始响应体。

文件名处理：

- 只取 `file_name` 的最后一段，防止路径穿越；
- 将 Windows 非法字符 `<>:"/\|?*`、控制字符、空白以及会破坏 Markdown 链接语法的 `()[]#%` 替换为 `_`；
- 目标目录为文档同目录下的 `<文档名>.assets`，先 `create_dir_all`；
- 若文件已存在，依次尝试 `<stem>-1.<ext>`、`<stem>-2.<ext>`；
- 插入的 Markdown alt 使用清理后的文件名（去扩展名），避免 `[]` 等字符破坏语法。

### 5.2 前端 IPC 网关

在 `src/tauri.ts` 增加图片网关方法（保留接口类型便于测试注入）：

- `saveImage(documentPath: string, fileName: string, bytes: Uint8Array): Promise<string>`：调用 `invoke('save_image', bytes, { headers: { 'x-document-path': encodeURIComponent(documentPath), 'x-file-name': encodeURIComponent(fileName) } })`。
- `readImage(documentPath: string, imageSrc: string): Promise<ArrayBuffer>`：调用 `invoke('read_image_file', { documentPath, imageSrc })`。

### 5.3 编辑器图片显示

新增前端模块（例如 `src/images.ts`），暴露图片支持服务：

- 监听 `.vditor-ir .vditor-reset` 的 DOM 变化（`MutationObserver`，观察子树子节点变化），并在初始化后扫描一次。
- 对每个 Markdown 图片节点（`.vditor-ir__node[data-type="img"]`）：
  - 从 `.vditor-ir__marker--link` 读取原始路径并原样使用（Vditor/Lute 已解析掉尖括号和目标 title，因此 `<...>` 包裹路径、带 title 的图片都能取到真实路径；路径中的空格、括号、中文直接保留，不做百分号解码）；
  - 跳过空路径、`data:`、`blob:`、`http://`、`https://`；
  - 按 `documentPath + 原始路径` 缓存加载结果（Promise 去重）；
  - 调用 `readImage` 获取字节，按扩展名得到 MIME 类型，创建 `Blob` 和 `URL.createObjectURL`，把 `img.src` 替换为 Blob URL；
  - 设置前确认图片节点仍连接、路径标记未变。
- 当文档路径变化、文档重新载入或编辑器销毁时，撤销所有 Blob URL 并清空缓存。
- 图片读取失败时保持图片未加载状态（显示 alt/浏览器占位），不弹 toast，避免打开含大量失效图片的文档时刷屏。
- 只替换 `<img>` 的 `src`，不修改路径标记；Vditor 重新渲染块后由观察器再次替换。
- 补充图片样式：限制最大宽度为编辑器宽度，保持比例，避免撑破页面。

### 5.4 编辑器插入 / 粘贴 / 拖拽

在 `createEditor` 的 Vditor 配置中增加：

```ts
upload: {
  accept: 'image/*',
  multiple: true,
  handler: (files) => imageService.importFiles(files),
}
```

图片服务 `importFiles(files)` 流程：

1. 从文件列表中筛选支持扩展名的图片文件。
2. 在任何异步操作前记录当前编辑模式与选区（IR 记录 Range 副本，SV 记录 textarea 的 selectionStart/selectionEnd）。
3. 若当前文档没有路径，调用 `DocumentController.saveAs()` 让用户先保存；取消或失败则中止。
4. 逐个读取文件字节（`File.arrayBuffer()`），调用 `saveImage` 保存到资源目录，生成 Markdown 片段 `![alt](relativePath)`；alt 使用文件名（不含扩展名）。
5. 恢复选区并插入 Markdown（多个图片用换行分隔），由 Vditor 正常触发 input，更新未保存状态、大纲和字数。
6. 保存/读取失败时通过现有 toast 提示。

编辑器接口增加用于图片插入的能力（具体方法名由实施计划确定）：记录选区、恢复选区、在当前光标处插入 Markdown。IR 模式使用 Vditor 的 Markdown 插入能力，SV 模式写入源码文本。

菜单“格式 → 插入图片…”通过独立的隐藏 `<input type="file" accept="image/*" multiple>` 弹出系统文件选择器，选中文件后调用同一个 `importFiles(files)`，不依赖 Vditor 的隐藏工具栏 DOM。

拖拽依赖 `tauri.conf.json` 的 `dragDropEnabled: false`；页面全局监听 `dragover` 和 `drop` 并 `preventDefault()`，但不在捕获阶段阻断事件，让 Vditor 编辑器内的 `drop` 处理器仍能把图片文件交给 `importFiles`，同时避免拖到编辑器外时 WebView 导航到文件。

### 5.5 菜单与快捷键

- `src/menu.ts`：
  - `MenuCommand` 增加 `format.image`；
  - “格式”菜单在“超链接”后新增分隔线和“插入图片…”，快捷键 `Ctrl+Shift+I`。
- `src/shortcuts.ts`：`Ctrl+Shift+I` 映射到 `format.image`。
- `src/main.ts`：处理 `format.image` 命令，打开图片选择器并调用图片服务。

### 5.6 涉及文件

- 修改 `src-tauri/src/lib.rs`：图片读写命令、辅助函数与 Rust 单元测试。
- 修改 `src/tauri.ts`：图片 IPC 封装。
- 新增 `src/images.ts` 与测试：图片显示、Blob 缓存、文件名/MIME/Markdown 辅助逻辑、导入流程。
- 修改 `src/editor.ts`：配置 `upload.handler`，暴露选区记录/恢复和 Markdown 插入能力。
- 修改 `src/main.ts`：初始化图片服务、同步当前文档路径、处理 `format.image`。
- 修改 `src/menu.ts`、`src/shortcuts.ts` 及对应测试：新增菜单项和快捷键。
- 修改 `src/styles.css`：图片显示样式（如需要）。
- 修改 `src-tauri/tauri.conf.json`：主窗口设置 `dragDropEnabled: false`，并加入前端构建配置变更说明。

## 6. 验证方式

- 前端单测：`npm test`，覆盖图片辅助函数、显示加载/缓存/清理、菜单命令、快捷键。
- 类型检查与构建：`npm run typecheck`、`npm run build`。
- Rust：`cargo test` 覆盖保存、重名、非法文件名、目录创建、相对/绝对路径读取、拒绝远程地址；尽量运行 `cargo fmt --check`、`cargo clippy`。
- 手动冒烟（应用内）：
  - 粘贴截图、拖拽 png、菜单选择图片，文件落到 `<文档名>.assets/`，Markdown 为相对路径且保存后重开正常显示；
  - 未保存文档粘贴图片先弹另存为，取消不插入；
  - 手工输入 `![alt](./ReAct.assets/xxx.png)` 或绝对路径可显示；
  - 源代码模式下插入图片写入 Markdown 文本；
  - 缺失图片不崩溃；浅色/深色主题显示正常。

## 7. 已定技术决定（审查后补充）

- **拖拽接收方式**：关闭窗口级 `dragDropEnabled`，走页面 HTML5 拖放并由 Vditor 交给 `upload.handler`；全局 `dragover` / `drop` 只阻止默认导航，不拦截编辑器内事件。
- **文件名安全**：生成文件名时把 `()[]#%` 与空白一并替换为 `_`，alt 使用清理后的文件名主干，保证生成的 Markdown 链接和 alt 永远合法；显示已有文档时不改原始路径，Vditor 已解析的路径原样交给 Rust。
- **读取范围**：允许本地磁盘相对路径和本地绝对路径，拒绝远程 scheme 与 UNC 网络路径；不限制在文档目录子树内，以兼容已有 Markdown 引用和本机绝对路径图片。
- **路径形态**：显示层直接使用 `.vditor-ir__marker--link` 文本，不额外剥离 title/尖括号、不做百分号解码。
- **粘贴范围**：以 WebView2 粘贴事件提供的 `File` 为准；只带远程 HTML 图片地址的粘贴不处理，不新增剪贴板图片 IPC。

## 8. 留给实现者的细节

- `EditorHandle` 新增方法的具体命名与内部实现方式。
- Blob URL 缓存的内部结构与失效时机实现细节。
- 错误提示文案、多文件部分失败时的插入行为。
- 图片最大宽度等样式细节。
