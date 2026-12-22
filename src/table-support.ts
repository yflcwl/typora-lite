import type { EditorSelectionSnapshot } from './images'
import {
  buildEmptyTableMarkdown,
  htmlTableToMarkdown,
  tsvToMarkdown,
} from './table-utils'

export type TableAction =
  | 'row-above'
  | 'row-below'
  | 'delete-row'
  | 'col-left'
  | 'col-right'
  | 'delete-col'

export interface TableActionResult {
  focusCell: HTMLTableCellElement | null
  removed: boolean
}

export interface TableSupportOptions {
  container: HTMLElement
  getMode(): 'ir' | 'sv'
  captureSelection(): EditorSelectionSnapshot
  insertMarkdownAt(markdown: string, selection: EditorSelectionSnapshot): void
}

export interface TableSupportHandle {
  insertTable(rows: number, cols: number, selection?: EditorSelectionSnapshot): void
  canConvertPasteAt(selection: EditorSelectionSnapshot): boolean
  dispose(): void
}

const ACTIONS: Array<{ action: TableAction; label: string; title: string }> = [
  { action: 'row-above', label: '↑行', title: '在上方插入行' },
  { action: 'row-below', label: '↓行', title: '在下方插入行' },
  { action: 'delete-row', label: '删行', title: '删除当前行' },
  { action: 'col-left', label: '←列', title: '在左侧插入列' },
  { action: 'col-right', label: '→列', title: '在右侧插入列' },
  { action: 'delete-col', label: '删列', title: '删除当前列' },
]

const PROTECTED_PASTE_SELECTOR = [
  'pre',
  'code',
  'a',
  'table',
  '.vditor-ir__node[data-type="code-block"]',
  '.vditor-ir__node[data-type="math-block"]',
  '.vditor-ir__node[data-type="html-block"]',
  '.vditor-ir__node[data-type="table"]',
  '.vditor-ir__node[data-type="a"]',
].join(', ')

function isAllowedPasteRange(reset: HTMLElement, range: Range): boolean {
  if (!reset.contains(range.startContainer)) {
    return false
  }
  const containerNode = range.startContainer
  const element =
    containerNode instanceof Element ? containerNode : containerNode.parentElement
  const protectedElement = element?.closest(PROTECTED_PASTE_SELECTOR)
  return !protectedElement || protectedElement === reset
}

export function handleTablePaste(
  event: ClipboardEvent,
  reset: HTMLElement,
  options: TableSupportOptions,
): boolean {
  if (options.getMode() !== 'ir' || !event.clipboardData) {
    return false
  }
  const selection = reset.ownerDocument.getSelection()
  if (!selection || selection.rangeCount === 0) {
    return false
  }
  const range = selection.getRangeAt(0)
  if (!isAllowedPasteRange(reset, range)) {
    return false
  }
  const html = event.clipboardData.getData('text/html')
  let markdown = htmlTableToMarkdown(html)
  if (!markdown) {
    markdown = tsvToMarkdown(event.clipboardData.getData('text/plain'))
  }
  if (!markdown) {
    return false
  }
  const snapshot = options.captureSelection()
  event.preventDefault()
  event.stopPropagation()
  options.insertMarkdownAt(markdown, snapshot)
  return true
}

const ZERO_WIDTH_SPACE = '\u200b'

function createCell(
  doc: Document,
  tag: 'TD' | 'TH',
): HTMLTableCellElement {
  const cell = doc.createElement(tag.toLowerCase())
  cell.textContent = ' '
  return cell as HTMLTableCellElement
}

function ensureInputTriggerInCell(cell: HTMLTableCellElement): void {
  if ((cell.textContent ?? '').replace(/[\s\u200b]/g, '') === '') {
    cell.textContent = ZERO_WIDTH_SPACE
  }
}

function createRow(table: HTMLTableElement, cols: number): HTMLTableRowElement {
  const row = table.ownerDocument.createElement('tr')
  for (let index = 0; index < cols; index += 1) {
    row.appendChild(createCell(table.ownerDocument, 'TD'))
  }
  return row
}

export function applyTableAction(
  table: HTMLTableElement,
  cell: HTMLTableCellElement,
  action: TableAction,
): TableActionResult {
  const row = cell.parentElement as HTMLTableRowElement | null
  if (!row) {
    return { focusCell: cell, removed: false }
  }
  const isHeader = cell.tagName === 'TH'
  const colIndex = cell.cellIndex
  const colCount = table.rows[0]?.cells.length ?? 0

  if (action === 'row-above') {
    if (isHeader) {
      return { focusCell: cell, removed: false }
    }
    const newRow = createRow(table, colCount)
    row.before(newRow)
    return {
      focusCell: newRow.cells[colIndex] as HTMLTableCellElement,
      removed: false,
    }
  }

  if (action === 'row-below') {
    const newRow = createRow(table, colCount)
    if (isHeader) {
      let tbody = table.tBodies[0]
      if (!tbody) {
        tbody = table.ownerDocument.createElement('tbody')
        table.appendChild(tbody)
      }
      tbody.prepend(newRow)
    } else {
      row.after(newRow)
    }
    return {
      focusCell: newRow.cells[colIndex] as HTMLTableCellElement,
      removed: false,
    }
  }

  if (action === 'delete-row') {
    if (isHeader) {
      return { focusCell: cell, removed: false }
    }
    const tbody = row.parentElement
    const rowIndex = Array.from(table.rows).indexOf(row)
    row.remove()
    if (
      tbody &&
      tbody.tagName === 'TBODY' &&
      (tbody as HTMLTableSectionElement).rows.length === 0
    ) {
      tbody.remove()
    }
    const targetRow = table.rows[Math.min(rowIndex, table.rows.length - 1)]
    const focusCell = targetRow?.cells[Math.min(colIndex, targetRow.cells.length - 1)]
    return {
      focusCell: (focusCell as HTMLTableCellElement | undefined) ?? null,
      removed: false,
    }
  }

  if (action === 'col-left' || action === 'col-right') {
    let focusCell: HTMLTableCellElement | null = null
    Array.from(table.rows).forEach((tableRow) => {
      const reference = tableRow.cells[colIndex]
      if (!reference) {
        return
      }
      const newCell = createCell(
        table.ownerDocument,
        reference.tagName === 'TH' ? 'TH' : 'TD',
      )
      if (action === 'col-left') {
        reference.before(newCell)
      } else {
        reference.after(newCell)
      }
      if (tableRow === row) {
        focusCell = newCell
      }
    })
    return { focusCell: focusCell ?? cell, removed: false }
  }

  if (colCount <= 1) {
    table.remove()
    return { focusCell: null, removed: true }
  }
  Array.from(table.rows).forEach((tableRow) => {
    tableRow.cells[colIndex]?.remove()
  })
  const target = row.cells[Math.min(colIndex, row.cells.length - 1)]
  return {
    focusCell: (target as HTMLTableCellElement | undefined) ?? null,
    removed: false,
  }
}

export function findActiveTableCell(reset: HTMLElement): HTMLTableCellElement | null {
  const selection = reset.ownerDocument.getSelection()
  const anchor = selection?.anchorNode
  if (!anchor) {
    return null
  }
  const element = anchor instanceof Element ? anchor : anchor.parentElement
  const cell = element?.closest<HTMLTableCellElement>('td, th')
  if (!cell || !reset.contains(cell)) {
    return null
  }
  const table = cell.closest('table')
  if (!table || table.getAttribute('data-type') !== 'table') {
    return null
  }
  return cell
}

function placeCaretInCell(cell: HTMLTableCellElement): void {
  const doc = cell.ownerDocument
  const selection = doc.getSelection()
  if (!selection) {
    return
  }
  const range = doc.createRange()
  range.selectNodeContents(cell)
  range.collapse(false)
  selection.removeAllRanges()
  selection.addRange(range)
}

export function setupTableSupport(options: TableSupportOptions): TableSupportHandle {
  const { container } = options
  const toolbar = document.createElement('div')
  toolbar.className = 'table-toolbar'
  toolbar.hidden = true
  const buttons = new Map<TableAction, HTMLButtonElement>()

  const resetElement = (): HTMLElement | null =>
    container.querySelector<HTMLElement>('.vditor-ir .vditor-reset')

  const setDisabled = (action: TableAction, disabled: boolean): void => {
    const button = buttons.get(action)
    if (button) {
      button.disabled = disabled
    }
  }

  let activeCell: HTMLTableCellElement | null = null

  const hideToolbar = (): void => {
    toolbar.hidden = true
    activeCell = null
  }

  const positionToolbar = (table: HTMLTableElement): void => {
    const containerRect = container.getBoundingClientRect()
    const tableRect = table.getBoundingClientRect()
    const toolbarRect = toolbar.getBoundingClientRect()
    let top = tableRect.top - containerRect.top - toolbarRect.height - 4
    if (top < 0) {
      top = tableRect.bottom - containerRect.top + 4
    }
    const maxLeft = Math.max(0, containerRect.width - toolbarRect.width)
    const left = Math.min(
      maxLeft,
      Math.max(0, tableRect.left - containerRect.left),
    )
    const scrollTop = container.scrollTop
    toolbar.style.left = `${left}px`
    toolbar.style.top = `${Math.max(0, top + scrollTop)}px`
  }

  const updateToolbar = (): void => {
    const reset = resetElement()
    if (!reset || options.getMode() !== 'ir') {
      hideToolbar()
      return
    }
    const cell = findActiveTableCell(reset)
    if (!cell) {
      hideToolbar()
      return
    }
    const table = cell.closest('table') as HTMLTableElement | null
    if (!table) {
      hideToolbar()
      return
    }
    activeCell = cell
    const isHeader = cell.tagName === 'TH'
    setDisabled('row-above', isHeader)
    setDisabled('delete-row', isHeader)
    setDisabled('row-below', false)
    setDisabled('col-left', false)
    setDisabled('col-right', false)
    setDisabled('delete-col', false)
    toolbar.hidden = false
    positionToolbar(table)
  }

  const dispatchInput = (reset: HTMLElement): void => {
    reset.dispatchEvent(
      new InputEvent('input', { bubbles: true, inputType: 'insertText' }),
    )
  }

  const handleAction = (action: TableAction): void => {
    if (!activeCell || !activeCell.isConnected) {
      updateToolbar()
      return
    }
    const reset = resetElement()
    if (!reset) {
      return
    }
    const table = activeCell.closest('table') as HTMLTableElement | null
    if (!table) {
      return
    }
    const parent = table.parentNode
    const nextSibling = table.nextSibling
    const result = applyTableAction(table, activeCell, action)
    if (result.removed) {
      const paragraph = reset.ownerDocument.createElement('p')
      paragraph.setAttribute('data-block', '0')
      paragraph.innerHTML = '<wbr>'
      parent?.insertBefore(paragraph, nextSibling)
      const selection = reset.ownerDocument.getSelection()
      if (selection) {
        const range = reset.ownerDocument.createRange()
        range.setStart(paragraph, 0)
        range.collapse(true)
        selection.removeAllRanges()
        selection.addRange(range)
      }
      dispatchInput(reset)
      updateToolbar()
      return
    }
    if (result.focusCell) {
      ensureInputTriggerInCell(result.focusCell)
      placeCaretInCell(result.focusCell)
    }
    dispatchInput(reset)
    updateToolbar()
  }

  ACTIONS.forEach(({ action, label, title }) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'table-toolbar-button'
    button.dataset.action = action
    button.textContent = label
    button.title = title
    button.setAttribute('aria-label', title)
    button.addEventListener('mousedown', (event) => {
      event.preventDefault()
    })
    button.addEventListener('click', () => handleAction(action))
    toolbar.appendChild(button)
    buttons.set(action, button)
  })
  container.appendChild(toolbar)

  const tableScrollPositions = new WeakMap<HTMLTableElement, number>()

  const rememberTableScroll = (event: Event): void => {
    const target = event.target
    if (target instanceof HTMLTableElement && target.getAttribute('data-type') === 'table') {
      tableScrollPositions.set(target, target.scrollLeft)
    }
  }

  const collectVisibleTables = (nodes: NodeList): HTMLTableElement[] => {
    const tables: HTMLTableElement[] = []
    for (const node of Array.from(nodes)) {
      if (!(node instanceof Element)) {
        continue
      }
      if (node instanceof HTMLTableElement && node.getAttribute('data-type') === 'table') {
        tables.push(node)
      }
      node
        .querySelectorAll<HTMLTableElement>('table[data-type="table"]')
        .forEach((table) => tables.push(table))
    }
    return tables
  }

  let scrollObserver: MutationObserver | null = null
  const observedRoot = resetElement()
  if (observedRoot) {
    scrollObserver = new MutationObserver((records) => {
      for (const record of records) {
        if (record.addedNodes.length === 0) {
          continue
        }
        const removedTables = collectVisibleTables(record.removedNodes)
        const addedTables = collectVisibleTables(record.addedNodes)
        const count = Math.min(removedTables.length, addedTables.length)
        for (let index = 0; index < count; index += 1) {
          const previous = removedTables[index]
          const next = addedTables[index]
          const savedScrollLeft = tableScrollPositions.get(previous)
          if (savedScrollLeft === undefined) {
            continue
          }
          tableScrollPositions.set(next, savedScrollLeft)
          if (next.scrollLeft !== savedScrollLeft) {
            next.scrollLeft = savedScrollLeft
          }
        }
      }
    })
    scrollObserver.observe(observedRoot, { childList: true, subtree: true })
  }

  const onSelectionChange = (): void => updateToolbar()
  const onScroll = (event: Event): void => {
    rememberTableScroll(event)
    updateToolbar()
  }
  const onPaste = (event: ClipboardEvent): void => {
    const reset = resetElement()
    if (reset) {
      handleTablePaste(event, reset, options)
    }
  }
  const doc = container.ownerDocument
  doc.addEventListener('selectionchange', onSelectionChange)
  doc.addEventListener('keyup', onSelectionChange)
  doc.addEventListener('mouseup', onSelectionChange)
  container.addEventListener('scroll', onScroll, true)
  container.addEventListener('input', onSelectionChange)
  container.addEventListener('paste', onPaste, true)
  window.addEventListener('resize', onSelectionChange)

  return {
    insertTable: (
      rows: number,
      cols: number,
      preselected?: EditorSelectionSnapshot,
    ): void => {
      const reset = resetElement()
      if (!reset) {
        return
      }
      let existingTable: HTMLTableElement | null = null
      if (preselected) {
        if (preselected.mode === 'ir' && preselected.range) {
          const node = preselected.range.startContainer
          const element = node instanceof Element ? node : node.parentElement
          const cell = element?.closest<HTMLTableCellElement>('td, th')
          if (cell && reset.contains(cell)) {
            const table = cell.closest('table')
            if (table && table.getAttribute('data-type') === 'table') {
              existingTable = table as HTMLTableElement
            }
          }
        }
      } else {
        const activeCell = findActiveTableCell(reset)
        if (activeCell) {
          existingTable = activeCell.closest('table') as HTMLTableElement
        }
      }
      let selection: EditorSelectionSnapshot
      if (existingTable) {
        const paragraph = reset.ownerDocument.createElement('p')
        paragraph.setAttribute('data-block', '0')
        existingTable.after(paragraph)
        const currentSelection = reset.ownerDocument.getSelection()
        if (currentSelection) {
          const range = reset.ownerDocument.createRange()
          range.setStart(paragraph, 0)
          range.collapse(true)
          currentSelection.removeAllRanges()
          currentSelection.addRange(range)
        }
        selection = options.captureSelection()
      } else if (preselected) {
        selection = preselected
      } else {
        selection = options.captureSelection()
      }
      const beforeTables = new Set(reset.querySelectorAll('table'))
      options.insertMarkdownAt(buildEmptyTableMarkdown(rows, cols), selection)
      const newTable = Array.from(reset.querySelectorAll('table')).find(
        (table) => !beforeTables.has(table),
      )
      const firstCell = newTable?.querySelector<HTMLTableCellElement>('th, td')
      if (firstCell) {
        placeCaretInCell(firstCell)
        updateToolbar()
      }
    },

    canConvertPasteAt: (selection: EditorSelectionSnapshot): boolean => {
      const reset = resetElement()
      if (
        !reset ||
        options.getMode() !== 'ir' ||
        selection.mode !== 'ir' ||
        !selection.range
      ) {
        return false
      }
      return isAllowedPasteRange(reset, selection.range)
    },

    dispose: (): void => {
      scrollObserver?.disconnect()
      scrollObserver = null
      doc.removeEventListener('selectionchange', onSelectionChange)
      doc.removeEventListener('keyup', onSelectionChange)
      doc.removeEventListener('mouseup', onSelectionChange)
      container.removeEventListener('scroll', onScroll, true)
      container.removeEventListener('input', onSelectionChange)
      container.removeEventListener('paste', onPaste, true)
      window.removeEventListener('resize', onSelectionChange)
      toolbar.remove()
      activeCell = null
    },
  }
}
