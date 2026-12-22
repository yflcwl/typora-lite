// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EditorSelectionSnapshot } from './images'
import {
  applyTableAction,
  findActiveTableCell,
  handleTablePaste,
  setupTableSupport,
  type TableSupportOptions,
} from './table-support'
import { buildEmptyTableMarkdown } from './table-utils'

const TABLE_HTML = `
<table data-block="0" data-type="table">
  <thead><tr><th>H1</th><th>H2</th></tr></thead>
  <tbody>
    <tr><td>A</td><td>B</td></tr>
    <tr><td>C</td><td>D</td></tr>
  </tbody>
</table>`

function mount(html = TABLE_HTML) {
  document.body.innerHTML = `<div id="editor"><div class="vditor-ir"><pre class="vditor-reset">${html}</pre></div></div>`
  const container = document.getElementById('editor') as HTMLElement
  const reset = container.querySelector('.vditor-reset') as HTMLElement
  const table = reset.querySelector('table') as HTMLTableElement
  return { container, reset, table }
}

function selectNode(node: Node, offset = 0): void {
  const range = document.createRange()
  range.setStart(node, offset)
  range.collapse(true)
  const selection = window.getSelection() as Selection
  selection.removeAllRanges()
  selection.addRange(range)
}

function selectCell(cell: HTMLTableCellElement): void {
  const text = cell.firstChild
  if (text) {
    selectNode(text, 0)
  } else {
    selectNode(cell, 0)
  }
}

function selectionInside(cell: Node): boolean {
  const selection = window.getSelection()
  const anchor = selection?.anchorNode
  return Boolean(anchor && (anchor === cell || cell.contains(anchor)))
}

function snapshot(): EditorSelectionSnapshot {
  return { mode: 'ir', range: null, start: 0, end: 0 }
}

describe('applyTableAction', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    window.getSelection()?.removeAllRanges()
  })

  it('inserts_rows_above_and_below_data_rows', () => {
    const { reset, table } = mount()
    const firstCell = reset.querySelector('tbody tr td') as HTMLTableCellElement

    const above = applyTableAction(table, firstCell, 'row-above')
    expect(table.rows.length).toBe(4)
    expect(above.removed).toBe(false)
    expect(above.focusCell).toBe(table.rows[1].cells[0])
    expect(above.focusCell?.textContent?.trim()).toBe('')
    expect(table.rows[2].cells[0].textContent).toBe('A')

    const current = table.rows[2].cells[0]
    const below = applyTableAction(table, current, 'row-below')
    expect(table.rows.length).toBe(5)
    expect(below.focusCell).toBe(table.rows[3].cells[0])
    expect(table.rows[4].cells[0].textContent).toBe('C')
    expect(below.focusCell?.tagName).toBe('TD')
  })

  it('disables_header_row_above_and_delete_and_inserts_below_as_first_body_row', () => {
    const { reset, table } = mount()
    const headerCell = reset.querySelector('thead th') as HTMLTableCellElement

    const above = applyTableAction(table, headerCell, 'row-above')
    expect(table.rows.length).toBe(3)
    expect(above.focusCell).toBe(headerCell)

    const deleted = applyTableAction(table, headerCell, 'delete-row')
    expect(table.rows.length).toBe(3)
    expect(deleted.focusCell).toBe(headerCell)

    const below = applyTableAction(table, headerCell, 'row-below')
    expect(table.rows.length).toBe(4)
    expect(below.focusCell).toBe(table.rows[1].cells[0])
    expect(table.rows[1].cells[0].tagName).toBe('TD')
    expect(table.rows[2].cells[0].textContent).toBe('A')
  })

  it('deletes_data_rows_and_keeps_header_only_table', () => {
    const { reset, table } = mount()
    const firstCell = reset.querySelector('tbody tr td') as HTMLTableCellElement

    const next = applyTableAction(table, firstCell, 'delete-row')
    expect(table.rows.length).toBe(2)
    expect(next.focusCell).toBe(table.rows[1].cells[0])
    expect(next.focusCell?.textContent).toBe('C')

    const lastBodyCell = table.rows[1].cells[0]
    const last = applyTableAction(table, lastBodyCell, 'delete-row')
    expect(table.rows.length).toBe(1)
    expect(table.querySelector('tbody')).toBeNull()
    expect(last.focusCell).toBe(table.rows[0].cells[0])
  })

  it('inserts_columns_left_and_right_in_header_and_body', () => {
    const { reset, table } = mount()
    const bodyRow = reset.querySelectorAll('tbody tr')[0] as HTMLTableRowElement
    const bodyCell = bodyRow.cells[1] as HTMLTableCellElement

    const left = applyTableAction(table, bodyCell, 'col-left')
    expect(table.rows[0].cells.length).toBe(3)
    expect(table.rows[1].cells.length).toBe(3)
    expect(table.rows[0].cells[1].tagName).toBe('TH')
    expect(left.focusCell).toBe(table.rows[1].cells[1])
    expect(left.focusCell?.tagName).toBe('TD')
    expect(table.rows[1].cells[2].textContent).toBe('B')

    const headerSecond = table.rows[0].cells[1] as HTMLTableCellElement
    const right = applyTableAction(table, headerSecond, 'col-right')
    expect(table.rows[0].cells.length).toBe(4)
    expect(table.rows[2].cells.length).toBe(4)
    expect(right.focusCell).toBe(table.rows[0].cells[2])
    expect(right.focusCell?.tagName).toBe('TH')
  })

  it('deletes_columns_and_removes_single_column_table', () => {
    const { reset, table } = mount()
    const bodyRow = reset.querySelectorAll('tbody tr')[0] as HTMLTableRowElement
    const bodyCell = bodyRow.cells[1] as HTMLTableCellElement

    const result = applyTableAction(table, bodyCell, 'delete-col')
    expect(result.removed).toBe(false)
    expect(table.rows[0].cells.length).toBe(1)
    expect(table.rows[1].cells.length).toBe(1)
    expect(result.focusCell).toBe(table.rows[1].cells[0])

    const single = mount(`
      <table data-block="0" data-type="table">
        <thead><tr><th>H1</th></tr></thead>
        <tbody><tr><td>A</td></tr></tbody>
      </table>`)
    const cell = single.reset.querySelector('td') as HTMLTableCellElement
    const removed = applyTableAction(single.table, cell, 'delete-col')
    expect(removed).toEqual({ focusCell: null, removed: true })
    expect(single.table.isConnected).toBe(false)
  })
})

describe('table toolbar', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    window.getSelection()?.removeAllRanges()
  })

  function mountToolbar(getMode: () => 'ir' | 'sv' = () => 'ir') {
    const env = mount()
    const insertMarkdownAt = vi.fn()
    const options: TableSupportOptions = {
      container: env.container,
      getMode,
      captureSelection: snapshot,
      insertMarkdownAt,
    }
    const handle = setupTableSupport(options)
    return { ...env, options, handle, insertMarkdownAt }
  }

  it('shows_toolbar_in_cell_and_updates_disabled_state', () => {
    const { container, reset, handle } = mountToolbar()
    const headerCell = reset.querySelector('thead th') as HTMLTableCellElement
    selectCell(headerCell)
    document.dispatchEvent(new Event('selectionchange'))

    const toolbar = container.querySelector('.table-toolbar') as HTMLElement
    expect(toolbar).not.toBeNull()
    expect(toolbar.hidden).toBe(false)
    expect(toolbar.querySelectorAll('button[data-action]').length).toBe(6)
    expect(
      (toolbar.querySelector('[data-action="row-above"]') as HTMLButtonElement).disabled,
    ).toBe(true)
    expect(
      (toolbar.querySelector('[data-action="delete-row"]') as HTMLButtonElement).disabled,
    ).toBe(true)
    expect(
      (toolbar.querySelector('[data-action="row-below"]') as HTMLButtonElement).disabled,
    ).toBe(false)

    const bodyCell = reset.querySelector('tbody td') as HTMLTableCellElement
    selectCell(bodyCell)
    document.dispatchEvent(new Event('selectionchange'))
    expect(
      (toolbar.querySelector('[data-action="row-above"]') as HTMLButtonElement).disabled,
    ).toBe(false)
    expect(
      (toolbar.querySelector('[data-action="delete-row"]') as HTMLButtonElement).disabled,
    ).toBe(false)
    handle.dispose()
  })

  it('clicking_row_below_mutates_table_dispatches_input_and_keeps_selection_in_cell', () => {
    const { container, reset, table, handle } = mountToolbar()
    const bodyCell = reset.querySelector('tbody td') as HTMLTableCellElement
    selectCell(bodyCell)
    document.dispatchEvent(new Event('selectionchange'))
    const inputSpy = vi.fn()
    reset.addEventListener('input', inputSpy)
    const button = container.querySelector(
      '[data-action="row-below"]',
    ) as HTMLButtonElement
    button.click()

    expect(table.rows.length).toBe(4)
    expect(inputSpy).toHaveBeenCalledTimes(1)
    const newRow = table.rows[2]
    expect(newRow.cells[0].textContent).toBe('\u200b')
    expect(selectionInside(newRow.cells[0])).toBe(true)
    handle.dispose()
  })

  it('hides_toolbar_outside_table_in_source_mode_and_removes_on_dispose', () => {
    let mode: 'ir' | 'sv' = 'ir'
    const { container, reset, handle } = mountToolbar(() => mode)
    const toolbar = container.querySelector('.table-toolbar') as HTMLElement
    const bodyCell = reset.querySelector('tbody td') as HTMLTableCellElement
    selectCell(bodyCell)
    document.dispatchEvent(new Event('selectionchange'))
    expect(toolbar.hidden).toBe(false)

    const paragraph = document.createElement('p')
    paragraph.textContent = 'outside'
    reset.appendChild(paragraph)
    selectNode(paragraph.firstChild as Text, 1)
    document.dispatchEvent(new Event('selectionchange'))
    expect(toolbar.hidden).toBe(true)

    selectCell(bodyCell)
    mode = 'sv'
    document.dispatchEvent(new Event('selectionchange'))
    expect(toolbar.hidden).toBe(true)

    mode = 'ir'
    document.dispatchEvent(new Event('selectionchange'))
    expect(toolbar.hidden).toBe(false)
    handle.dispose()
    expect(container.querySelector('.table-toolbar')).toBeNull()
  })

  it('deleting_last_column_replaces_table_with_paragraph', () => {
    const html = `<table data-block="0" data-type="table">
      <thead><tr><th>H1</th></tr></thead>
      <tbody><tr><td>A</td></tr></tbody>
    </table>`
    const { container, reset, handle } = mountToolbarWithHtml(html)
    const cell = reset.querySelector('td') as HTMLTableCellElement
    selectCell(cell)
    document.dispatchEvent(new Event('selectionchange'))
    const button = container.querySelector('[data-action="delete-col"]') as HTMLButtonElement
    button.click()
    expect(reset.querySelector('table')).toBeNull()
    const paragraph = reset.querySelector('p')
    expect(paragraph?.getAttribute('data-block')).toBe('0')
    expect(selectionInside(paragraph as Node)).toBe(true)
    handle.dispose()
  })

  function mountToolbarWithHtml(html: string) {
    const env = mount(html)
    const options: TableSupportOptions = {
      container: env.container,
      getMode: () => 'ir',
      captureSelection: snapshot,
      insertMarkdownAt: vi.fn(),
    }
    const handle = setupTableSupport(options)
    return { ...env, handle }
  }
})

describe('insertTable', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    window.getSelection()?.removeAllRanges()
  })

  it('inserts_empty_table_markdown_at_current_selection', () => {
    const { container } = mount()
    const insertMarkdownAt = vi.fn()
    const current: EditorSelectionSnapshot = { mode: 'ir', range: null, start: 1, end: 1 }
    const handle = setupTableSupport({
      container,
      getMode: () => 'ir',
      captureSelection: () => current,
      insertMarkdownAt,
    })
    handle.insertTable(2, 3)
    expect(insertMarkdownAt).toHaveBeenCalledWith(buildEmptyTableMarkdown(2, 3), current)
    handle.dispose()
  })

  it('inserts_new_table_after_existing_table_when_caret_is_inside_cell', () => {
    const { container, reset, table } = mount()
    const cell = reset.querySelector('tbody td') as HTMLTableCellElement
    selectCell(cell)
    const after: EditorSelectionSnapshot = { mode: 'ir', range: null, start: 9, end: 9 }
    const captureSelection = vi.fn<() => EditorSelectionSnapshot>(() => after)
    const insertMarkdownAt = vi.fn()
    const handle = setupTableSupport({
      container,
      getMode: () => 'ir',
      captureSelection,
      insertMarkdownAt,
    })
    handle.insertTable(2, 2)

    const paragraph = table.nextElementSibling as HTMLElement
    expect(paragraph.tagName).toBe('P')
    expect(paragraph.getAttribute('data-block')).toBe('0')
    expect(selectionInside(paragraph)).toBe(true)
    expect(captureSelection).toHaveBeenCalledTimes(1)
    expect(insertMarkdownAt).toHaveBeenCalledWith(buildEmptyTableMarkdown(2, 2), after)
    handle.dispose()
  })

  it('uses_preselected_snapshot_when_provided', () => {
    const { container } = mount()
    const preset: EditorSelectionSnapshot = { mode: 'ir', range: null, start: 4, end: 4 }
    const captureSelection = vi.fn<() => EditorSelectionSnapshot>()
    const insertMarkdownAt = vi.fn()
    const handle = setupTableSupport({
      container,
      getMode: () => 'ir',
      captureSelection,
      insertMarkdownAt,
    })
    handle.insertTable(2, 3, preset)
    expect(captureSelection).not.toHaveBeenCalled()
    expect(insertMarkdownAt).toHaveBeenCalledWith(buildEmptyTableMarkdown(2, 3), preset)
    handle.dispose()
  })

  it('inserts_after_table_from_preselected_cell_snapshot_after_focus_moved', () => {
    const { container, reset, table } = mount()
    const cell = reset.querySelector('tbody td') as HTMLTableCellElement
    selectCell(cell)
    const selection = window.getSelection() as Selection
    const range = selection.getRangeAt(0).cloneRange()
    const preset: EditorSelectionSnapshot = { mode: 'ir', range, start: 0, end: 0 }
    selection.removeAllRanges()
    const after: EditorSelectionSnapshot = { mode: 'ir', range: null, start: 7, end: 7 }
    const captureSelection = vi.fn<() => EditorSelectionSnapshot>(() => after)
    const insertMarkdownAt = vi.fn()
    const handle = setupTableSupport({
      container,
      getMode: () => 'ir',
      captureSelection,
      insertMarkdownAt,
    })
    handle.insertTable(2, 2, preset)

    const paragraph = table.nextElementSibling as HTMLElement
    expect(paragraph.tagName).toBe('P')
    expect(selectionInside(paragraph)).toBe(true)
    expect(captureSelection).toHaveBeenCalledTimes(1)
    expect(insertMarkdownAt).toHaveBeenCalledWith(buildEmptyTableMarkdown(2, 2), after)
    handle.dispose()
  })

  it('finds_active_cell_from_selection', () => {
    const { reset, table } = mount()
    const cell = table.rows[1].cells[1] as HTMLTableCellElement
    selectCell(cell)
    expect(findActiveTableCell(reset)).toBe(cell)
  })
})

function pasteEvent(html: string, text: string): ClipboardEvent {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', {
    value: {
      getData: (type: string) =>
        type === 'text/html' ? html : type === 'text/plain' ? text : '',
    },
  })
  return event as ClipboardEvent
}

function pasteOptions(
  container: HTMLElement,
  overrides: Partial<TableSupportOptions> = {},
): { options: TableSupportOptions; insertMarkdownAt: ReturnType<typeof vi.fn> } {
  const insertMarkdownAt = vi.fn()
  const options: TableSupportOptions = {
    container,
    getMode: () => 'ir',
    captureSelection: snapshot,
    insertMarkdownAt,
    ...overrides,
  }
  return { options, insertMarkdownAt }
}

const HTML_TABLE = `<table>
  <tr><th>A</th><th>B</th></tr>
  <tr><td>1</td><td>2</td></tr>
</table>`

describe('handleTablePaste', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    window.getSelection()?.removeAllRanges()
  })

  it('converts_html_table_paste_and_inserts_at_caret', () => {
    const { container, reset } = mount('<p>abc</p>')
    const text = reset.querySelector('p')?.firstChild as Text
    selectNode(text, 1)
    const { options, insertMarkdownAt } = pasteOptions(container)
    const event = pasteEvent(HTML_TABLE, 'A\tB\n1\t2')
    const stopSpy = vi.spyOn(event, 'stopPropagation')

    const handled = handleTablePaste(event, reset, options)

    expect(handled).toBe(true)
    expect(event.defaultPrevented).toBe(true)
    expect(stopSpy).toHaveBeenCalledTimes(1)
    expect(insertMarkdownAt).toHaveBeenCalledWith(
      '| A | B |\n| --- | --- |\n| 1 | 2 |',
      snapshot(),
    )
  })

  it('falls_back_to_tsv_when_html_has_no_table', () => {
    const { container, reset } = mount('<p>abc</p>')
    selectNode(reset.querySelector('p')?.firstChild as Text, 0)
    const { options, insertMarkdownAt } = pasteOptions(container)
    const event = pasteEvent('<p>x</p>', 'A\tB\n1\t2')

    const handled = handleTablePaste(event, reset, options)

    expect(handled).toBe(true)
    expect(insertMarkdownAt).toHaveBeenCalledWith(
      '| A | B |\n| --- | --- |\n| 1 | 2 |',
      snapshot(),
    )
  })

  it('ignores_plain_text_and_protected_contexts', () => {
    const plain = mount('<p>abc</p>')
    selectNode(plain.reset.querySelector('p')?.firstChild as Text, 0)
    const plainOptions = pasteOptions(plain.container).options
    const plainEvent = pasteEvent('', 'hello')
    expect(handleTablePaste(plainEvent, plain.reset, plainOptions)).toBe(false)
    expect(plainEvent.defaultPrevented).toBe(false)

    const contexts = [
      `<table data-block="0" data-type="table"><tbody><tr><td id="ctx">x</td></tr></tbody></table>`,
      `<p><code id="ctx">x</code></p>`,
      `<pre><code id="ctx">x</code></pre>`,
      `<span class="vditor-ir__node" data-type="math-block"><code id="ctx">x</code></span>`,
      `<div class="vditor-ir__node" data-type="html-block"><div id="ctx">x</div></div>`,
      `<p><span class="vditor-ir__node" data-type="a"><span class="vditor-ir__link" id="ctx">x</span></span></p>`,
    ]
    for (const html of contexts) {
      const env = mount(html)
      const ctx = env.reset.querySelector('#ctx') as HTMLElement
      selectNode(ctx.firstChild as Text, 0)
      const { options, insertMarkdownAt } = pasteOptions(env.container)
      const event = pasteEvent(HTML_TABLE, '')
      expect(handleTablePaste(event, env.reset, options)).toBe(false)
      expect(event.defaultPrevented).toBe(false)
      expect(insertMarkdownAt).not.toHaveBeenCalled()
    }

    const svEnv = mount('<p>abc</p>')
    selectNode(svEnv.reset.querySelector('p')?.firstChild as Text, 0)
    const sv = pasteOptions(svEnv.container, { getMode: () => 'sv' })
    expect(handleTablePaste(pasteEvent(HTML_TABLE, ''), svEnv.reset, sv.options)).toBe(false)
    expect(sv.insertMarkdownAt).not.toHaveBeenCalled()
  })

  it('canConvertPasteAt_checks_mode_and_protected_contexts', () => {
    const { container, reset, table } = mount()
    const options = pasteOptions(container).options
    const handle = setupTableSupport(options)
    const rangeAt = (node: Node): EditorSelectionSnapshot => {
      const range = document.createRange()
      range.setStart(node, 0)
      range.collapse(true)
      return { mode: 'ir', range, start: 0, end: 0 }
    }
    const paragraph = document.createElement('p')
    paragraph.textContent = 'abc'
    reset.appendChild(paragraph)
    expect(handle.canConvertPasteAt(rangeAt(paragraph.firstChild as Text))).toBe(true)

    const cell = table.querySelector('td') as HTMLElement
    expect(handle.canConvertPasteAt(rangeAt(cell.firstChild as Text))).toBe(false)

    const link = document.createElement('span')
    link.className = 'vditor-ir__node'
    link.setAttribute('data-type', 'a')
    const linkText = document.createElement('span')
    linkText.className = 'vditor-ir__link'
    linkText.textContent = 'link'
    link.appendChild(linkText)
    reset.appendChild(link)
    expect(handle.canConvertPasteAt(rangeAt(linkText.firstChild as Text))).toBe(false)
    expect(handle.canConvertPasteAt({ mode: 'sv', range: null, start: 0, end: 0 })).toBe(false)
    handle.dispose()
  })

  it('preserves_table_horizontal_scroll_across_vditor_rerender', async () => {
    const { container, reset, table } = mount()
    const handle = setupTableSupport(pasteOptions(container).options)
    table.scrollLeft = 120
    table.dispatchEvent(new Event('scroll'))

    const replacement = table.cloneNode(true) as HTMLTableElement
    table.replaceWith(replacement)
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(replacement.scrollLeft).toBe(120)

    replacement.scrollLeft = 200
    replacement.dispatchEvent(new Event('scroll'))
    const second = replacement.cloneNode(true) as HTMLTableElement
    replacement.replaceWith(second)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(second.scrollLeft).toBe(200)

    handle.dispose()
    second.scrollLeft = 260
    second.dispatchEvent(new Event('scroll'))
    const third = second.cloneNode(true) as HTMLTableElement
    second.replaceWith(third)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(third.scrollLeft).toBe(0)
    expect(reset.querySelector('table')).toBe(third)
  })

  it('setupTableSupport_intercepts_table_paste_event_in_capture_phase', () => {
    const { container, reset } = mount('<p>abc</p>')
    selectNode(reset.querySelector('p')?.firstChild as Text, 0)
    const { options, insertMarkdownAt } = pasteOptions(container)
    const handle = setupTableSupport(options)
    const targetListener = vi.fn()
    reset.addEventListener('paste', targetListener)
    const event = pasteEvent(HTML_TABLE, '')

    reset.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
    expect(targetListener).not.toHaveBeenCalled()
    expect(insertMarkdownAt).toHaveBeenCalledWith(
      '| A | B |\n| --- | --- |\n| 1 | 2 |',
      snapshot(),
    )
    handle.dispose()
  })
})
