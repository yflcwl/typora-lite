# Typora Lite 文件树管理与文件监听设计

日期：2026-12-22  
状态：已批准（用户要求直接开始）

## 1. 背景与目标

当前文件树只支持浏览和手动刷新，不能重命名、删除、拖拽移动或新建目录；外部修改目录后只能点刷新按钮。目标是把文件树补到 Typora 日常可用水平，同时保持现有浏览、打开文件、手动刷新行为不变。

## 2. 范围

### 做

- **重命名**：右键文件或目录 → 重命名，在文件树内直接编辑名称；Enter 或失焦提交，Esc 取消。文件重命名若省略扩展名且原名是 Markdown，自动补 `.md`。目标已存在时提示错误并保留输入。
- **删除**：右键文件或目录 → 删除，先弹自定义确认框（目录提示会删除整个目录）；确认后永久删除。删除当前打开的文档后，编辑器内容保留、路径清空（标题变为“未命名”，保存时走另存为）。
- **拖拽移动**：拖动文件或目录到目标目录（或树空白区域/根目录）完成移动；不能拖到自身或子目录，同名目标存在时报错；不覆盖已有文件。
- **新建目录**：侧边栏文件面板标题栏“新建目录”按钮，或右键目录 → 新建目录；在目标位置显示内联输入框；名称非法或已存在时提示错误并保留输入。
- **文件监听自动刷新**：打开文件夹后前端每 1.5 秒轮询根目录及已展开目录的列表；列表无变化不动 DOM（不闪烁）；有变化时重建树并保留展开状态和当前高亮文件；内联编辑/拖拽进行中暂停刷新；保留手动刷新按钮（刷新根目录与已展开目录）。
- **打开文档路径同步**：重命名或移动当前打开的文件（或包含它的目录）后，更新编辑器当前路径和标题，后续保存写到新路径。
- **行为约束**：
  - 不引入新依赖；文件操作放在 Rust 端，前端通过 `invoke` 调用。
  - 路径比较在 Windows 下大小写不敏感；目录移动禁止移入自身子树。
  - 删除采用永久删除，不做回收站。
  - 不自动移动/重命名 `<文档名>.assets` 目录（Markdown 内是相对路径，移动资源目录反而会破坏图片引用）；移动带相对图片引用的文档可能使图片失效，本轮不改写文档内容。

### 不做

- 新建 Markdown 文件、复制/粘贴文件、撤销删除；
- 回收站/系统确认框；
- 外部修改已打开文档时自动重载编辑器内容（只刷新文件树，避免覆盖未保存编辑）；
- 拖拽排序、多选、跨窗口拖拽；
- Linux/macOS 兼容。

## 3. 约束与已知事实

- Tauri 2 + Vue 无关的纯 TypeScript DOM 前端；Rust 命令在 `src-tauri/src/lib.rs`。
- `list_directory` 已过滤隐藏项和非 Markdown 文件，目录在前、按名称排序；前端 `FileTree` 懒加载子目录，当前 `refresh()` 只重绘根层。
- 当前文档路径由 `DocumentController` 管理，`onStateChange` 更新标题和文件树高亮。
- 现有模态框（未保存确认、表格插入）为 `index.html` 静态 DOM + TS 控制器，删除确认沿用该模式。
- 全局快捷键在模态框打开时屏蔽（`bindShortcutHandler`）。
- Rust 端 `sanitize_name_component` 已存在，只用于图片资源目录名，不用于用户可见文件名校验。

## 4. 方案选择

1. **Rust 命令 + 前端轮询监听（已选）**：Rust 提供重命名/删除/移动/新建目录命令；前端定时拉取目录列表对比差异后刷新。零新依赖，跨平台文件系统通知差异被规避，且直接复用 `list_directory` 过滤/排序规则。
2. **Rust 后台线程 + Tauri 事件推送**：实时性更好，但需要处理线程生命周期、事件权限和大量去抖/平台差异，当前阶段收益有限。
3. **引入 `notify` crate**：最实时，但引入新依赖并显著增加 Windows 构建时间与复杂度。

内联编辑/拖拽/右键菜单均为纯 DOM 实现，与现有无框架结构一致。

## 5. 设计

### 5.1 Rust 文件操作（`src-tauri/src/lib.rs`）

- `validate_entry_name(name) -> Result<(), String>`：拒绝空名、`.`、`..`、路径分隔符、Windows 非法字符 `<>:"|?*`、控制字符以及结尾空格/点。
- `rename_path(source: String, new_name: String) -> Result<String, String>`：
  - 校验存在与名称；仅大小写不同的改名允许；目标存在返回“目标已存在”。
  - 若 `source` 是 Markdown 文件且 `new_name` 无扩展名，自动补 `.md`。
  - 返回新路径。
- `move_path(source: String, target_dir: String) -> Result<String, String>`：
  - 校验源存在、目标是目录；目标同名存在时报错（源与目标相同则视为无操作返回源路径）。
  - 源是目录时规范化后检查目标目录不能位于源目录内部。
  - 返回新路径。
- `delete_path(path: String) -> Result<(), String>`：目录递归删除，文件直接删除；拒绝删除文件系统根路径。
- `create_directory(parent: String, name: String) -> Result<String, String>`：校验父目录存在、名称合法、目标不存在，创建单层目录并返回路径。
- 所有命令注册到 `invoke_handler`；错误信息中文化并直接展示给用户。
- 补充 Rust 单元测试覆盖成功、冲突、非法名称、移入子目录、递归删除等。

### 5.2 前端路径工具（`src/path-utils.ts`）

纯函数、可单测：

- `pathKey(path)`：统一分隔符、去尾部斜杠、小写，用于 Windows 大小写不敏感比较；
- `parentDirectory(path)`、`isSamePath(a, b)`、`isPathInside(child, parent)`、`replacePathPrefix(path, oldPrefix, newPrefix)`。

### 5.3 文档控制器（`src/files.ts`）

- `updatePath(path: string)`：重命名/移动当前文档或其父目录后更新 `path` 并触发状态回调；
- `detachPath()`：当前文档被删除后清空 `path`（保留编辑器内容）并触发状态回调。

### 5.4 文件树交互（`src/tree.ts`）

`FileTreeOptions` 增加可选操作回调：

- `onRename(path, newName): Promise<string>`
- `onDelete(path): Promise<void>`
- `confirmDelete(entry): Promise<boolean>`
- `onMove(sourcePath, targetDir): Promise<string>`
- `onCreateDirectory(parentPath, name): Promise<string>`
- `pollIntervalMs?`（默认 1500，测试可注入）

内部维护：`expandedPaths`、`entriesCache`、轮询定时器、`editing` 标记、当前右键菜单。

- **渲染**：基于缓存整树重绘，保留展开目录与高亮；目录展开时懒加载子项并记入缓存。
- **右键菜单**：自定义 DOM 菜单（`.tree-context-menu`）：
  - 文件：重命名、删除；
  - 目录：新建目录、重命名、删除；
  - 点击外部或 Esc 关闭。
- **内联输入**：在条目位置替换为 `.tree-input`；Enter/失焦提交，Esc 取消；失败调用 `onError` 并保留输入，成功后刷新树。
- **拖拽**：条目 `draggable`，`dragstart` 记录路径；目录与树空白区域为放置目标；非法目标不高亮、不处理；成功后刷新树。
- **轮询**：`setRoot` 启动、`setRoot(null)`/`dispose` 停止；每轮并发获取根目录与已展开目录；与缓存比较无差异时不重绘；出错时不重复弹 toast（静默跳过，保留手动刷新报错）。
- **手动刷新**：强制重新获取根目录及已展开目录并重绘，保留现有错误提示行为。

### 5.5 删除确认框（`src/confirm-action.ts` + `index.html`）

- 静态模态框 `#confirm-modal`：标题、消息、取消、确认按钮（危险样式）。
- `confirmAction({ title, message, confirmLabel }): Promise<boolean>`；支持 Esc/遮罩取消；Enter 在取消按钮上取消、在其他位置确认；打开时聚焦取消按钮，Tab 在取消/确认之间循环，关闭后恢复触发前焦点。
- 全局快捷键 `isModalOpen` 纳入确认框状态。

### 5.6 接线（`src/tauri.ts`、`src/main.ts`）

- `tauri.ts` 新增 `renamePath`、`deletePath`、`movePath`、`createDirectory` 包装 `invoke`。
- `main.ts` 传给 `FileTree`：
  - `onRename`/`onMove` 成功后若当前文档路径受影响，调用 `controller.updatePath(...)`；
  - `onDelete` 先 `confirmAction`，成功后若删除的是当前文档或其所在目录，调用 `controller.detachPath()`；
  - `onCreateDirectory` 调用 Rust 命令；
  - 错误统一 `showToast`。
- `index.html` 增加 `#btn-new-dir` 按钮与确认框 DOM；`styles.css` 增加右键菜单、内联输入、拖拽高亮、确认框危险按钮样式及深色主题适配。
- `README.md` 更新文件树功能说明。

### 5.7 涉及文件

- 修改：`src-tauri/src/lib.rs`、`src/main.ts`、`src/tauri.ts`、`src/tree.ts`、`src/tree.test.ts`、`src/files.ts`、`src/files.test.ts`、`index.html`、`src/styles.css`、`README.md`
- 新增：`src/path-utils.ts`、`src/path-utils.test.ts`、`src/confirm-action.ts`、`src/confirm-action.test.ts`

## 6. 验证方式

- Rust：`cargo test`、`cargo fmt --check`，覆盖全部新命令与边界。
- 前端：`npm test`（新增路径工具、控制器、文件树交互/轮询、确认框测试）、`npm run typecheck`、`npm run build`。
- 手工/浏览器冒烟：文件树右键菜单、内联重命名、删除确认、新建目录、拖拽移动、轮询外部变化自动刷新与手动刷新。
