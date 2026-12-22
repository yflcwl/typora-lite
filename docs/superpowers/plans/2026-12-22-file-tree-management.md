# 文件树管理与文件监听 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 Typora Lite 文件树增加重命名、删除、拖拽移动、新建目录和轮询自动刷新，并同步当前打开文档路径。

**Architecture:** Rust 端新增文件操作命令；`src/path-utils.ts` 提供路径比较/前缀替换纯函数；`DocumentController` 增加路径更新/分离；`src/tree.ts` 增加右键菜单、内联输入、拖拽和轮询；`src/confirm-action.ts` 提供删除确认框；`src/main.ts` 接线并同步当前文档路径。

**Tech Stack:** Tauri 2、TypeScript、Vitest（jsdom）、Rust（tempfile 测试）。

**Spec:** `docs/superpowers/specs/2026-12-22-file-tree-management-design.md`

## Global Constraints

- 不引入新的第三方依赖。
- Windows 路径比较大小写不敏感；禁止移动目录到自身或子目录；不覆盖已有目标。
- 删除为永久删除，必须在自定义确认框确认。
- 不自动移动/重命名 `.assets` 目录，不改写 Markdown 图片引用。
- 轮询自动刷新必须保留展开状态与当前高亮，内联编辑/拖拽进行中暂停刷新；保留手动刷新。
- 删除/重命名/移动当前文档或其父目录后必须同步 `DocumentController` 路径与窗口标题。

## Review Focus

- **Rust 操作安全**：非法名称、路径穿越、目标冲突、移动目录到自身子树、删除根路径、仅大小写改名；由 Task 1 Rust 测试覆盖。
- **路径同步**：重命名/移动当前文档或其父目录后保存写到新路径；删除当前文档后标题变“未命名”且保存走另存为；由 Task 2 测试 + Task 4 接线覆盖。
- **文件树交互**：内联输入 Enter/Esc/失焦行为、失败保留输入、删除确认取消不删除、拖拽非法目标拒绝、轮询无变化不重绘、变化保留展开与高亮、编辑中暂停刷新；由 Task 3/4 测试覆盖。
- **回归**：现有浏览/懒加载/高亮/手动刷新测试保持通过。

---

### Task 1: Rust 文件操作命令

**Files:**
- Modify: `src-tauri/src/lib.rs`

**Interfaces:**
- Produces commands: `rename_path(source, newName) -> String`、`move_path(source, targetDir) -> String`、`delete_path(path) -> ()`、`create_directory(parent, name) -> String`

- [ ] 写 Rust 单测：合法重命名（含无扩展名自动补 `.md`、仅大小写改名）、非法名/冲突/缺失源报错、移动文件/目录/冲突/移入自身子目录、创建目录与冲突/非法名、删除文件与递归删除目录、拒绝删除根。
- [ ] 实现 `validate_entry_name` 与四个命令并注册到 `invoke_handler`。
- [ ] Run: `cargo test`、`cargo fmt --check`（workdir `src-tauri`）。
- [ ] 提交。

---

### Task 2: 路径工具、控制器与 Tauri 包装

**Files:**
- Create: `src/path-utils.ts`、`src/path-utils.test.ts`
- Modify: `src/files.ts`、`src/files.test.ts`、`src/tauri.ts`

**Interfaces:**
- Produces:
  - `pathKey(path): string`、`parentDirectory(path): string | null`、`isSamePath(a, b): boolean`、`isPathInside(child, parent): boolean`、`replacePathPrefix(path, oldPrefix, newPrefix): string | null`
  - `DocumentController.updatePath(path: string)`、`DocumentController.detachPath()`
  - `renamePath`、`deletePath`、`movePath`、`createDirectory` in `tauri.ts`

- [ ] 编写 `path-utils.test.ts`：Windows 分隔符/大小写/尾斜杠、父子判断、前缀替换、根目录边界。
- [ ] 编写 `files.test.ts` 新用例：`updatePath` 后状态回调路径更新且未保存状态不变；`detachPath` 后路径为 null、内容保留。
- [ ] 实现并运行 `npx vitest run src/path-utils.test.ts src/files.test.ts && npm run typecheck`。
- [ ] 提交。

---

### Task 3: 文件树交互与轮询

**Files:**
- Modify: `src/tree.ts`、`src/tree.test.ts`

**Interfaces:**
- Consumes: `path-utils`（如需）
- Produces `FileTreeOptions` 扩展：`onRename?`、`onDelete?`、`confirmDelete?`、`onMove?`、`onCreateDirectory?`、`pollIntervalMs?`；`FileTree.dispose()`、`startNewDirectory()`。

- [ ] 测试：右键菜单项按文件/目录显示；重命名 Enter 调用 `onRename` 并刷新、Esc 取消、失败保留输入并 `onError`；删除经 `confirmDelete` 后调用 `onDelete`，取消不调用；新建目录输入创建并展开父目录；拖拽到目录/根调用 `onMove`，拖到自身/子目录拒绝；轮询检测新增文件自动重绘并保留展开/高亮，无变化不重绘 DOM，编辑中暂停，`dispose` 停止。
- [ ] 实现整树缓存渲染、右键菜单、内联输入、拖拽、轮询与 `dispose()`。
- [ ] Run: `npx vitest run src/tree.test.ts && npm run typecheck`。
- [ ] 提交。

---

### Task 4: 删除确认框与主流程接线

**Files:**
- Create: `src/confirm-action.ts`、`src/confirm-action.test.ts`
- Modify: `index.html`、`src/main.ts`、`src/styles.css`、`README.md`

**Interfaces:**
- Consumes: Task 1 命令包装、Task 2 控制器方法、Task 3 FileTree 回调
- Produces: `confirmAction(options): Promise<boolean>`；侧边栏 `#btn-new-dir` 按钮与 `#confirm-modal`。

- [ ] 编写 `confirm-action.test.ts`：确认/取消/Esc/遮罩/Enter/Focus。
- [ ] 添加确认框 DOM、新建目录按钮、样式（含深色主题）。
- [ ] `main.ts` 接入 `onRename`/`onDelete`/`onMove`/`onCreateDirectory`，用 `path-utils` 同步当前文档路径/分离已删除路径；`isModalOpen` 纳入确认框状态；`#btn-new-dir` 调 `tree.startNewDirectory()`。
- [ ] 更新 README 文件树说明。
- [ ] Run: `npm test && npm run typecheck && npm run build`，Rust `cargo test`、`cargo fmt --check`。
- [ ] 提交。
