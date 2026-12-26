import './table-resize.css'

const MIN_COLUMN_WIDTH = 48
const BORDER_HIT_PX = 6
const DEFAULT_COLUMN_WIDTH = 100

interface ResizeTarget {
  table: HTMLTableElement
  boundaryIndex: number
}

interface DragState {
  table: HTMLTableElement
  boundaryIndex: number
  startX: number
  startWidths: number[]
  moved: boolean
}

function isTable(value: Element | null): value is HTMLTableElement {
  return value instanceof HTMLTableElement && value.getAttribute('data-type') === 'table'
}

function findResizeTarget(
  event: PointerEvent,
  container: HTMLElement,
): ResizeTarget | null {
  const target = event.target
  if (!(target instanceof Element)) {
    return null
  }
  const reset = target.closest<HTMLElement>('.vditor-ir .vditor-reset')
  if (!reset || !container.contains(reset)) {
    return null
  }
  const cell = target.closest<HTMLTableCellElement>('td, th')
  if (!cell || !reset.contains(cell)) {
    return null
  }
  const table = cell.closest('table')
  if (!isTable(table)) {
    return null
  }
  const rect = cell.getBoundingClientRect()
  const distanceRight = Math.abs(event.clientX - rect.right)
  const distanceLeft = Math.abs(event.clientX - rect.left)
  if (distanceRight <= BORDER_HIT_PX && distanceRight <= distanceLeft) {
    return { table, boundaryIndex: cell.cellIndex }
  }
  if (distanceLeft <= BORDER_HIT_PX && cell.cellIndex > 0) {
    return { table, boundaryIndex: cell.cellIndex - 1 }
  }
  return null
}

function columnCount(table: HTMLTableElement): number {
  return table.rows[0]?.cells.length ?? 0
}

function measureColumnWidths(table: HTMLTableElement): number[] {
  const row = table.rows[0]
  if (!row) {
    return []
  }
  return Array.from(row.cells).map((cell) => {
    const measured = cell.getBoundingClientRect().width
    if (measured > 0) {
      return Math.round(measured)
    }
    const styled = Number.parseFloat(cell.style.width)
    return Number.isFinite(styled) && styled > 0 ? Math.round(styled) : DEFAULT_COLUMN_WIDTH
  })
}

function applyColumnWidths(table: HTMLTableElement, widths: number[]): void {
  if (widths.length !== columnCount(table)) {
    return
  }
  for (const row of Array.from(table.rows)) {
    for (let index = 0; index < row.cells.length; index += 1) {
      if (index < widths.length) {
        row.cells[index].style.width = `${widths[index]}px`
      } else {
        row.cells[index].style.removeProperty('width')
      }
    }
  }
  table.style.display = 'table'
  table.style.tableLayout = 'fixed'
  table.style.width = `${widths.reduce((sum, width) => sum + width, 0)}px`
  table.classList.add('table-col-resized')
}

function clearColumnWidths(table: HTMLTableElement): void {
  for (const row of Array.from(table.rows)) {
    for (const cell of Array.from(row.cells)) {
      cell.style.removeProperty('width')
    }
  }
  table.style.removeProperty('display')
  table.style.removeProperty('table-layout')
  table.style.removeProperty('width')
  table.classList.remove('table-col-resized')
}

function availableContentWidth(table: HTMLTableElement): number {
  const reset = table.closest<HTMLElement>('.vditor-ir .vditor-reset')
  if (!reset || reset.clientWidth <= 0) {
    return Number.POSITIVE_INFINITY
  }
  const style = reset.ownerDocument.defaultView?.getComputedStyle(reset)
  const paddingLeft = Number.parseFloat(style?.paddingLeft ?? '') || 0
  const paddingRight = Number.parseFloat(style?.paddingRight ?? '') || 0
  const width = reset.clientWidth - paddingLeft - paddingRight
  return width > 0 ? width : Number.POSITIVE_INFINITY
}

function collectTables(nodes: NodeList): HTMLTableElement[] {
  const tables: HTMLTableElement[] = []
  for (const node of Array.from(nodes)) {
    if (!(node instanceof Element)) {
      continue
    }
    if (isTable(node)) {
      tables.push(node)
    }
    node
      .querySelectorAll<HTMLTableElement>('table[data-type="table"]')
      .forEach((table) => tables.push(table))
  }
  return tables
}

export function setupTableResize(container: HTMLElement): () => void {
  const doc = container.ownerDocument
  const view = doc.defaultView ?? window
  const widthsByTable = new WeakMap<HTMLTableElement, number[]>()
  let drag: DragState | null = null

  const currentWidths = (table: HTMLTableElement): number[] => {
    const stored = widthsByTable.get(table)
    if (stored && stored.length === columnCount(table)) {
      return stored
    }
    return measureColumnWidths(table)
  }

  const onDragMove = (event: Event): void => {
    if (!drag) {
      return
    }
    const pointer = event as PointerEvent
    const dx = pointer.clientX - drag.startX
    if (!drag.moved && dx === 0) {
      return
    }
    const boundary = drag.boundaryIndex
    const widths = drag.startWidths.slice()
    if (boundary < 0 || boundary >= widths.length) {
      return
    }
    if (boundary === widths.length - 1) {
      const otherTotal = drag.startWidths
        .slice(0, boundary)
        .reduce((sum, width) => sum + width, 0)
      const available = availableContentWidth(drag.table)
      const maxWidth = Number.isFinite(available)
        ? Math.max(MIN_COLUMN_WIDTH, Math.round(available - otherTotal))
        : Number.POSITIVE_INFINITY
      widths[boundary] = Math.min(
        maxWidth,
        Math.max(
          MIN_COLUMN_WIDTH,
          Math.round(drag.startWidths[boundary] + dx),
        ),
      )
    } else {
      const total = drag.startWidths[boundary] + drag.startWidths[boundary + 1]
      const minWidth = Math.min(MIN_COLUMN_WIDTH, total / 2)
      const left = Math.max(
        minWidth,
        Math.min(total - minWidth, drag.startWidths[boundary] + dx),
      )
      widths[boundary] = Math.round(left)
      widths[boundary + 1] = Math.round(total) - widths[boundary]
    }
    drag.moved = true
    widthsByTable.set(drag.table, widths)
    applyColumnWidths(drag.table, widths)
    pointer.preventDefault()
  }

  const stopDrag = (): void => {
    if (!drag) {
      return
    }
    drag = null
    container.classList.remove('table-col-resizing')
    view.removeEventListener('pointermove', onDragMove)
    view.removeEventListener('pointerup', onDragEnd)
    view.removeEventListener('pointercancel', onDragEnd)
  }

  const onDragEnd = (): void => {
    stopDrag()
  }

  const onPointerDown = (event: Event): void => {
    const pointer = event as PointerEvent
    if (pointer.button !== 0) {
      return
    }
    const target = findResizeTarget(pointer, container)
    if (!target) {
      return
    }
    const startWidths = currentWidths(target.table)
    if (startWidths.length <= target.boundaryIndex) {
      return
    }
    pointer.preventDefault()
    pointer.stopPropagation()
    container.classList.remove('table-col-resize-hover')
    container.classList.add('table-col-resizing')
    drag = {
      table: target.table,
      boundaryIndex: target.boundaryIndex,
      startX: pointer.clientX,
      startWidths,
      moved: false,
    }
    view.addEventListener('pointermove', onDragMove)
    view.addEventListener('pointerup', onDragEnd)
    view.addEventListener('pointercancel', onDragEnd)
  }

  const onHoverMove = (event: Event): void => {
    if (drag) {
      return
    }
    const target = findResizeTarget(event as PointerEvent, container)
    container.classList.toggle('table-col-resize-hover', Boolean(target))
  }

  const onPointerLeave = (): void => {
    if (!drag) {
      container.classList.remove('table-col-resize-hover')
    }
  }

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.removedNodes.length === 0 || record.addedNodes.length === 0) {
        continue
      }
      const removed = collectTables(record.removedNodes)
      const added = collectTables(record.addedNodes)
      const count = Math.min(removed.length, added.length)
      for (let index = 0; index < count; index += 1) {
        const previous = removed[index]
        const next = added[index]
        const widths = widthsByTable.get(previous)
        if (!widths) {
          continue
        }
        widthsByTable.delete(previous)
        if (widths.length === columnCount(next)) {
          widthsByTable.set(next, widths.slice())
          applyColumnWidths(next, widths)
        } else {
          clearColumnWidths(next)
        }
      }
    }
  })
  const reset = container.querySelector<HTMLElement>('.vditor-ir .vditor-reset')
  if (reset) {
    observer.observe(reset, { childList: true, subtree: true })
  }

  container.addEventListener('pointerdown', onPointerDown, true)
  container.addEventListener('pointermove', onHoverMove, true)
  container.addEventListener('pointerleave', onPointerLeave)

  return () => {
    stopDrag()
    observer.disconnect()
    container.classList.remove('table-col-resize-hover', 'table-col-resizing')
    container.removeEventListener('pointerdown', onPointerDown, true)
    container.removeEventListener('pointermove', onHoverMove, true)
    container.removeEventListener('pointerleave', onPointerLeave)
  }
}
