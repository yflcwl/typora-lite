// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { extractHeadings, renderOutline, type HeadingItem } from './outline'

describe('extractHeadings', () => {
  it('extracts_atx_headings_with_levels_and_index', () => {
    const markdown = [
      '# 一级标题',
      '',
      '正文段落',
      '## 二级 标题 ##',
      '#### 四级',
      '### 三级 #',
      '#没有空格',
    ].join('\n')

    expect(extractHeadings(markdown)).toEqual([
      { level: 1, text: '一级标题', index: 0 },
      { level: 2, text: '二级 标题', index: 1 },
      { level: 4, text: '四级', index: 2 },
      { level: 3, text: '三级', index: 3 },
    ])
  })

  it('ignores_headings_inside_fenced_code_blocks', () => {
    const markdown = [
      '```md',
      '# 代码里的标题',
      '```',
      '## 正常标题',
      '~~~',
      '## 也忽略',
      '~~~',
      '### 结束标题',
    ].join('\n')

    expect(extractHeadings(markdown)).toEqual([
      { level: 2, text: '正常标题', index: 0 },
      { level: 3, text: '结束标题', index: 1 },
    ])
  })

  it('returns_empty_for_no_headings', () => {
    expect(extractHeadings('')).toEqual([])
    expect(extractHeadings('普通段落\n\n- 列表项')).toEqual([])
  })
})

describe('renderOutline', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="outline"></div>'
  })

  it('render_outline_renders_empty_and_clickable_items', () => {
    const container = document.getElementById('outline') as HTMLElement
    const onSelect = vi.fn<(heading: HeadingItem) => void>()

    renderOutline(container, [], onSelect)
    expect(container.textContent).toBe('')
    expect(container.children.length).toBe(0)

    const headings: HeadingItem[] = [
      { level: 1, text: '标题一', index: 0 },
      { level: 2, text: '<script>alert(1)</script>', index: 1 },
      { level: 3, text: '标题三', index: 2 },
    ]
    renderOutline(container, headings, onSelect)

    const items = container.querySelectorAll<HTMLButtonElement>('.outline-item')
    expect(items.length).toBe(3)
    expect(items[0].classList.contains('outline-level-1')).toBe(true)
    expect(items[1].classList.contains('outline-level-2')).toBe(true)
    expect(items[2].classList.contains('outline-level-3')).toBe(true)
    expect(container.querySelector('script')).toBeNull()
    expect(items[1].textContent).toContain('<script>alert(1)</script>')

    items[1].click()
    expect(onSelect).toHaveBeenCalledWith(headings[1])
  })
})
