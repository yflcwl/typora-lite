// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  buildEmptyTableMarkdown,
  escapeTableCell,
  htmlTableToMarkdown,
  tableMatrixToMarkdown,
  tsvToMarkdown,
} from './table-utils'

describe('table utils', () => {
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

  it('keeps_rows_fully_covered_by_rowspan_and_limits_abnormal_spans', () => {
    const html = `<table>
      <tr><th>H</th></tr>
      <tr><td rowspan="2">A</td></tr>
      <tr></tr>
    </table>`
    expect(htmlTableToMarkdown(html)).toBe('| H |\n| --- |\n| A |\n|  |')

    const huge = htmlTableToMarkdown('<table><tr><td colspan="999999">x</td></tr></table>')
    expect(huge).not.toBeNull()
    expect(huge!.split('\n')[0].split('|').length - 2).toBe(200)
  })

  it('converts_html_cell_line_breaks_to_br', () => {
    const html = `<table>
      <tr><th>H</th></tr>
      <tr><td>a<br>b</td></tr>
      <tr><td><p>c</p><p>d</p></td></tr>
    </table>`
    expect(htmlTableToMarkdown(html)).toBe(
      '| H |\n| --- |\n| a<br>b |\n| c<br>d |',
    )
  })

  it('converts_tsv_to_markdown_and_ignores_plain_text', () => {
    expect(tsvToMarkdown('A\tB\n1\t2\n')).toBe(
      '| A | B |\n| --- | --- |\n| 1 | 2 |',
    )
    expect(tsvToMarkdown('hello world')).toBeNull()
    expect(tsvToMarkdown('a|b\tc')).toBe('| a\\|b | c |\n| --- | --- |')
  })
})
