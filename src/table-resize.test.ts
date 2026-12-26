// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setupTableResize } from './table-resize'

const TABLE_HTML =
  '<table data-block="0" data-type="table">' +
  '<thead><tr><th>H1</th><th>H2</th><th>H3</th></tr></thead>' +
  '<tbody>' +
  '<tr><td>A1</td><td>A2</td><td>A3</td></tr>' +
  '<tr><td>B1</td><td>B2</td><td>B3</td></tr>' +
  '</tbody></table>'

function mount(html = TABLE_HTML) {
  document.body.innerHTML =
    `<div id="editor"><div class="vditor-ir"><pre class="vditor-reset" contenteditable="true">${html}</pre></div></div>`
  const container = document.getElementById('editor') as HTMLElement
  const reset = container.querySelector('.vditor-reset') as HTMLElement
  const table = reset.querySelector('table') as HTMLTableElement
  return { container, reset, table }
}

function mockWidths(table: HTMLTableElement, widths: number[]) {
  for (const row of Array.from(table.rows)) {
    let left = 0
    for (let index = 0; index < row.cells.length; index += 1) {
      const width = widths[index] ?? 0
      const cell = row.cells[index]
      const cellLeft = left
      cell.getBoundingClientRect = () =>
        ({
          left: cellLeft,
          right: cellLeft + width,
          width,
          top: 0,
          bottom: 0,
          height: 0,
          x: cellLeft,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect
      left += width
    }
  }
}

function pointerEvent(type: string, clientX: number) {
  return new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX,
  })
}

function cellWidths(table: HTMLTableElement): string[][] {
  return Array.from(table.rows).map((row) =>
    Array.from(row.cells).map((cell) => cell.style.width),
  )
}

async function flushMutations() {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

describe('table column resizing', () => {
  let cleanup: (() => void) | null = null

  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    cleanup?.()
    cleanup = null
    document.body.innerHTML = ''
  })

  it('resizes adjacent columns by dragging a body-row border and applies widths to every row', () => {
    const { container, table } = mount()
    mockWidths(table, [100, 100, 80])
    cleanup = setupTableResize(container)
    const cell = table.rows[2].cells[1]

    cell.dispatchEvent(pointerEvent('pointerdown', 199))
    window.dispatchEvent(pointerEvent('pointermove', 219))
    window.dispatchEvent(pointerEvent('pointerup', 219))

    expect(cellWidths(table)).toEqual([
      ['100px', '120px', '60px'],
      ['100px', '120px', '60px'],
      ['100px', '120px', '60px'],
    ])
    expect(table.style.display).toBe('table')
    expect(table.style.tableLayout).toBe('fixed')
    expect(table.style.width).toBe('280px')
  })

  it('resizes the last column from its right border in any row', () => {
    const { container, table } = mount()
    mockWidths(table, [100, 80, 60])
    cleanup = setupTableResize(container)
    const cell = table.rows[1].cells[2]

    cell.dispatchEvent(pointerEvent('pointerdown', 239))
    window.dispatchEvent(pointerEvent('pointermove', 269))
    window.dispatchEvent(pointerEvent('pointerup', 269))

    expect(cellWidths(table)[0]).toEqual(['100px', '80px', '90px'])
    expect(cellWidths(table)[2]).toEqual(['100px', '80px', '90px'])
    expect(table.style.width).toBe('270px')
  })

  it('clamps resized columns to the minimum width', () => {
    const { container, table } = mount()
    mockWidths(table, [100, 80, 60])
    cleanup = setupTableResize(container)
    const cell = table.rows[0].cells[0]

    cell.dispatchEvent(pointerEvent('pointerdown', 99))
    window.dispatchEvent(pointerEvent('pointermove', 400))
    window.dispatchEvent(pointerEvent('pointerup', 400))

    expect(cellWidths(table)[0]).toEqual(['132px', '48px', '60px'])
  })

  it('ignores pointerdown away from a column border', () => {
    const { container, table } = mount()
    mockWidths(table, [100, 80, 60])
    cleanup = setupTableResize(container)
    const cell = table.rows[1].cells[0]

    cell.dispatchEvent(pointerEvent('pointerdown', 50))
    window.dispatchEvent(pointerEvent('pointermove', 90))
    window.dispatchEvent(pointerEvent('pointerup', 90))

    expect(cellWidths(table)).toEqual([
      ['', '', ''],
      ['', '', ''],
      ['', '', ''],
    ])
    expect(table.style.width).toBe('')
  })

  it('reapplies stored widths after vditor replaces the table node', async () => {
    const { container, reset, table } = mount()
    mockWidths(table, [100, 100, 80])
    cleanup = setupTableResize(container)
    const cell = table.rows[2].cells[1]

    cell.dispatchEvent(pointerEvent('pointerdown', 199))
    window.dispatchEvent(pointerEvent('pointermove', 219))
    window.dispatchEvent(pointerEvent('pointerup', 219))

    const replacement = document.createElement('table')
    replacement.setAttribute('data-block', '0')
    replacement.setAttribute('data-type', 'table')
    replacement.innerHTML =
      '<thead><tr><th>H1</th><th>H2</th><th>H3</th></tr></thead>' +
      '<tbody><tr><td>A1</td><td>A2</td><td>A3</td></tr></tbody>'
    table.replaceWith(replacement)
    await flushMutations()

    expect(replacement.style.display).toBe('table')
    expect(replacement.style.tableLayout).toBe('fixed')
    expect(replacement.style.width).toBe('280px')
    expect(cellWidths(replacement)).toEqual([
      ['100px', '120px', '60px'],
      ['100px', '120px', '60px'],
    ])
    expect(reset.querySelector('table')).toBe(replacement)
  })
})
