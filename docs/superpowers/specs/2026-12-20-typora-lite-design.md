# Typora Lite 桌面版设计

日期：2026-12-20

## 1. 背景与目标

Typora 需要付费，用户希望免费自用，并用自己的方式重写一个体验接近的 Markdown 编辑器。

目标：做一个**Windows 桌面应用**，可离线使用，支持本地 `.md` 文件的日常写作，编辑体验尽量接近 Typora 的“即时渲染、所见即所得”。

明确排除：网页版 Demo、博客后台编辑器集成。用户已确认不做网页版。

## 2. 为何选这个方案

考虑过的方案：

1. **Tauri 2 + Vditor（已选）**：真正的 Windows 桌面程序；安装包体积小（MB 级～十几 MB），使用系统自带的 WebView2；前端用 Vditor 提供即时渲染编辑内核，文件读写与对话框由 Tauri / Rust 完成。代价是本机开发前需要安装 Rust 工具链和 MSVC 生成工具（一次性配置）。
2. **Electron + Vditor**：Typora 同款技术栈，不需要 Rust，开发最快；但安装包 100MB 以上、内存占用更高。因用户要求最轻量而放弃。
3. **纯原生重写（JavaFX / WinUI 等）**：最“原生”，但即时渲染编辑器内核、表格编辑、输入法等需要从零实现，工程量过大，放弃。
4. **直接用现成开源替代品（如 MarkText）**：能满足免费需求，但用户希望自己重写，仅作为备选不做。

## 3. 成功标准

- 双击桌面程序即可启动，断网也能正常编辑和保存。
- 能通过对话框打开单个 `.md` 文件，也能打开一个文件夹并在侧边栏列出其中的 Markdown 文件。
- 编辑器为即时渲染模式（Vditor `ir`），离开光标后隐藏 Markdown 标记，写作手感接近 Typora。
- `Ctrl+S` 保存回原文件；未保存时文件名旁有标记，切换文件、新建或关闭窗口前会提示，避免误丢内容。
- 支持浅色 / 深色主题切换并记住选择。
- 能构建出 Windows 安装包或可执行文件并正常运行。

## 4. v0.1 范围

### 做

- **技术栈**：Tauri 2（Rust）+ Vite + 原生 TypeScript + Vditor。不引入 Vue/React 等 UI 框架，尽量少依赖。
- **界面**：
  - 顶部工具栏（应用内自绘，不追求系统菜单栏）：应用名、当前文件名与未保存标记、按钮（新建、打开文件、打开文件夹、保存、另存为、主题切换）。
  - 可折叠的左侧文件树侧边栏：打开文件夹后显示目录和 `.md` / `.markdown` 文件，点击文件在编辑器中打开；目录可展开/折叠；提供刷新按钮。文档没有打开文件夹时侧边栏隐藏或为空态。
  - 编辑区占满剩余空间，Vditor 工具栏固定在顶部。
- **快捷键**：`Ctrl+N` 新建、`Ctrl+O` 打开文件、`Ctrl+Shift+O` 打开文件夹、`Ctrl+S` 保存、`Ctrl+Shift+S` 另存为。
- **编辑器**：Vditor 即时渲染模式 `ir`；常用 Markdown（标题、列表、任务列表、引用、表格、链接、行内代码、代码块高亮、公式 KaTeX、分割线）；工具栏、大纲、字数统计使用 Vditor 自带能力。
- **文件读写**：
  - Rust 命令：读取 UTF-8 文本文件、写入 UTF-8 文本文件、列出目录一层内容（目录 + `.md`/`.markdown`，按目录优先、名称排序，跳过名称以 `.` 开头的隐藏项；不检查 Windows 隐藏属性）。
  - 打开/保存/选择文件夹对话框使用 Tauri 官方 dialog 插件。
  - 新建文档默认为空白；首次保存走“另存为”。
  - 未保存判定与保存基准：以 Vditor 载入/保存后 `getValue()` 得到的规范化 Markdown 作为 `savedContent`，之后用当前 `getValue()` 与它比较；保存时整篇写回 `getValue()`。接受 Vditor/Lute 对换行、列表符号、BOM 等格式的规范化，不额外保留原始格式。
  - 未保存提示：使用应用内自绘的三选弹窗“保存 / 不保存 / 取消”，新建、切换文件、关闭窗口共用同一流程。未命名文档选“保存”会走另存为；另存为被取消或写入失败时中止原操作。关闭窗口通过 Tauri `onCloseRequested` 异步拦截，保存成功后才能真正关闭。
  - 出错时用应用内提示或原生提示显示错误信息，不崩溃。
- **Vditor 资源本地化**：复制 Vditor 4.0.1 的 `dist` 到前端静态资源目录，页面通过相对路径加载，离线可用。裁剪掉 v0.1 不用的重型扩展资源（MathJax、Mermaid、Graphviz、ECharts、markmap、abcjs、smiles-drawer、flowchart.js、wavedrom、plantuml），保留 IR 所需：入口 JS/CSS、lute、KaTeX、highlight.js（github / github-dark）、icons（ant）、i18n（zh_CN）、content-theme（light / dark）。
- **主题**：浅色 / 深色切换，同时切换应用外壳、Vditor UI 主题、内容主题和代码高亮主题；选择保存在 WebView 本地存储中。
- **打包**：使用 Tauri CLI 构建 Windows 产物（NSIS 安装包与可执行文件），提供简单应用图标与窗口标题。

### 不做（v0.1 非目标）

- 网页版、浏览器扩展、博客集成。
- 账号登录、云同步、图床上传、远程图片/网络请求。
- 图片：v0.1 不支持显示本地/远程图片、插入图片、粘贴或拖拽上传图片；工具栏不提供图片/上传入口，含图片引用的文档不保证图片正常显示（后续版本再加本地图片资源协议支持）。
- 导出 PDF / Word / HTML、打印排版。
- 多标签页、多窗口、分屏预览（`sv`）切换、源码模式切换。
- 文件树里的重命名、删除、拖拽移动、新建目录、文件监听自动刷新。
- 自动保存 / 崩溃恢复、最近文件列表、恢复上次打开的文件夹。
- 自动更新、代码签名、安装包美化、文件关联（双击 `.md` 打开）、macOS/Linux 平台。
- 插件系统、自定义主题市场、协作、移动端适配。
- Mermaid 等图表渲染（资源裁剪后不保证可用；后续需要再加回）。

## 5. 架构

```
typora-lite/
├─ src/                 # 前端 TypeScript
│  ├─ main.ts           # 启动、事件绑定、状态协调
│  ├─ editor.ts         # Vditor 初始化、主题切换、取值/设值
│  ├─ files.ts          # 当前文件状态、未保存判定、打开/保存/新建流程
│  ├─ tree.ts           # 侧边栏文件树渲染与展开
│  ├─ tauri.ts          # invoke / dialog 的薄封装
│  └─ *.test.ts         # Vitest 单测（纯逻辑部分）
├─ public/vditor/       # 本地化的 Vditor 静态资源（裁剪后）
├─ src-tauri/           # Rust 桌面端
│  ├─ src/lib.rs        # Tauri 命令：read_markdown_file / write_markdown_file / list_directory
│  ├─ src/main.rs
│  ├─ capabilities/     # 最小权限配置（仅 dialog 等所需能力）
│  ├─ Cargo.toml
│  └─ tauri.conf.json
├─ index.html
├─ package.json
├─ vite.config.ts
└─ docs/superpowers/specs/
```

- **数据流**：前端持有 `currentPath`、`savedContent`、`dirty` 状态；载入文档后以 Vditor `getValue()` 作为 `savedContent` 基准；Vditor 的 `input` 回调更新 `dirty` 与标题；保存时调用 `write_markdown_file`，成功后用当前 `getValue()` 更新 `savedContent`；新建/打开/切换文件/关闭窗口时若有未保存改动，先走统一的“保存 / 不保存 / 取消”确认流程，选择取消或保存失败则中止原操作。
- **Rust 命令**（前端通过 `invoke` 调用）：
  - `read_markdown_file(path: String) -> Result<String, String>`：读取 UTF-8 文本。
  - `write_markdown_file(path: String, content: String) -> Result<(), String>`：写入 UTF-8 文本。
  - `list_directory(path: String) -> Result<Vec<DirEntry>, String>`：返回一层条目 `{ name, path, isDir }`，仅保留目录与 `.md`/`.markdown` 文件，跳过隐藏项，目录在前、同级按名称不区分大小写排序。
- **前端文件对话框**：`@tauri-apps/plugin-dialog` 的 `open` / `save`；打开文件过滤 `.md` / `.markdown`，保存默认文件名 `未命名.md`。未保存确认框为应用内自绘 HTML 弹窗，不使用插件自带两键确认框。
- **关闭拦截**：前端通过 `getCurrentWindow().onCloseRequested` 异步处理，按未保存确认结果决定是否调用 `destroy()` 关闭。
- **安全**：Tauri capabilities 只开放实际用到的插件权限；除读取用户选中的本地文件外不发起网络请求；不开放 shell 执行。
- **离线**：Vditor 所有资源与字体都来自应用包内相对路径，不依赖 CDN。

## 6. 开发环境与交付

- 本机已有：Node 22、npm 10、Windows 管理员权限、WebView2 146、winget。
- 需要安装（一次性开发依赖，不随应用分发）：
  - Rust 稳定版 MSVC 工具链（rustup）。
  - Visual Studio Build Tools 2022 的 C++ 生成工具工作负载（MSVC + Windows SDK）。
  - Tauri CLI 作为项目 devDependency（npm），不要求全局 `cargo install`。
- 交付物：可运行的开发命令、`npm run tauri build` 生成的 Windows 安装包/可执行文件、简短使用说明 `README.md`。

## 7. 验证方式

- 前端：`npm test`（Vitest）覆盖未保存判定、文件名/标题、目录树数据整理等纯逻辑；`npm run typecheck`（`tsc --noEmit`）与 `npm run build`。
- Rust：`cargo test` 覆盖目录过滤排序、读写文本文件；`cargo fmt --check` / `cargo clippy`（若可用）。
- 构建：`npm run tauri build` 成功产出 Windows 产物。
- 手动冒烟：启动应用，新建 → 输入 Markdown → 另存为 → 关闭重开打开 → 修改后 `Ctrl+S` 保存；打开文件夹显示文件树并切换文件；深浅主题切换；未保存切换文件出现确认提示。

## 8. 留给实现者决定的细节

- 具体 UI 配色、间距、按钮图标与文案；toast/错误提示的具体形式。
- 初始脚手架细节（手写最小 Tauri 2 + Vite 工程或模板生成），以及图标生成方式。
- 前端模块拆分粒度、类型定义与单测组织方式。
- Vditor 资源裁剪后的实际文件清单（以页面能正常运行、控制台无资源加载错误为准）。
- Windows 窗口默认尺寸、最小尺寸与标题格式。
