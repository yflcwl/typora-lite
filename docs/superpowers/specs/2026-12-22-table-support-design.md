# Typora Lite 表格支持设计

日期：2026-12-22  
状态：待批准

## 1. 背景与目标

当前 Typora Lite 的表格能力较基础：菜单“表格”/`Ctrl+T` 直接走 Vditor 默认的 3×3 插入；IR 模式没有可见的新增/删除行列入口；纯文本 TSV 粘贴不会转成表格；表头加粗但左侧第一列没有加粗。

本轮把表格交互补齐到接近 Typora 的日常使用体验：

- 插入表格前先让用户选择行数和列数；
- 光标在表格内时提供 Typora 风格的悬浮表格工具栏，可新增/删除行列；
- 粘贴 HTML 表格或 TSV 文本时自动转成 Markdown 表格；
- 左侧第一列和表头一样加粗。

## 2. 范围

### 做

- **插入表格对话框**
  - 菜单“表格”与 `Ctrl+T` 改为先打开“插入表格”对话框；
  - 输入行数、列数，默认 3 行 × 3 列，范围 1–50；
  - 行数包含表头行；
  - 确认后在当前光标位置插入空的 Markdown 表格，取消则不插入；
  - 若光标已在某个表格单元格内，不嵌套插入，而是在当前表格之后插入新表格（与当前表格之间保留空行/空块分隔）；
  - 插入后光标尽量落在新表格的第一个表头单元格。
- **表格悬浮工具栏（IR 模式）**
  - 光标位于 IR 模式表格单元格内时，在表格上方显示悬浮工具栏；
  - 提供 6 个操作：上方插入行、下方插入行、删除当前行、左侧插入列、右侧插入列、删除当前列；
  - 光标在表头行时：上方插入行禁用；下方插入行在数据区最前面插入一行；删除当前行禁用；
  - 光标在数据行时：上方/下方插入行在对应位置插入数据行，删除当前行删除当前行；删掉最后一行数据行后保留只有表头的表格（移除空 `tbody`，Markdown/Lute 均支持）；
  - 列操作：左侧/右侧插入列对整张表生效；仅剩一列时删除列会移除整张表并留下空段落（与 Vditor 行为一致）；
  - 点击工具栏按钮不能抢走编辑器选区；操作后光标保持在表格内的合理单元格；
  - 工具栏随滚动/窗口尺寸/选区变化更新位置；光标离开表格、切换到源代码模式或表格消失时隐藏。
- **粘贴表格自动转 Markdown**
  - IR 模式下粘贴时优先检查剪贴板 HTML 是否包含 `<table>`（Excel / WPS / Word / 网页表格）：解析行列并转成 Markdown 表格；
  - 没有 HTML 表格时，检查 `text/plain` 是否为 TSV（含制表符且至少 2 行或至少 2 列）：按行/制表符解析并转成 Markdown 表格；
  - 第一行作为表头；各行列数不一致时按最大列数补空单元格；
  - 单元格内换行转成 `<br>`，`|` 转义为 `\|`，首尾空白清理；
  - 光标在已有表格单元格内时不拦截，交给 Vditor 默认粘贴，避免生成嵌套表格；
  - 光标位于代码块、行内代码、公式块、HTML 块、链接等非普通文本上下文时不拦截，避免把代码/公式内容改成表格；普通文本/普通 HTML 粘贴不受影响；
  - 菜单“编辑 → 粘贴”拿不到 HTML，只读取纯文本；若纯文本是 TSV，同样调用 `tsvToMarkdown` 转换成表格，否则保持原插入文本行为；
  - CSV 不自动识别；源代码模式不强制转换，保持默认粘贴。
- **首列加粗**
  - 通过 CSS 让表格第一列（`th:first-child`、`td:first-child`）与表头一样加粗；
  - 只改视觉样式，不改写单元格 Markdown 内容。

### 不做

- 表格对齐工具栏按钮（不新增对齐 UI）；
- 合并单元格、单元格内嵌套表格、表格列宽拖拽；
- Excel 多选区/颜色/样式保留；
- CSV 自动识别；
- 把粘贴的表格数据填充进已有表格的选中单元格；
- 表格排序、公式、导出。

### 非目标 / 反目标

- 不引入新的第三方依赖。
- 不改变已有 Markdown 表格语法与已有表格内容。
- 不把 HTML 表格源码留在编辑器 DOM 或保存结果中，必须转换为标准 Markdown 表格。
- 不破坏现有 Vditor 表格键盘导航、单元格编辑、撤销/保存流程。

## 3. 约束与已知事实

- 技术栈保持 Tauri 2 + Vite + TypeScript + Vditor 4.0.1。
- Vditor IR 表格 DOM 为 `<table data-block="0" data-type="table"><thead>…</thead><tbody>…</tbody></table>`，由 Lute 与 Markdown 表格互转。
- Vditor 的 Typora 风格表格悬浮面板只在 `wysiwyg` 模式渲染；当前 `ir` 模式没有可见表格操作栏，只有隐藏快捷键。
- 当前 `paragraph.table` 命令通过点击隐藏工具栏 `table` 按钮插入默认 3×3 表格，需要改为自定义对话框 + Markdown 插入。
- 编辑器已有 `captureSelection()` / `insertMarkdownAt()` 可用于在 IR/SV 当前光标处插入 Markdown。
- 现有模态框（未保存确认）为 `index.html` 静态 DOM + `confirm.ts` 控制，可沿用同样模式。
- 现有表格 CSS 只有 `border-collapse: collapse` 与单元格边框/内边距；表头 `th` 由浏览器默认加粗，首列未加粗。
- Vditor 粘贴事件监听在 `.vditor-ir .vditor-reset` 上；自定义模块可在容器捕获阶段监听 `paste`，优先处理表格粘贴，非表格时放行给 Vditor。

## 4. 方案选择

### 4.1 表格新增/删除行列入口

1. **悬浮工具栏（已选）**：光标进入表格时在表格上方显示 6 个操作按钮，最接近 Typora；需要处理定位、显示/隐藏和选区保持。
2. **只在菜单/快捷键增加操作**：实现简单，但操作路径长、不符合 Typora 习惯。
3. **右键菜单**：发现性差，且与 Typora 表格悬浮工具栏不一致。

### 4.2 行列操作的实现方式

1. **直接修改表格 DOM + 通过 Vditor input 流程重建（已选）**：对当前表格 DOM 增删 `tr`/`th`/`td`，恢复光标后触发 Vditor 的 input/spin 流程更新 Markdown、撤销栈与未保存状态；可单元测试 DOM 操作，再用真实 Vditor 浏览器验证。
2. **模拟 Vditor 内部快捷键**：依赖内部快捷键与平台键位，脆弱且难以测试。

### 4.3 粘贴表格转换

1. **容器捕获阶段拦截表格粘贴（已选）**：解析 HTML `<table>` 或 TSV，生成 Markdown 表格并插入光标处；非表格粘贴不拦截，保持 Vditor 原逻辑。
2. **只补 TSV，HTML 交给 Vditor**：行为不一致，HTML 可能进入原 HTML 粘贴分支，TSV 仍缺失。
3. **改写剪贴板文本后交给 Vditor**：难以控制插入位置和 DOM 结果。

### 4.4 插入表格对话框

1. **自定义模态框（已选）**：与现有未保存弹窗风格一致，可校验输入、支持 Enter/Esc，可单元测试。
2. **浏览器 `prompt()`**：样式与交互差。
3. **内嵌网格选择器**：交互更花哨但实现成本高，用户只要求输入行列。

## 5. 设计

### 5.1 纯逻辑模块 `src/table-utils.ts`

导出可单测函数：

- `buildEmptyTableMarkdown(rows: number, cols: number): string`
  - `rows` 包含表头行；生成首行空表头、分隔行 `| --- |`、`rows - 1` 行空数据行；
  - 列数至少 1，行数至少 1。
- `escapeTableCell(value: string): string`
  - 单元格文本清理换行（`\r?\n` 转 `<br>`），转义 `|` 为 `\|`，trim。
- `tableMatrixToMarkdown(matrix: string[][]): string`
  - 第一行作表头；按最大列数补齐；生成标准 Markdown 表格。
- `htmlTableToMarkdown(html: string): string | null`
  - 用 `DOMParser` 解析 HTML，找到第一个 `<table>`；收集所有 `tr` 及其中 `th`/`td`；不足 1 行或不足 1 列返回 `null`；返回 `tableMatrixToMarkdown`；
  - 处理 `rowspan` / `colspan`：按网格占用关系展平，单元格文本放在起始格，跨行/跨列覆盖的其余格子填空白，保证各行列数对齐且不重复内容。
- `tsvToMarkdown(text: string): string | null`
  - 按行拆分，去掉末尾空行；若没有至少一行含 `\t`，或有效行不足 2 行且列数不足 2 列，返回 `null`；否则拆成二维数组交给 `tableMatrixToMarkdown`。

### 5.2 插入表格对话框 `src/table-dialog.ts` + `index.html`

- `index.html` 新增 `#table-modal`（沿用 `.modal-backdrop` / `.modal` 样式）：
  - 标题“插入表格”；
  - 行数输入框 `#table-rows`（`type="number"`、`min="1"`、`max="50"`，默认 3）；
  - 列数输入框 `#table-cols`（同上，默认 3）；
  - 按钮：取消 `#table-cancel`、确定 `#table-confirm`。
- `askTableSize(): Promise<{ rows: number; cols: number } | null>`：
  - 打开弹窗并聚焦行数输入框；
  - 确认时校验 1–50 的整数，非法时聚焦并标红/提示，不关闭；
  - Enter 确认、Escape 取消、点击遮罩取消；
  - 返回 `{ rows, cols }` 或 `null`。

### 5.3 表格支持模块 `src/table-support.ts`

导出 `setupTableSupport(options)`（依赖注入便于测试）：

- 选项：
  - `container: HTMLElement`
  - `getMode(): 'ir' | 'sv'`
  - `captureSelection(): EditorSelectionSnapshot`
  - `insertMarkdownAt(markdown: string, selection: EditorSelectionSnapshot): void`
- **插入表格**
  - `insertTable(rows, cols)`：生成 Markdown 并调用 `insertMarkdownAt` 插入当前光标位置。
- **悬浮工具栏**
  - 在 `container` 内创建 `.table-toolbar` 浮层，默认隐藏；按钮带 `data-action`：`row-above`、`row-below`、`delete-row`、`col-left`、`col-right`、`delete-col`；
  - 监听 `selectionchange`、`keyup`、`mouseup`、`input`、滚动和窗口 resize；
  - 找到选区所在 `TD`/`TH` 及其最近的 `TABLE[data-type="table"]`，按表格 `getBoundingClientRect()` 相对 `container` 定位到表格上方，紧贴表格；
  - 光标在表头行时禁用 `row-above` 与 `delete-row`；表格仅 1 列时保持 `delete-col` 可点击（删除整表）；
  - 按钮 `mousedown` 阻止默认，避免选区丢失；点击时使用保存的单元格引用执行 DOM 操作；
  - 操作后把光标放到新行/新列或相邻单元格，触发编辑器更新；表格被删除时创建空段落并放置光标。
- **粘贴表格**
  - `handlePaste(event: ClipboardEvent): boolean`：
    - 仅 IR 模式且选区不在已有表格单元格、代码块、行内代码、公式块、HTML 块、链接内时处理；
    - 先读取 `text/html`，用 `htmlTableToMarkdown` 转换；为 `null` 时再读取 `text/plain`，用 `tsvToMarkdown` 转换；
    - 转换成功则 `event.preventDefault()`、`event.stopPropagation()`，捕获当前选区并调用 `insertMarkdownAt(markdown, selection)`；
    - 否则返回 `false` 放行。
- 将粘贴监听以捕获阶段挂在 `container` 上，并在 `dispose()` 清理监听、观察器和浮层 DOM。

### 5.4 编辑器与主流程接入

- `src/editor.ts`：
  - 若现有 `insertMarkdownAt` 在 IR 中对表格 Markdown 插入不理想，补充/调整在光标处插入块级 Markdown 的能力（例如保证表格前后换行、插入后光标落在首个表头单元格）；保持现有图片插入行为不变。
- `src/main.ts`：
  - 菜单命令 `paragraph.table` 改为：
    1. 调用 `askTableSize()`；取消则结束；
    2. 调用 `tableSupport.insertTable(rows, cols)`（光标在已有表格内时由 `tableSupport` 插到当前表格之后）。
  - 菜单命令 `edit.paste`：读取剪贴板纯文本后，先尝试 `tsvToMarkdown(text)`；成功则通过编辑器插入 Markdown 表格，否则维持 `insertText`。
  - 创建 `tableSupport = setupTableSupport({ container: editorContainer, getMode: () => editor.isSourceMode() ? 'sv' : 'ir', captureSelection: () => editor.captureSelection(), insertMarkdownAt: (markdown, selection) => editor.insertMarkdownAt(markdown, selection) })`；
  - 菜单/快捷键现有 `paragraph.table` 映射保持不变（`Ctrl+T`）。
- `src/styles.css`：
  - 表格悬浮工具栏样式（浅/深主题适配、按钮 hover、disabled 状态）；
  - 表格模态框输入框样式；
  - `#editor .vditor-reset table th:first-child, #editor .vditor-reset table td:first-child { font-weight: 600; }`（表头与首列一致加粗）。

### 5.5 涉及文件

- 新增 `src/table-utils.ts`、`src/table-utils.test.ts`
- 新增 `src/table-dialog.ts`、`src/table-dialog.test.ts`
- 新增 `src/table-support.ts`、`src/table-support.test.ts`
- 修改 `index.html`（表格插入模态框）
- 修改 `src/main.ts`（接线 `paragraph.table`、表格支持模块）
- 修改 `src/editor.ts`（如表格 Markdown 块级插入需要调整）
- 修改 `src/styles.css`（首列加粗、工具栏与对话框样式）
- 修改 `README.md`（表格功能说明）

## 6. 验证方式

- 前端单测：`npm test`，覆盖 Markdown 表格生成/HTML 表格解析/TSV 解析/单元格转义、表格对话框校验与取消、悬浮工具栏 DOM 行列操作与禁用规则、粘贴处理。
- 类型检查与构建：`npm run typecheck`、`npm run build`。
- 真实 Vditor 验证：用 Vite + 内置浏览器实际操作：
  - `Ctrl+T` 打开对话框，输入 2 行 4 列确认，插入后为真实表格 DOM 且 Markdown 正确；
  - 光标进入表格显示悬浮工具栏；依次测试上方/下方插入行、删除行、左右插入列、删除列（含只剩一列删除整表）；
  - 粘贴 HTML 表格（模拟 Excel/网页）和 TSV 文本自动生成表格；
  - 首列加粗视觉正确；源码模式、普通文本粘贴、无表格时行为不变。
- 如改动 Rust 命令则运行 `cargo test`、`cargo fmt --check`（本功能预计不改 Rust）。

## 7. 已定技术决定（审查后补充）

- **菜单粘贴**：`编辑 → 粘贴` 保持纯文本读取，但先尝试 `tsvToMarkdown`；HTML 表格转换只在 `Ctrl+V` 的 DOM paste 事件中处理。
- **删除最后一行数据**：允许删除，保留只有表头的表格（Lute 支持并稳定往返），空的 `tbody` 移除。
- **粘贴上下文**：除已有表格单元格外，还跳过代码块/行内代码/公式块/HTML 块/链接等上下文；仅在可插入普通文本块的位置转换。
- **表格内插入新表**：`Ctrl+T`/菜单插入时不嵌套，改为在当前表格之后插入新表格并保留分隔。
- **合并单元格**：HTML `rowspan`/`colspan` 按网格展平，文本放起始格，其余覆盖格留空。

## 8. 留给实现者的细节

- 悬浮工具栏按钮图标/文案与精确间距、主题配色。
- 插入/操作后光标定位与 Vditor input/undo 同步的具体实现方式。
- 插入块级表格时在段落中间/空段落/文档开头结尾的精确 DOM 处理。
- 表格对话框非法输入的提示文案。
