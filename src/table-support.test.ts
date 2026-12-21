// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EditorSelectionSnapshot } from './images'
import {
  applyTableAction,
  findActiveTableCell,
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

  it('finds_active_cell_from_selection', () => {
    const { reset, table } = mount()
    const cell = table.rows[1].cells[1] as HTMLTableCellElement
    selectCell(cell)
    expect(findActiveTableCell(reset)).toBe(cell)
  })
})
