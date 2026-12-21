# Typora Lite 桌面版设计

日期：2026-12-20（按用户追加的“交互效果对齐 Typora”要求更新）

## 1. 背景与目标

Typora 需要付费，用户希望免费自用，并用自己的方式重写一个体验接近的 Markdown 编辑器。用户明确要求：**交互效果要与 Typora 对齐**，并选定“核心交互对齐”档位（菜单栏、快捷键、即时渲染手感、大纲/文件树、状态栏、源码模式、专注/打字机/全屏、浅深主题对齐；图片粘贴、导出、查找替换暂不进入 v0.1）。

目标：做一个**Windows 桌面应用**，可离线使用，支持本地 `.md` 文件的日常写作；编辑手感与核心交互尽量对齐 Typora。

明确排除：网页版 Demo、博客后台编辑器集成。用户已确认不做网页版，也不做“全功能像素级复刻”（那需要自研编辑器内核，周期按年算，且不得复制 Typora 代码和主题资源）。

## 2. 为何选这个方案

考虑过的方案：

1. **Tauri 2 + Vditor（已选）**：真正的 Windows 桌面程序；安装包体积小（MB 级～十几 MB），使用系统自带的 WebView2；前端用 Vditor 提供即时渲染编辑内核，文件读写与对话框由 Tauri / Rust 完成。代价是本机开发前需要安装 Rust 工具链和 MSVC 生成工具（一次性配置）。
2. **Electron + Vditor**：Typora 同款技术栈，不需要 Rust，开发最快；但安装包 100MB 以上、内存占用更高。因用户要求最轻量而放弃。
3. **纯原生重写（JavaFX / WinUI 等）或自研编辑器内核**：最“原生/最一致”，但即时渲染编辑器内核、表格编辑、输入法等需要从零实现，工程量过大，放弃。
4. **直接用现成开源替代品（如 MarkText）**：能满足免费需求，但用户希望自己重写，仅作为备选不做。

## 3. 成功标准

- 双击桌面程序即可启动，断网也能正常编辑和保存。
- 能通过对话框打开单个 `.md` 文件，也能打开一个文件夹并在侧边栏列出其中的 Markdown 文件。
- 编辑区为即时渲染模式（Vditor `ir`），没有固定格式工具栏，界面布局、排版与浅/深色主题风格接近 Typora（样式为 clean-room 实现，不复制 Typora 资源）。
- 顶部为 Typora 式菜单栏（文件 / 编辑 / 段落 / 格式 / 视图 / 主题 / 帮助），常用操作均有对应菜单项与快捷键；快捷键映射对齐 Typora Windows 版。
- 左侧为可折叠、可拖动调整宽度的侧边栏，含“文件 / 大纲”两个视图；底部状态栏左侧提供文件/大纲折叠切换按钮，并显示字数、字符数、当前模式。
- 支持源代码模式（`Ctrl+/`）、专注模式（`F8`）、打字机模式（`F9`）、全屏（`F11`）。
- `Ctrl+S` 保存回原文件；未保存时标题有 `●` 标记，切换文件、新建、退出前提示，避免误丢内容。
- 支持浅色 / 深色主题切换并记住选择。
- 能构建出 Windows 安装包或可执行文件并正常运行。

## 4. v0.1 范围

### 做

- **技术栈**：Tauri 2（Rust）+ Vite + 原生 TypeScript + Vditor 4.0.1。不引入 Vue/React 等 UI 框架，尽量少依赖。
- **界面布局（Typora 风格）**：
  - 原生窗口标题栏（标题格式 `● 文件名 — Typora Lite` / `文件名 — Typora Lite` / `未命名 — Typora Lite`）。
  - 顶部自绘菜单栏：`文件`、`编辑`、`段落`、`格式`、`视图`、`主题`、`帮助`；点击展开下拉菜单，再次点击/点外部/`Esc` 关闭；支持 `Alt+F/E/P/O/V/T/H` 打开对应菜单；菜单项右侧显示快捷键。
  - 主区域：左侧侧边栏（默认约 260px，可折叠，右边缘可拖动调整 180–520px 并记住宽度）+ 右侧编辑区；顶部菜单栏最左侧提供 `☰` 按钮一键折叠/显示侧边栏。
  - 侧边栏顶部两个标签页：`文件`（文件夹名、刷新按钮、目录树）与 `大纲`（当前文档标题列表，点击滚动到对应标题）；`Ctrl+Shift+L` 切换侧边栏显示，`Ctrl+Shift+1` 显示大纲，`Ctrl+Shift+3` 显示文件树。
  - 底部状态栏：左侧 `文件` / `大纲` 按钮（点击打开对应侧边栏视图，再次点击当前激活按钮折叠侧边栏，行为对齐 Typora Windows），右侧 `字数 N · 字符 M` 与当前模式（`即时渲染` / `源代码模式`），编辑时实时更新。
  - 编辑器无占位提示文字（如“开始写作…”）；文件树/大纲为空时不显示说明文案。
  - 不显示 Vditor 的固定工具栏（`toolbarConfig.hide: true`），但保留隐藏的 Vditor 工具栏 DOM（含 `headings`、格式、列表、引用、代码、表格、`undo`、`redo`、`edit-mode` 等项）用于执行命令；不保留 Vditor 自带 counter 与 outline（改用自绘状态栏与大纲）。
- **菜单结构**：
  - 文件：新建 `Ctrl+N`、打开文件 `Ctrl+O`、打开文件夹 `Ctrl+Shift+O`、保存 `Ctrl+S`、另存为 `Ctrl+Shift+S`、退出。
  - 编辑：撤销 `Ctrl+Z`、重做 `Ctrl+Y`、剪切 `Ctrl+X`、复制 `Ctrl+C`、粘贴 `Ctrl+V`、全选 `Ctrl+A`。
  - 段落：一级标题 `Ctrl+1` … 六级标题 `Ctrl+6`、正文 `Ctrl+0`、引用 `Ctrl+Shift+Q`、有序列表 `Ctrl+Shift+[`、无序列表 `Ctrl+Shift+]`、任务列表 `Ctrl+Shift+X`、代码块 `Ctrl+Shift+K`、公式块 `Ctrl+Shift+M`、表格 `Ctrl+T`。
  - 格式：加粗 `Ctrl+B`、斜体 `Ctrl+I`、删除线 `Alt+Shift+5`、行内代码 `Ctrl+Shift+`` ` ``、超链接 `Ctrl+K`。
  - 视图：源代码模式 `Ctrl+/`、专注模式 `F8`、打字机模式 `F9`、全屏 `F11`、切换侧边栏 `Ctrl+Shift+L`、大纲 `Ctrl+Shift+1`、文件树 `Ctrl+Shift+3`。
  - 主题：浅色主题、深色主题（当前主题显示勾选）。
  - 帮助：关于 Typora Lite（显示名称与版本提示）。
  - 视图/主题中可勾选的菜单项展示勾选状态。
- **快捷键**：
  - 文件：`Ctrl+N`、`Ctrl+O`、`Ctrl+Shift+O`、`Ctrl+S`、`Ctrl+Shift+S`。
  - 段落/格式：`Ctrl+1`~`Ctrl+6`、`Ctrl+0`、`Ctrl+Shift+Q`、`Ctrl+Shift+[`、`Ctrl+Shift+]`、`Ctrl+Shift+X`、`Ctrl+Shift+K`、`Ctrl+Shift+M`、`Ctrl+T`、`Ctrl+B`、`Ctrl+I`、`Alt+Shift+5`、`Ctrl+Shift+`` ` ``、`Ctrl+K`。
  - 视图：`Ctrl+/`、`F8`、`F9`、`F11`、`Ctrl+Shift+L`、`Ctrl+Shift+1`、`Ctrl+Shift+3`。
  - 编辑：`Ctrl+Z`、`Ctrl+Y`、`Ctrl+A` 由应用处理；`Ctrl+X/C/V` 在编辑器内保留原生行为，菜单中的剪切/复制/粘贴通过剪贴板插件实现。
  - 快捷键在菜单弹窗打开时忽略；全部 `preventDefault()` 避免 WebView 默认行为；菜单项点击不抢走编辑器选区（`mousedown` 阻止默认聚焦丢失）。
- **Typora 交互命令实现方式**：
  - 标题/正文：操作隐藏 Vditor 工具栏的标题面板按钮（`data-tag="h1"~"h6"`）与当前标题切换正文；正文命令仅在当前块为标题时取消标题。
  - 行内格式、引用、列表、任务列表、代码块、表格、撤销/重做：点击对应的隐藏 Vditor 工具栏按钮（`bold`、`italic`、`strike`、`inline-code`、`link`、`quote`、`list`、`ordered-list`、`check`、`code`、`table`、`undo`、`redo`）。
  - 公式块：通过 Vditor 插入 Markdown 公式块（`$$\n\n$$`）并聚焦，具体 API 以实测可用为准。
  - 剪切/复制/粘贴：使用官方 `@tauri-apps/plugin-clipboard-manager` 读写系统剪贴板，结合 Vditor 的选区 API（获取选区、删除选区、插入文本）；键盘快捷键在编辑区内仍走 WebView 原生复制粘贴。
  - 全选：编辑器内选中整篇内容（IR 模式选 `.vditor-ir .vditor-reset`，源代码模式选对应文本区域）。
- **写作模式**：
  - **源代码模式 `Ctrl+/`**：切换到 Vditor 的 `sv` 模式并隐藏预览面板（CSS），全宽显示 Markdown 源码；再次切换回 `ir`。状态栏显示 `源代码模式`；编辑内容与即时渲染共用同一文档与未保存状态。
  - **专注模式 `F8`**：进入后除当前光标所在顶层块外，其余顶层块降低不透明度；光标移动时更新高亮块；再次按 `F8` 关闭。
  - **打字机模式 `F9`**：开启后保持光标所在行在编辑区垂直居中（优先使用 Vditor 内置 `typewriterMode` 选项，并触发重排使其即时生效）。
  - **全屏 `F11`**：使用浏览器 Fullscreen API 切换整个页面全屏。
  - 以上模式在视图菜单中显示勾选状态；状态变更不影响文档内容与未保存判定。
- **编辑器**：Vditor 即时渲染模式 `ir`；常用 Markdown（标题、列表、任务列表、引用、表格、链接、行内代码、代码块高亮、公式 KaTeX、分割线）；无固定工具栏，保留 Vditor 的表格等上下文交互。代码块为单个始终高亮且可直接原地编辑的块（通过外置高亮镜像层叠加在透明可编辑文本下方；无需点击切换编辑态，不显示额外预览块与 ``` 围栏标记），长代码行自动换行；右下角显示当前代码块语言的小输入框可直接修改语言并实时更新高亮，输入时弹出全部可用语言并按输入内容匹配过滤，支持方向键与 Enter 选择；浅色主题使用浅灰背景与浅色语法高亮，深色主题使用深色背景与深色语法高亮。`mermaid` 代码块在未编辑时渲染为图表，点击后进入源码编辑、失焦/点击外部后恢复图表。
- **文件读写**：
  - Rust 命令：读取 UTF-8 文本文件、写入 UTF-8 文本文件、列出目录一层内容（目录 + `.md`/`.markdown`，按目录优先、名称排序，跳过名称以 `.` 开头的隐藏项；不检查 Windows 隐藏属性）、读取启动命令行参数中的 Markdown 文件路径。
  - 启动文件：应用启动时解析命令行参数，找到第一个存在的 `.md` / `.markdown` 文件路径并通过前端 `get_startup_file` 命令载入，支持从资源管理器“打开方式”或系统默认应用关联打开文件。
  - 打开/保存/选择文件夹对话框使用 Tauri 官方 dialog 插件；剪贴板使用官方 clipboard-manager 插件。
  - 新建文档默认为空白；首次保存走“另存为”；另存为默认文件名：已有文件用当前文件名，未命名用 `未命名.md`。
  - 未保存判定与保存基准：以 Vditor 载入/保存后 `getValue()` 得到的规范化 Markdown 作为 `savedContent`，之后用当前 `getValue()` 与它比较；保存时整篇写回 `getValue()`。接受 Vditor/Lute 对换行、列表符号、BOM 等格式的规范化，不额外保留原始格式。
  - 未保存提示：使用应用内自绘的三选弹窗“保存 / 不保存 / 取消”，新建、切换文件、退出共用同一流程。未命名文档选“保存”会走另存为；另存为被取消或写入失败时中止原操作。关闭窗口通过 Tauri `onCloseRequested` 异步拦截，保存成功后才能真正关闭。
  - 出错时用 toast 显示错误信息，不崩溃。
- **Vditor 资源本地化**：复制 Vditor 4.0.1 的 `dist` 到前端静态资源目录，页面通过相对路径加载，离线可用。裁剪掉 v0.1 不用的重型扩展资源（MathJax、Graphviz、ECharts、markmap、abcjs、smiles-drawer、flowchart.js、wavedrom、plantuml），保留 IR/SV 所需：入口 JS/CSS、lute、KaTeX、highlight.js（github / github-dark）、icons（ant）、i18n（zh_CN）、content-theme（light / dark）、images，以及用于 Mermaid 图表渲染的 `js/mermaid`。
- **主题**：浅色 / 深色切换，同时切换应用外壳、Vditor UI 主题、内容主题和代码高亮主题；选择保存在 `localStorage` 键 `typora-lite:theme`。浅色主题采用 ChatGPT 风格白色系界面（纯白编辑区与顶栏、#f9f9f9 侧边栏、浅灰分隔线、接近黑色的正文），深色主题沿用深色配色；排版参考 Typora 的 GitHub 风格（内容区居中限宽约 860px、标题分隔线、代码块/引用/表格样式等），**不复制 Typora 的 CSS/图片/主题文件**。
- **打包**：使用 Tauri CLI 构建 Windows 产物（NSIS 安装包与可执行文件），提供简单应用图标与窗口标题。

### 不做（v0.1 非目标）

- 网页版、浏览器扩展、博客集成。
- 像素级/全功能复刻 Typora；自研编辑器内核。
- 账号登录、云同步、图床上传、远程图片/网络请求。
- 图片：v0.1 不支持显示本地/远程图片、插入图片、粘贴或拖拽上传图片；菜单不提供图片项，含图片引用的文档不保证图片正常显示（后续版本再加本地图片资源协议支持）。
- 导出 PDF / Word / HTML、打印排版、查找替换、命令面板、快速打开、Zen/Flow 模式。
- 多标签页、多窗口、分屏预览（`sv` 分屏并排显示）、`wysiwyg` 模式切换。
- 文件树里的重命名、删除、拖拽移动、新建目录、文件监听自动刷新。
- 自动保存 / 崩溃恢复、最近文件列表、恢复上次打开的文件夹、自定义快捷键/设置页。
- 自动更新、代码签名、安装包美化、安装时自动注册 `.md` 文件关联（可手动选择打开方式/默认应用，或通过命令行传入文件路径打开）、macOS/Linux 平台。
- 插件系统、自定义主题市场、协作、移动端适配。
- Mermaid 之外的图表渲染（Graphviz、ECharts、plantuml 等）。

## 5. 架构

```
typora-lite/
├─ src/                 # 前端 TypeScript
│  ├─ main.ts           # 启动、菜单/快捷键分发、模式状态、DOM 绑定
│  ├─ editor.ts         # Vditor 初始化、主题、源码/打字机模式、格式与标题命令、取值/设值
│  ├─ files.ts          # DocumentController：打开/保存/新建与未保存流程（依赖注入）
│  ├─ file-state.ts     # 未保存判定、文件名、窗口标题纯函数
│  ├─ menu.ts           # Typora 式菜单栏构建/交互/勾选状态
│  ├─ shortcuts.ts      # 快捷键 → 菜单命令映射（纯函数）
│  ├─ outline.ts        # Markdown 标题提取与侧边栏大纲渲染
│  ├─ stats.ts          # 字数/字符数统计（纯函数）
│  ├─ tree.ts           # 侧边栏文件树渲染与懒加载展开
│  ├─ confirm.ts        # 未保存三选弹窗
│  ├─ tauri.ts          # invoke / dialog / clipboard 薄封装
│  ├─ vditor.d.ts       # window.Vditor 类型声明
│  └─ *.test.ts         # Vitest 单测（纯逻辑 + jsdom 组件）
├─ public/vditor/       # 本地化的 Vditor 静态资源（裁剪后）
├─ src-tauri/           # Rust 桌面端
│  ├─ src/lib.rs        # Tauri 命令：read_markdown_file / write_markdown_file / list_directory
│  ├─ src/main.rs
│  ├─ capabilities/     # 最小权限配置
│  ├─ Cargo.toml
│  └─ tauri.conf.json
├─ index.html
├─ package.json
├─ vite.config.ts
└─ docs/superpowers/specs/
```

- **数据流**：前端持有 `currentPath`、`savedContent`、`dirty` 状态；载入文档后以 Vditor `getValue()` 作为 `savedContent` 基准；Vditor 的 `input` 回调（含源代码模式输入）更新 `dirty`、窗口标题与状态栏统计；保存时调用 `write_markdown_file`，成功后用当前 `getValue()` 更新 `savedContent`；新建/打开/切换文件/退出时若有未保存改动，先走统一的“保存 / 不保存 / 取消”确认流程，选择取消或保存失败则中止原操作。
- **Rust 命令**（前端通过 `invoke` 调用）：
  - `read_markdown_file(path: String) -> Result<String, String>`：读取 UTF-8 文本。
  - `write_markdown_file(path: String, content: String) -> Result<(), String>`：写入 UTF-8 文本。
  - `list_directory(path: String) -> Result<Vec<DirEntry>, String>`：返回一层条目 `{ name, path, isDir }`，仅保留目录与 `.md`/`.markdown` 文件，跳过隐藏项，目录在前、同级按名称不区分大小写排序。
- **前端文件对话框**：`@tauri-apps/plugin-dialog` 的 `open` / `save`；打开文件过滤 `.md` / `.markdown`，保存默认文件名 `未命名.md`。未保存确认框为应用内自绘 HTML 弹窗。
- **关闭拦截**：前端通过 `getCurrentWindow().onCloseRequested` 异步处理，按未保存确认结果决定是否调用 `destroy()` 关闭；菜单“退出”走 `getCurrentWindow().close()`，同样触发该拦截。
- **权限**：Tauri capabilities 最小化：`core:default`、`dialog:default`、`clipboard-manager:default`、`core:window:allow-destroy`、`core:window:allow-close`、`core:window:allow-set-title`（以及 clipboard 权限若默认未覆盖读写文本，则显式添加 `clipboard-manager:allow-read-text`、`clipboard-manager:allow-write-text`，以实际 ACL schema 校验为准）。
- **安全**：除读取用户选中的本地文件与剪贴板外不发起网络请求；不开放 shell 执行。
- **离线**：Vditor 所有资源与字体都来自应用包内相对路径，不依赖 CDN。

## 6. 开发环境与交付

- 本机已有：Node 22、npm 10、Windows 管理员权限、WebView2 146、winget。
- 需要安装（一次性开发依赖，不随应用分发）：
  - Rust 稳定版 MSVC 工具链（rustup）。
  - Visual Studio Build Tools 2022 的 C++ 生成工具工作负载（MSVC + Windows SDK）。
  - Tauri CLI 作为项目 devDependency（npm），不要求全局 `cargo install`。
- 交付物：可运行的开发命令、`npm run tauri build` 生成的 Windows 安装包/可执行文件、简短使用说明 `README.md`。

## 7. 验证方式

- 前端：`npm test`（Vitest）覆盖未保存判定、文件名/标题、文档控制器流程、菜单交互、大纲提取、字数统计、快捷键映射、文件树、未保存弹窗；`npm run typecheck`（`tsc --noEmit`）与 `npm run build`。
- Rust：`cargo test` 覆盖目录过滤排序、读写文本文件；`cargo fmt --check` / `cargo clippy`（若可用）。
- 构建：`npm run tauri build` 成功产出 Windows 产物。
- 手动冒烟：启动应用，验证菜单栏每一项/快捷键、即时渲染、源码模式 `Ctrl+/`、专注 `F8`、打字机 `F9`、全屏 `F11`、侧边栏文件/大纲、状态栏字数、主题切换与记忆、新建/打开/保存/另存为、未保存三选弹窗与关闭窗口拦截、目录错误提示。

## 8. 留给实现者决定的细节

- 具体 UI 配色、间距、菜单下拉样式、按钮文案；toast/错误提示的具体形式。
- 初始脚手架细节（手写最小 Tauri 2 + Vite 工程或模板生成），以及图标生成方式。
- 前端模块拆分粒度、类型定义与单测组织方式。
- Vditor 资源裁剪后的实际文件清单（以页面能正常运行、控制台无资源加载错误为准）。
- 具体通过哪个隐藏工具栏按钮/API 实现命令（以实测可用、冒烟通过为准；不得改变菜单和快捷键契约）。
- Windows 窗口默认尺寸、最小尺寸。
