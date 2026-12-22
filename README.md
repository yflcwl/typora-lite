# Typora Lite

一个免费、离线的 Windows 桌面 Markdown 编辑器，使用 Tauri 2 + Vite + 原生 TypeScript + Vditor 4.0.1 构建，核心交互向 Typora 对齐。

> 本项目为个人自用的 clean-room 实现，不包含、不复制 Typora 的代码、主题或资源，与 Typora 官方无关。

## 功能（v0.1）

- **即时渲染编辑**：Vditor IR 模式，无固定格式工具栏，界面为 Typora 风格菜单栏 + 侧边栏 + 状态栏；代码块始终以高亮后的单块呈现并可直接原地编辑（无需点击切换编辑态，无额外预览/修改分块、无围栏标记），右下角提供显示当前语言的小输入框可直接修改代码块格式，输入时自动匹配并列出所有可用语言选项；长代码行自动换行，浅色主题浅灰背景、深色主题深色背景。
- **Mermaid 图表**：`mermaid` 代码块渲染为图表（sequenceDiagram、flowchart 等），点击图表可进入源码编辑，再失焦恢复图表显示。
- **Typora 式菜单栏**：文件、编辑、段落、格式、视图、主题、帮助；支持 `Alt+F/E/P/O/V/T/H` 打开菜单，`Esc` 或点击外部关闭。
- **本地文件**：打开 `.md` / `.markdown` 文件、打开文件夹（侧边栏懒加载目录树，仅显示目录与 Markdown 文件、跳过 `.` 开头隐藏项）、新建、保存、另存为；支持通过文件“打开方式”或命令行传入 `.md` / `.markdown` 文件路径，启动后直接载入该文件。
- **文件树管理**：右键文件/目录可重命名（内联编辑，文件省略扩展名时自动补 `.md`）、删除（先确认，删除后不可恢复）；右键目录或点击文件面板标题栏 `＋` 可在目录内新建目录；拖拽文件或目录到目标目录/树空白区域可移动；打开文件夹后每 1.5 秒自动检测目录变化并刷新树（保留展开状态与当前高亮，内联编辑/拖拽时暂停），仍可手动点击 `↻` 刷新；重命名/移动/删除当前打开的文档会同步更新其路径或转为未命名。
- **图片**：即时渲染模式支持显示本地图片（相对路径按当前文档目录解析，也支持本地绝对路径，不加载远程图片）；支持菜单“插入图片…”（`Ctrl+Shift+I`）、粘贴截图或拖拽图片文件，自动保存到文档同目录的 `<文档名>.assets/` 并用相对路径引用；未保存的新文档会先提示另存为。
- **未保存保护**：新建/切换文件/退出时出现“保存 / 不保存 / 取消”三选弹窗；未命名文档保存走另存为；另存为取消或保存失败自动中止操作。
- **侧边栏**：`文件` / `大纲` 两个视图；大纲提取 ATX 标题并支持点击滚动定位；点击菜单栏左上角 `☰`（或当前视图标签 / 状态栏左下角按钮）可一键折叠/打开，拖动侧边栏右边缘可调整宽度并记住宽度。
- **状态栏**：左侧提供 `文件` / `大纲` 折叠切换按钮；实时显示 `字数 N · 字符 M` 和当前模式（即时渲染 / 源代码模式）。
- **写作模式**：
  - 源代码模式 `Ctrl+/`：全宽 Markdown 源码编辑，隐藏预览面板，与即时渲染共用同一文档。
  - 专注模式 `F8`：高亮当前顶层块，其余块淡化。
  - 打字机模式 `F9`：输入时光标所在行保持在编辑区垂直居中附近。
  - 全屏 `F11`：切换整页全屏。
- **编辑命令**：标题 1–6/正文、引用、有序/无序/任务列表、代码块、公式块、表格、加粗、斜体、删除线、行内代码、超链接、撤销/重做、剪切/复制/粘贴/全选。
- **表格**：菜单“表格”/`Ctrl+T` 先弹出插入表格对话框选择行数与列数（默认 3×3，行数包含表头行）；光标在表格内显示悬浮工具栏，支持上方/下方插入行、删除当前行、左侧/右侧插入列、删除当前列；粘贴 HTML 表格或 TSV 文本自动转为 Markdown 表格；表格首列与表头一样加粗。
- **主题**：浅色 / 深色主题（浅色采用 ChatGPT 风格白色系界面），切换应用外壳、Vditor UI、正文内容主题和代码高亮主题，选择记住在本地。
- **离线运行**：Vditor 资源与字体全部打包在应用内，不依赖 CDN 或网络。
- **打包**：生成 Windows 可执行文件与 NSIS 安装包。

## 快捷键（Windows）

| 功能 | 快捷键 |
| --- | --- |
| 新建 / 打开文件 / 打开文件夹 | `Ctrl+N` / `Ctrl+O` / `Ctrl+Shift+O` |
| 保存 / 另存为 | `Ctrl+S` / `Ctrl+Shift+S` |
| 撤销 / 重做 | `Ctrl+Z` / `Ctrl+Y` |
| 全选 | `Ctrl+A` |
| 一级~六级标题 / 正文 | `Ctrl+1`~`Ctrl+6` / `Ctrl+0` |
| 引用 | `Ctrl+Shift+Q` |
| 有序 / 无序 / 任务列表 | `Ctrl+Shift+[` / `Ctrl+Shift+]` / `Ctrl+Shift+X` |
| 代码块 / 公式块 / 表格 | `Ctrl+Shift+K` / `Ctrl+Shift+M` / `Ctrl+T` |
| 加粗 / 斜体 / 删除线 | `Ctrl+B` / `Ctrl+I` / `Alt+Shift+5` |
| 行内代码 / 超链接 | ``Ctrl+Shift+` `` / `Ctrl+K` |
| 插入图片 | `Ctrl+Shift+I` |
| 源代码模式 | `Ctrl+/` |
| 专注模式 / 打字机模式 | `F8` / `F9` |
| 全屏 | `F11` |
| 切换侧边栏 / 大纲 / 文件树 | `Ctrl+Shift+L` / `Ctrl+Shift+1` / `Ctrl+Shift+3` |
| 打开菜单 | `Alt+F/E/P/O/V/T/H` |

编辑器内 `Ctrl+C/V/X` 保留 WebView 原生复制粘贴行为；编辑菜单中的剪切/复制/粘贴通过系统剪贴板插件实现。

## v0.1 已知限制（非目标）

- 不支持远程图片加载、图床、图片编辑/裁剪/缩放、图注，以及资源目录自动清理/迁移。
- 不支持导出 PDF / Word / HTML、打印排版。
- 不支持查找替换、命令面板、快速打开、Zen / Flow 模式。
- 不支持多标签页、多窗口、分屏并排预览。
- 不支持在文件树新建 Markdown 文件、撤销删除/回收站、拖拽排序、外部修改已打开文档时自动重载编辑器内容；移动带相对图片引用的文档不会改写 Markdown 内容，可能导致图片路径失效。
- 不支持自动保存 / 崩溃恢复、最近文件列表、恢复上次打开的文件夹、自定义快捷键/设置页。
- 不支持 Mermaid 之外的图表渲染（Graphviz、ECharts、plantuml 等仍已裁剪）。
- 不支持自动更新、代码签名；安装包不自动注册 `.md` 文件关联（可在系统“打开方式/默认应用”中手动关联，或命令行传入文件路径打开）；不支持 macOS / Linux。
- 视觉与交互向 Typora 对齐，但不是像素级/底层行为完全一致的复刻。

## 开发环境

- Windows 10 / 11 x64（需要系统自带 WebView2 Runtime）
- Node.js 22+ 与 npm
- Rust stable MSVC 工具链（rustup）
- Visual Studio Build Tools 2022，安装“使用 C++ 的桌面开发”工作负载（MSVC + Windows SDK）

## 常用命令

```powershell
npm install            # 安装前端依赖
npm run tauri dev      # 启动桌面应用开发模式（Vite 端口 1420）
npm test               # 运行 Vitest 单元测试
npm run typecheck      # TypeScript 类型检查
npm run build          # 类型检查并构建前端到 dist/
cargo test --manifest-path src-tauri/Cargo.toml   # Rust 单元测试
npm run tauri build    # 构建 Windows 发布版与 NSIS 安装包
```

注：若新开的终端找不到 `cargo`/`rustc`，先把 `%USERPROFILE%\.cargo\bin` 加入当前 PATH。

## 构建产物

- 可执行文件：`src-tauri/target/release/typora-lite.exe`（约 11.2 MB）
- NSIS 安装包：`src-tauri/target/release/bundle/nsis/Typora Lite_0.1.0_x64-setup.exe`（约 3.94 MiB）

## 目录结构

```
├─ src/                 # 前端 TypeScript（编辑器封装、菜单、快捷键、文件流程、文件树、大纲、统计等）
├─ public/vditor/       # 本地化的 Vditor 4.0.1 静态资源（MIT License，见其 LICENSE）
├─ src-tauri/           # Tauri 2 Rust 后端与配置（文件读写/目录列表命令、capabilities、图标）
├─ index.html
├─ docs/superpowers/    # 设计文档与实施计划
├─ package.json
└─ vite.config.ts
```

## 许可证说明

- 编辑器内核 [Vditor](https://github.com/Vanessa219/vditor) 采用 MIT 许可证，其许可证文件位于 `public/vditor/LICENSE`。
- 本项目其余代码为自用实现；使用到的 Typora 名称仅用于说明交互对齐目标。
