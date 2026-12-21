# 表格支持 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 Typora Lite 中实现插入前选择行列的表格对话框、IR 表格悬浮工具栏（新增/删除行列）、粘贴 HTML/TSV 自动转 Markdown 表格、首列加粗。

**Architecture:** 新增 `src/table-utils.ts` 负责纯 Markdown/HTML/TSV 转换；`src/table-dialog.ts` + `index.html` 弹出插入表格模态框；`src/table-support.ts` 负责表格悬浮工具栏、DOM 行列操作、粘贴表格拦截和插入表格；`src/main.ts` 接入菜单/快捷键与菜单粘贴；`src/styles.css` 补充首列加粗与 UI 样式。

**Tech Stack:** Tauri 2、Vite、TypeScript、Vditor 4.0.1、Vitest（jsdom）、现有 Lute 4.0.1。

**Spec:** `docs/superpowers/specs/2026-12-22-table-support-design.md`

## Global Constraints

- 仅支持 Windows；不引入新的第三方依赖。
- 插入表格默认 3 行 × 3 列，行数包含表头行，行/列范围 1–50 的整数。
- 光标在表头行时“上方插入行”和“删除当前行”禁用；删除最后一行数据行保留只有表头的表格；仅剩一列时删除列移除整张表并留下空段落。
- 光标在已有表格单元格内时不嵌套插入：`Ctrl+T`/菜单插入新表格放到当前表格之后；粘贴表格不转换，交给 Vditor 默认行为。
- 粘贴转换仅处理 IR 模式；跳过已有表格、代码块、行内代码、公式块、HTML 块、链接内上下文；普通文本粘贴不受影响；CSV 不自动识别。
- HTML 单元格 `rowspan`/`colspan` 按网格展平：文本放起始格，覆盖格留空。
- 首列加粗只改 CSS 视觉样式，不改写 Markdown 内容。
- 不把 HTML 表格源码留在编辑器 DOM 或保存结果中；生成标准 Markdown 表格。
- 表格操作后必须触发 Vditor input 流程，保证未保存状态、撤销栈和 Markdown 输出更新。

## Review Focus

- **表头/最后一行/最后一列边界**：表头行不可删除、光标在表头按插入行行为正确、最后一行数据行删除后为 header-only 表格、最后一列删除后整表移除并无异常；由 Task 3 测试覆盖。
- **粘贴上下文保护**：在表格单元格、代码块、行内代码、公式块、HTML 块、链接内粘贴 TSV/HTML 表格不得篡改为表格；由 Task 4 测试 + Task 5 真实浏览器验证。
- **HTML 合并单元格与列数不齐**：`rowspan`/`colspan` 展平不重复文本且各行列数一致，TSV 行列不齐补空；由 Task 1 测试覆盖。
- **对话框边界与快捷键互斥**：行/列 0、51、非数字不能提交；Esc/取消返回 null；对话框打开时全局快捷键不触发编辑器命令；由 Task 2 + Task 5 覆盖。
- **Vditor 表格 DOM 往返与光标**：工具栏操作/粘贴表格/插入表格后 Vditor spin 仍输出合法 Markdown 表格、光标仍在目标单元格或新表格首个表头单元格；由 Task 3/4 测试 + Task 5 浏览器验证覆盖。

---

### Task 1: 表格纯逻辑工具

**Files:**
- Create: `src/table-utils.ts`
- Create: `src/table-utils.test.ts`

**Interfaces:**
- Consumes: 无（浏览器 `DOMParser` 仅在 jsdom/DOM 环境测试）。
- Produces:
  - `export function escapeTableCell(value: string): string`
  - `export function tableMatrixToMarkdown(matrix: string[][]): string`
  - `export function buildEmptyTableMarkdown(rows: number, cols: number): string`
  - `export function htmlTableToMarkdown(html: string): string | null`
  - `export function tsvToMarkdown(text: string): string | null`

- [ ] **Step 1: 写失败的 vitest 测试**

`src/table-utils.test.ts`（jsdom 环境）覆盖：
```ts
it('builds_empty_markdown_table_with_header_and_body_rows', () => {
  expect(buildEmptyTableMarkdown(3, 2)).toBe(
    '|  |  |\n| --- | --- |\n|  |  |\n|  |  |',
  )
  expect(buildEmptyTableMarkdown(1, 1)).toBe('|  |\n| --- |')
})

it('escapes_pipes_and_converts_newlines_in_cells', () => {
  expect(escapeTableCell(' a | b ')).toBe('a \\| b')
  expect(escapeTableCell('a\nb\r\nc')).toBe('a<br>b<br>c')
})

it('pads_short_rows_to_max_columns', () => {
  expect(tableMatrixToMarkdown([['A', 'B'], ['1']])).toBe(
    '| A | B |\n| --- | --- |\n| 1 |  |',
  )
})

it('converts_html_table_and_flattens_spans', () => {
  const html = `<table>
    <tr><th colspan="2">合并表头</th><th>C</th></tr>
    <tr><td rowspan="2">A</td><td>B1</td><td>C1</td></tr>
    <tr><td>B2</td><td>C2</td></tr>
  </table>`
  expect(htmlTableToMarkdown(html)).toBe(
    '| 合并表头 |  | C |\n| --- | --- | --- |\n| A | B1 | C1 |\n|  | B2 | C2 |',
  )
  expect(htmlTableToMarkdown('<p>no table</p>')).toBeNull()
})

it('converts_tsv_to_markdown_and_ignores_plain_text', () => {
  expect(tsvToMarkdown('A\tB\n1\t2\n')).toBe(
    '| A | B |\n| --- | --- |\n| 1 | 2 |',
  )
  expect(tsvToMarkdown('hello world')).toBeNull()
  expect(tsvToMarkdown('a|b\tc')).toBe('| a\\|b | c |\n| --- | --- |')
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/table-utils.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现 `table-utils.ts`**

- `escapeTableCell`：`trim`；`\r?\n` 替换为 `<br>`；`|` 替换为 `\|`。
- `buildEmptyTableMarkdown(rows, cols)`：按 `rows`（含表头）和 `cols` 生成空单元格表格，分隔行使用 `---`。
- `tableMatrixToMarkdown(matrix)`：空矩阵返回 `''`；列数取最大行长度；每行补齐空字符串；首行作表头。
- `htmlTableToMarkdown(html)`：`new DOMParser().parseFromString(html, 'text/html')` 找 `table`；用 `tr` 和 `th,td` 收集；按 `colspan`/`rowspan` 维护网格占用表，把单元格文本放在起始格，跨格位置补 `''`；没有有效行列返回 `null`；交给 `tableMatrixToMarkdown`。
- `tsvToMarkdown(text)`：按 `\r?\n` 拆行并去掉末尾空行；若没有任何行包含 `\t`，或只有 1 列且只有 1 行，返回 `null`；按 `\t` 拆列后交给 `tableMatrixToMarkdown`。

- [ ] **Step 4: 运行测试通过**

Run: `npx vitest run src/table-utils.test.ts && npm run typecheck`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/table-utils.ts src/table-utils.test.ts
git commit -m "feat: add table markdown conversion utilities"
```

---

### Task 2: 插入表格模态框

**Files:**
- Create: `src/table-dialog.ts`
- Create: `src/table-dialog.test.ts`
- Modify: `index.html`

**Interfaces:**
- Consumes: 现有 `.modal-backdrop` / `.modal` / `.modal-actions` 样式。
- Produces:
  - `export interface TableSize { rows: number; cols: number }`
  - `export function askTableSize(): Promise<TableSize | null>`
  - `export function isTableDialogOpen(): boolean`

- [ ] **Step 1: 写失败的 vitest 测试**

`src/table-dialog.test.ts`（jsdom 环境，mount 与 `index.html` 一致的 `#table-modal` DOM）覆盖：
```ts
it('confirms_selected_rows_and_columns', async () => {
  mountModal()
  const promise = askTableSize()
  const modal = document.getElementById('table-modal') as HTMLElement
  expect(modal.hidden).toBe(false)
  ;(document.getElementById('table-rows') as HTMLInputElement).value = '2'
  ;(document.getElementById('table-cols') as HTMLInputElement).value = '4'
  document.getElementById('table-confirm')!.click()
  await expect(promise).resolves.toEqual({ rows: 2, cols: 4 })
  expect(modal.hidden).toBe(true)
})

it('rejects_invalid_size_and_keeps_dialog_open', async () => {
  mountModal()
  const promise = askTableSize()
  ;(document.getElementById('table-rows') as HTMLInputElement).value = '0'
  document.getElementById('table-confirm')!.click()
  const modal = document.getElementById('table-modal') as HTMLElement
  expect(modal.hidden).toBe(false)
  expect(document.getElementById('table-error')!.hidden).toBe(false)
  ;(document.getElementById('table-rows') as HTMLInputElement).value = '2'
  ;(document.getElementById('table-cols') as HTMLInputElement).value = '51'
  document.getElementById('table-confirm')!.click()
  expect(modal.hidden).toBe(false)
  ;(document.getElementById('table-cols') as HTMLInputElement).value = '2'
  document.getElementById('table-confirm')!.click()
  await expect(promise).resolves.toEqual({ rows: 2, cols: 2 })
})

it('cancels_with_escape_and_cancel_button', async () => {
  mountModal()
  const first = askTableSize()
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  await expect(first).resolves.toBeNull()
  const second = askTableSize()
  document.getElementById('table-cancel')!.click()
  await expect(second).resolves.toBeNull()
})

it('confirms_with_enter_and_reports_open_state', async () => {
  mountModal()
  const promise = askTableSize()
  expect(isTableDialogOpen()).toBe(true)
  document.getElementById('table-rows')!.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
  )
  await expect(promise).resolves.toEqual({ rows: 3, cols: 3 })
  expect(isTableDialogOpen()).toBe(false)
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/table-dialog.test.ts`
Expected: FAIL，模块/函数不存在。

- [ ] **Step 3: 实现模态框与 `askTableSize`**

- `index.html` 在 `#unsaved-modal` 后加入 `#table-modal`（默认 `hidden`）：
  - 标题“插入表格”；
  - 两个 `input[type="number"]`：`#table-rows`、`#table-cols`，`min="1"`、`max="50"`、`value="3"`；
  - 错误提示 `#table-error.modal-error`（默认 `hidden`）；
  - 按钮 `#table-cancel`（取消）、`#table-confirm`（确定）。
- `src/table-dialog.ts`：
  - `askTableSize()` 每次打开时重置输入为 3、隐藏错误、显示模态框并聚焦 `#table-rows`；
  - `parseSize(value)` 用 `Number` 和 `Number.isInteger` 校验 1–50；
  - 确认非法时显示错误“请输入 1-50 的整数”，聚焦非法输入框，不关闭；
  - 合法时隐藏模态框并解析 `{ rows, cols }`；
  - 取消、Esc、点击遮罩解析 `null`；Enter 在输入框内触发确认；
  - `isTableDialogOpen()` 返回 `#table-modal` 是否可见；
  - 模态框打开期间阻止重复打开。

- [ ] **Step 4: 运行测试通过**

Run: `npx vitest run src/table-dialog.test.ts && npm run typecheck`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/table-dialog.ts src/table-dialog.test.ts index.html
git commit -m "feat: add insert table size dialog"
```

---

### Task 3: 表格 DOM 操作与悬浮工具栏

**Files:**
- Create: `src/table-support.ts`
- Create: `src/table-support.test.ts`

**Interfaces:**
- Consumes: Task 1 `buildEmptyTableMarkdown`、Task 4（后续）`htmlTableToMarkdown`/`tsvToMarkdown`；`EditorSelectionSnapshot` 类型来自 `./images`。
- Produces:
  - `export type TableAction = 'row-above' | 'row-below' | 'delete-row' | 'col-left' | 'col-right' | 'delete-col'`
  - `export interface TableActionResult { focusCell: HTMLTableCellElement | null; removed: boolean }`
  - `export function applyTableAction(table: HTMLTableElement, cell: HTMLTableCellElement, action: TableAction): TableActionResult`
  - `export function findActiveTableCell(reset: HTMLElement): HTMLTableCellElement | null`
  - `export interface TableSupportOptions { container: HTMLElement; getMode(): 'ir' | 'sv'; captureSelection(): EditorSelectionSnapshot; insertMarkdownAt(markdown: string, selection: EditorSelectionSnapshot): void }`
  - `export interface TableSupportHandle { insertTable(rows: number, cols: number): void; dispose(): void }`
  - `export function setupTableSupport(options: TableSupportOptions): TableSupportHandle`

- [ ] **Step 1: 写失败的 vitest 测试**

`src/table-support.test.ts`（jsdom 环境）覆盖：
- `applyTableAction`：
  - 数据行 `row-above`/`row-below` 插入空 `td` 行并返回新行同列单元格；
  - 表头行 `row-above`/`delete-row` 为 no-op（不改行数、返回原单元格）；
  - 表头行 `row-below` 在 `tbody` 最前插入一行；
  - 删除数据行聚焦下一行同列；删除最后一行数据行后移除空 `tbody`，聚焦表头同列；
  - `col-left`/`col-right` 给 thead 和 tbody 所有行插入同类型空单元格并返回新单元格；
  - `delete-col` 列数 >1 删除整列并聚焦相邻单元格；列数 =1 时移除整表并返回 `{ focusCell: null, removed: true }`。
- `setupTableSupport` 工具栏：
  - 光标在 `.vditor-ir .vditor-reset` 表格单元格内时触发 `selectionchange`，`container` 内出现可见 `.table-toolbar`，包含 6 个 `data-action` 按钮；
  - 表头单元格时 `row-above` 与 `delete-row` 按钮 `disabled`；数据行时启用；
  - 点击 `row-below` 后表格行数增加、`reset` 上触发一次 `input` 事件、选区位于新行单元格；
  - 选区移到表格外/`getMode()` 返回 `'sv'` 时工具栏隐藏；
  - `dispose()` 移除工具栏与监听。
- `insertTable`：
  - 普通光标：调用 `insertMarkdownAt(buildEmptyTableMarkdown(rows, cols), selection)`；
  - 光标在已有表格内：在当前表格后插入空段落/把选区移到表格之后后插入新表，不改变原表格内容。

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/table-support.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现 `table-support.ts`（工具条 + DOM 操作 + insertTable）**

- `applyTableAction`：
  - 通过 `cell.closest('table')` 和 `cell.parentElement`（tr）定位；新单元格用 `td`/`th` + `textContent = ' '`；
  - 表头行判断 `cell.tagName === 'TH'`；
  - `row-above` 在数据行前插入；`row-below` 表头时插入 `tbody` 首行、数据行时插在当前行后；
  - `delete-row` 表头 no-op；删除数据行；`tbody` 为空时移除 `tbody`；聚焦下一行或上一行或表头同列；
  - `col-left`/`col-right` 按原列索引对 `table.rows` 每行插入单元格；
  - `delete-col` 单列时 `table.remove()` 返回 `removed: true`；否则每行移除同索引单元格。
- `findActiveTableCell(reset)`：取 `reset.ownerDocument.getSelection()` 的 `anchorNode`，若是元素或父元素，`closest('td, th')` 且位于 `reset` 内。
- `setupTableSupport`：
  - 创建 `.table-toolbar` 并追加到 `options.container`，默认 `hidden`；
  - 按钮定义 action → 文案/aria-label：`row-above`(↑行)、`row-below`(↓行)、`delete-row`(删行)、`col-left`(←列)、`col-right`(→列)、`delete-col`(删列)；
  - 按钮 `mousedown` 调用 `preventDefault()`；`click` 时使用当前保存的 `activeCell`/`activeTable` 调用 `applyTableAction`；
  - 根据 `getMode()`、`findActiveTableCell(reset)`、单元格是否 `TH`、表格列数更新显示与 disabled；
  - 工具栏定位到表格上方（`getBoundingClientRect` 相对 container 的 left/top，顶部空间不足时放在表格下方或限制在容器内）；
  - 监听 `document` `selectionchange`、`keyup`、`mouseup`、`container` `scroll`（capture）、`window` `resize`、`container` `input`；
  - 操作后：若 `removed` 为 true 移除表格并在原位置插入 `<p data-block="0">\u200b</p>`，把光标放到该段落，触发 input；否则把光标放到 `focusCell`，触发 `new InputEvent('input', { bubbles: true, inputType: 'insertText' })`（`reset.dispatchEvent`），然后更新工具栏；
  - `insertTable(rows, cols)`：生成 Markdown；若当前选区在现有表格单元格内，创建空段落插到当前表格后、把选区放进去并调用 `captureSelection()` 得到新快照，再 `insertMarkdownAt(markdown, snapshot)`；否则使用调用前 `captureSelection()` 直接插入；插入后定位新表首个 `th`/`td` 放光标（真实 DOM 存在时）。
  - `dispose()`：移除监听、工具栏 DOM、断开观察器。

- [ ] **Step 4: 运行测试通过**

Run: `npx vitest run src/table-support.test.ts && npm run typecheck`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/table-support.ts src/table-support.test.ts
git commit -m "feat: add table toolbar and row column actions"
```

---

### Task 4: 粘贴表格自动转换与编辑器插入接入

**Files:**
- Modify: `src/table-support.ts`
- Modify: `src/table-support.test.ts`

**Interfaces:**
- Consumes: Task 1 `htmlTableToMarkdown` / `tsvToMarkdown`，Task 3 `setupTableSupport` / `TableSupportOptions`。
- Produces:
  - `export function handleTablePaste(event: ClipboardEvent, reset: HTMLElement, options: TableSupportOptions): boolean`
  - `setupTableSupport` 在 `container` 上以捕获阶段监听 `paste` 并调用 `handleTablePaste`，`dispose()` 清理。

- [ ] **Step 1: 写失败的 vitest 测试**

在 `src/table-support.test.ts` 增加：
```ts
it('converts_html_table_paste_and_inserts_at_caret', () => {
  // 构造带 clipboardData.getData({text/html, text/plain}) 的 paste 事件
  // 断言返回 true、preventDefault/stopPropagation 被调用、insertMarkdownAt 收到 Markdown 表格与快照
})

it('falls_back_to_tsv_when_html_has_no_table', () => {
  // text/html = '<p>x</p>', text/plain = 'A\tB\n1\t2' -> 插入 TSV 转换后的表格
})

it('ignores_plain_text_and_protected_contexts', () => {
  // 普通文本返回 false 且不 preventDefault
  // 光标在 td、code、pre/code-block、math-block、html-block、a 内时返回 false
  // getMode() === 'sv' 返回 false
})

it('setupTableSupport_intercepts_table_paste_event_in_capture_phase', () => {
  // 在 reset 上派发 paste 事件，断言 insertMarkdownAt 被调用且 defaultPrevented 为 true
})
```

`handleTablePaste` 的 protected context 判断使用选区 `startContainer` 最近的 `pre, code, a, table, .vditor-ir__node[data-type="code-block"]`、`.vditor-ir__node[data-type="math-block"]`、`.vditor-ir__node[data-type="html-block"]`、`.vditor-ir__node[data-type="table"]`。

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/table-support.test.ts`
Expected: FAIL，`handleTablePaste` 未实现。

- [ ] **Step 3: 实现 `handleTablePaste` 并接入 setup**

- `handleTablePaste(event, reset, options)`：
  - 若 `options.getMode() !== 'ir'`、`!event.clipboardData`、选区不在 `reset` 内、或最近的元素匹配 protected selector，返回 `false`；
  - 优先读 `event.clipboardData.getData('text/html')` 调 `htmlTableToMarkdown`；为 `null` 时读 `text/plain` 调 `tsvToMarkdown`；结果为 `null` 返回 `false`；
  - 捕获 `options.captureSelection()`，`event.preventDefault()`、`event.stopPropagation()`，调用 `options.insertMarkdownAt(markdown, selection)` 并返回 `true`。
- `setupTableSupport` 增加 `container.addEventListener('paste', onPaste, true)`，`onPaste` 调用 `handleTablePaste(event, reset, options)`；`dispose` 移除。

- [ ] **Step 4: 运行测试通过**

Run: `npx vitest run src/table-support.test.ts && npm run typecheck`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/table-support.ts src/table-support.test.ts
git commit -m "feat: convert pasted html and tsv tables to markdown"
```

---

### Task 5: 主流程接入、样式与文档

**Files:**
- Modify: `src/main.ts`
- Modify: `src/styles.css`
- Modify: `README.md`

**Interfaces:**
- Consumes: Task 1 `tsvToMarkdown`，Task 2 `askTableSize` / `isTableDialogOpen`，Task 3/4 `setupTableSupport`。
- Produces: `paragraph.table` 打开对话框后插入表格；`edit.paste` 对 TSV 自动转表格；对话框打开时全局快捷键被忽略；首列与表头一样加粗；README 更新。

- [ ] **Step 1: 实现 main.ts 接入**

- 导入 `askTableSize, isTableDialogOpen`、`setupTableSupport`、`tsvToMarkdown`。
- `await editor.ready` 后创建：
```ts
const tableSupport = setupTableSupport({
  container: editorContainer,
  getMode: () => (editor.isSourceMode() ? 'sv' : 'ir'),
  captureSelection: () => editor.captureSelection(),
  insertMarkdownAt: (markdown, selection) => editor.insertMarkdownAt(markdown, selection),
})
```
- `bindShortcutHandler` 的 `isModalOpen` 改为 `!unsavedModal.hidden || isTableDialogOpen()`。
- `handleCommand`：
```ts
case 'edit.paste':
  await withClipboardError(async () => {
    const selection = editor.captureSelection()
    const text = await readClipboardText()
    if (!text) return
    const table = tsvToMarkdown(text)
    if (table) {
      editor.insertMarkdownAt(table, selection)
    } else {
      editor.insertText(text)
    }
  })
  break
case 'paragraph.table': {
  const size = await askTableSize()
  if (size) {
    tableSupport.insertTable(size.rows, size.cols)
  }
  break
}
```
（移除 `paragraph.table` 原来的 `clickEditorToolbar('table')`。）

- [ ] **Step 2: 编写样式**

在 `src/styles.css` 增加：
- 首列加粗：
  `#editor .vditor-reset table th:first-child, #editor .vditor-reset table td:first-child { font-weight: 600; }`
- 表格模态框输入布局（`.table-form`、`.table-field`、数字输入框、`.modal-error` 红色提示）和 `#table-confirm` 主按钮样式（可复用 `#unsaved-save` 的 accent 规则）；
- 表格悬浮工具栏：`position: absolute; z-index`、背景/边框/阴影、紧凑按钮、hover、`:disabled` 半透明、浅/深主题使用现有 CSS 变量。

- [ ] **Step 3: 更新 README**

在功能列表加入表格能力：插入前选择行列、悬浮工具栏增删行列、粘贴 HTML/TSV 自动转 Markdown 表格；说明首列与表头加粗；快捷键表保持 `Ctrl+T` 并说明会弹出对话框。不要改动无关条目。

- [ ] **Step 4: 运行全部测试与构建**

Run: `npm test && npm run typecheck && npm run build`
Expected: 全部 PASS。

- [ ] **Step 5: 真实浏览器验证**

启动 `npm run dev`，使用内置浏览器：
- 触发 `paragraph.table` 菜单/快捷键，确认弹窗默认 3×3，修改为 2×4 确认插入真实 `<table>` DOM 且 Markdown 输出 2 行 4 列；
- 在表格单元格间点击，确认 `.table-toolbar` 显示、表头行按钮禁用、数据行可插入/删除行列、删除最后一列移除表格；
- 在普通段落派发含 HTML `<table>` 与 TSV 的 paste 事件，确认生成 Markdown 表格；在代码块/现有表格内粘贴保持原行为；
- 用 `getComputedStyle` 确认首列 `font-weight` 与表头一致（600）。
- 验证结束后关闭开发服务与测试标签页。

- [ ] **Step 6: 提交**

```bash
git add src/main.ts src/styles.css README.md
git commit -m "feat: wire table dialog toolbar and paste conversion"
```

---

## 最终验证

- [ ] `npm test`
- [ ] `npm run typecheck`
- [ ] `npm run build`
- [ ] 真实浏览器冒烟（见 Task 5 Step 5）
- [ ] 如改动 Rust：`cargo test --manifest-path src-tauri/Cargo.toml`、`cargo fmt --manifest-path src-tauri/Cargo.toml --check`（本功能预计不改 Rust）
