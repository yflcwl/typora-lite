export function escapeTableCell(value: string): string {
  return value
    .trim()
    .replace(/\r?\n/g, '<br>')
    .replace(/\|/g, '\\|')
}

export function tableMatrixToMarkdown(matrix: string[][]): string {
  if (matrix.length === 0) {
    return ''
  }
  const cols = Math.max(...matrix.map((row) => row.length))
  if (cols === 0) {
    return ''
  }
  const formatRow = (row: string[]): string =>
    `| ${Array.from({ length: cols }, (_, index) => escapeTableCell(row[index] ?? '')).join(' | ')} |`
  const header = formatRow(matrix[0])
  const separator = `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`
  const body = matrix.slice(1).map(formatRow)
  return [header, separator, ...body].join('\n')
}

export function buildEmptyTableMarkdown(rows: number, cols: number): string {
  const matrix = Array.from({ length: rows }, () => Array.from({ length: cols }, () => ''))
  return tableMatrixToMarkdown(matrix)
}

const MAX_TABLE_COLUMNS = 200

function spanValue(cell: Element, name: string, max: number): number {
  const parsed = Number.parseInt(cell.getAttribute(name) ?? '1', 10)
  return Number.isFinite(parsed) && parsed > 1 ? Math.min(parsed, max) : 1
}

function extractCellText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? ''
  }
  if (!(node instanceof Element)) {
    return ''
  }
  if (node.tagName === 'BR') {
    return '\n'
  }
  let result = ''
  for (const child of Array.from(node.childNodes)) {
    result += extractCellText(child)
  }
  if (
    (node.tagName === 'P' || node.tagName === 'DIV' || node.tagName === 'LI') &&
    result !== '' &&
    !result.endsWith('\n')
  ) {
    result += '\n'
  }
  return result
}

export function htmlTableToMarkdown(html: string): string | null {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const table = doc.querySelector('table')
  if (!table) {
    return null
  }
  const rows = Array.from(table.querySelectorAll('tr')).filter(
    (row) => row.closest('table') === table,
  )
  const grid: string[][] = []
  const occupied = new Set<string>()
  rows.forEach((row, rowIndex) => {
    const values: string[] = []
    grid.push(values)
    let col = 0
    const cells = Array.from(row.children).filter(
      (child) => child.tagName === 'TH' || child.tagName === 'TD',
    )
    for (const cell of cells) {
      while (occupied.has(`${rowIndex}:${col}`)) {
        values[col] = ''
        col += 1
      }
      const colspan = spanValue(cell, 'colspan', MAX_TABLE_COLUMNS)
      const rowspan = spanValue(cell, 'rowspan', rows.length - rowIndex)
      values[col] = extractCellText(cell)
      for (let r = rowIndex; r < rowIndex + rowspan; r += 1) {
        for (let c = col; c < col + colspan; c += 1) {
          if (r === rowIndex && c === col) {
            continue
          }
          occupied.add(`${r}:${c}`)
          if (r === rowIndex) {
            values[c] = ''
          }
        }
      }
      col += colspan
    }
  })
  const maxColumns = Math.max(0, ...grid.map((row) => row.length), ...rows.map((_row, rowIndex) => {
    let last = 0
    occupied.forEach((key) => {
      const [r, c] = key.split(':').map(Number)
      if (r === rowIndex) {
        last = Math.max(last, c + 1)
      }
    })
    return last
  }))
  if (grid.length === 0 || maxColumns === 0) {
    return null
  }
  const usable = grid.map((row) => Array.from({ length: maxColumns }, (_, index) => row[index] ?? ''))
  return tableMatrixToMarkdown(usable)
}

export function tsvToMarkdown(text: string): string | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop()
  }
  if (lines.length === 0 || !lines.some((line) => line.includes('\t'))) {
    return null
  }
  const rows = lines.map((line) => line.split('\t'))
  const cols = Math.max(...rows.map((row) => row.length))
  if (rows.length < 2 && cols < 2) {
    return null
  }
  return tableMatrixToMarkdown(rows)
}
