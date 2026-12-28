// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { convertListMarkerInput, setupIrListShortcut } from './ir-list-shortcut'

function mount(innerHtml: string) {
  document.body.innerHTML =
    `<div id="editor"><div class="vditor-ir"><pre class="vditor-reset" contenteditable="true">${innerHtml}</pre></div></div>`
  const container = document.getElementById('editor') as HTMLElement
  const reset = container.querySelector('.vditor-reset') as HTMLElement
  return { container, reset }
}

function setCaret(node: Node, offset: number) {
  const range = document.createRange()
  range.setStart(node, offset)
  range.collapse(true)
  const selection = window.getSelection() as Selection
  selection.removeAllRanges()
  selection.addRange(range)
  return range
}

function currentRange(): Range {
  return (window.getSelection() as Selection).getRangeAt(0)
}

describe('ir list shortcut', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    window.getSelection()?.removeAllRanges()
  })

  it('converts_dash_space_paragraph_to_bullet_list_and_sets_caret_in_item', () => {
    const { reset } = mount('<p data-block="0">- </p>')
    const paragraph = reset.querySelector('p') as HTMLElement
    setCaret(paragraph.firstChild as Text, 2)

    expect(convertListMarkerInput(reset, currentRange())).toBe(true)

    const list = reset.querySelector('ul') as HTMLElement
    expect(list).not.toBeNull()
    expect(list.getAttribute('data-marker')).toBe('-')
    expect(list.getAttribute('data-block')).toBe('0')
    const item = list.querySelector('li') as HTMLElement
    expect(item).not.toBeNull()
    expect(item.textContent).toBe('')
    expect(currentRange().startContainer).toBe(item)
    expect(currentRange().startOffset).toBe(0)
    expect(reset.querySelector('p')).toBeNull()
  })

  it('sets ordered list start when the typed marker starts above one', () => {
    const { reset } = mount('<p data-block="0">2. </p>')
    const paragraph = reset.querySelector('p') as HTMLElement
    setCaret(paragraph.firstChild as Text, 3)

    expect(convertListMarkerInput(reset, currentRange())).toBe(true)

    const list = reset.querySelector('ol') as HTMLElement
    expect(list).not.toBeNull()
    expect(list.getAttribute('start')).toBe('2')
    expect(list.getAttribute('data-marker')).toBe('2.')
    expect(list.querySelector('li')?.getAttribute('data-marker')).toBe('2.')
  })

  it('sets ordered list start when converting a bullet item to a numbered list', () => {
    const { reset } = mount(
      '<ul data-tight="true" data-marker="-" data-block="0"><li data-marker="-">2. </li></ul>',
    )
    const item = reset.querySelector('li') as HTMLElement
    setCaret(item.firstChild as Text, 3)

    expect(convertListMarkerInput(reset, currentRange())).toBe(true)

    const list = reset.querySelector('ol') as HTMLElement
    expect(list).not.toBeNull()
    expect(list.getAttribute('start')).toBe('2')
    expect(list.getAttribute('data-marker')).toBe('2.')
  })

  it('omits ordered list start for the default marker one', () => {
    const { reset } = mount('<p data-block="0">1. </p>')
    const paragraph = reset.querySelector('p') as HTMLElement
    setCaret(paragraph.firstChild as Text, 3)

    expect(convertListMarkerInput(reset, currentRange())).toBe(true)
    expect(reset.querySelector('ol')?.hasAttribute('start')).toBe(false)
  })

  it('converts_ordered_star_and_plus_markers_preserving_marker', () => {
    for (const [text, tag, marker] of [
      ['1. ', 'OL', '1.'],
      ['3. ', 'OL', '3.'],
      ['* ', 'UL', '*'],
      ['+ ', 'UL', '+'],
    ] as const) {
      document.body.innerHTML = ''
      const { reset } = mount(`<p data-block="0">${text}</p>`)
      const paragraph = reset.querySelector('p') as HTMLElement
      setCaret(paragraph.firstChild as Text, text.length)

      expect(convertListMarkerInput(reset, currentRange())).toBe(true)
      const list = reset.querySelector(tag.toLowerCase()) as HTMLElement
      expect(list).not.toBeNull()
      expect(list.getAttribute('data-marker')).toBe(marker)
      expect(list.querySelector('li')?.getAttribute('data-marker')).toBe(marker)
    }
  })

  it('converts_ordered_marker_in_a_sole_nested_bullet_item_to_nested_ordered_list', () => {
    const { reset } = mount(
      '<ul data-tight="true" data-marker="-" data-block="0"><li data-marker="-">硬件层<ul data-tight="true" data-marker="-" data-block="0"><li data-marker="-" data-list-marker-hidden="true">1. </li></ul></li></ul>',
    )
    const nestedItem = reset.querySelector('ul ul li') as HTMLElement
    setCaret(nestedItem.firstChild as Text, 3)

    expect(convertListMarkerInput(reset, currentRange())).toBe(true)

    expect(reset.querySelector('ul ul')).toBeNull()
    const nestedOrdered = reset.querySelector('ul ol') as HTMLElement
    expect(nestedOrdered).not.toBeNull()
    expect(nestedOrdered.getAttribute('data-marker')).toBe('1.')
    expect(nestedOrdered.getAttribute('data-block')).toBe('0')
    const items = reset.querySelectorAll('li')
    expect(items.length).toBe(2)
    expect(items[1].textContent).toBe('')
    expect(items[1].getAttribute('data-marker')).toBe('1.')
    expect(items[1].hasAttribute('data-list-marker-hidden')).toBe(false)
    expect(currentRange().startContainer).toBe(items[1])
    expect(currentRange().startOffset).toBe(0)
  })

  it('splits_sibling_list_items_when_converting_marker_in_a_list_item', () => {
    const { reset } = mount(
      '<ul data-tight="true" data-marker="-" data-block="0"><li data-marker="-">甲</li><li data-marker="-">1. </li><li data-marker="-">乙</li></ul>',
    )
    const items = reset.querySelectorAll('li')
    setCaret(items[1].firstChild as Text, 3)

    expect(convertListMarkerInput(reset, currentRange())).toBe(true)

    const children = Array.from(reset.children)
    expect(children.map((child) => child.tagName)).toEqual(['UL', 'OL', 'UL'])
    expect(children[0].textContent).toBe('甲')
    expect(children[1].textContent).toBe('')
    expect(children[2].textContent).toBe('乙')
    expect(children[1].getAttribute('data-marker')).toBe('1.')
    expect(currentRange().startContainer).toBe(children[1].querySelector('li'))
  })

  it('ignores_non_matching_or_non_trailing_paragraphs', () => {
    const cases: Array<[string, number]> = [
      ['-', 1],
      ['-- ', 3],
      ['- item', 2],
      ['1.', 2],
      ['1.x ', 4],
      ['-  a', 2],
    ]
    for (const [text, offset] of cases) {
      document.body.innerHTML = ''
      const { reset } = mount(`<p data-block="0">${text}</p>`)
      const paragraph = reset.querySelector('p') as HTMLElement
      setCaret(paragraph.firstChild as Text, offset)
      expect(convertListMarkerInput(reset, currentRange())).toBe(false)
      expect(reset.querySelector('ul, ol')).toBeNull()
    }
  })

  it('consumes a bullet marker typed inside an existing bullet item', () => {
    const { reset } = mount(
      '<ul data-tight="true" data-marker="-" data-block="0"><li data-marker="-">- </li></ul>',
    )
    const item = reset.querySelector('li') as HTMLElement
    setCaret(item.firstChild as Text, 2)

    expect(convertListMarkerInput(reset, currentRange())).toBe(true)

    expect(reset.querySelectorAll('ul')).toHaveLength(1)
    expect(item.textContent).toBe('')
    expect(currentRange().startContainer).toBe(item)
    expect(currentRange().startOffset).toBe(0)
  })

  it('converts a bullet marker on a new line after a line break in a list item', () => {
    const { reset } = mount(
      '<ol data-tight="true" data-marker="1." data-block="0"><li data-marker="1.">公平锁/非公平锁：<br>- </li></ol>',
    )
    const item = reset.querySelector('li') as HTMLElement
    setCaret(item.lastChild as Text, 2)

    expect(convertListMarkerInput(reset, currentRange())).toBe(true)

    expect(item.firstChild?.textContent).toBe('公平锁/非公平锁：')
    const nestedList = item.querySelector('ul') as HTMLElement
    expect(nestedList).not.toBeNull()
    const nestedItem = nestedList.querySelector('li') as HTMLElement
    expect(currentRange().startContainer).toBe(nestedItem)
    expect(currentRange().startOffset).toBe(0)
  })

  it('converts an indented bullet marker on a new line in a list item', () => {
    const { reset } = mount(
      '<ol data-tight="true" data-marker="1." data-block="0"><li data-marker="1.">平台类加载器 / 扩展类加载器：\n    - </li></ol>',
    )
    const item = reset.querySelector('li') as HTMLElement
    const text = item.firstChild as Text
    setCaret(text, text.data.length)

    expect(convertListMarkerInput(reset, currentRange())).toBe(true)

    expect(item.firstChild?.textContent).toBe('平台类加载器 / 扩展类加载器：')
    const nestedList = item.querySelector('ul') as HTMLElement
    expect(nestedList).not.toBeNull()
    expect(nestedList.querySelector('li')?.getAttribute('data-marker')).toBe('-')
    expect(currentRange().startContainer).toBe(nestedList.querySelector('li'))
    expect(currentRange().startOffset).toBe(0)
  })

  it('converts an indented bullet marker with text on a new line in a list item', () => {
    const { reset } = mount(
      '<ol data-tight="true" data-marker="1." data-block="0"><li data-marker="1.">平台类加载器 / 扩展类加载器：\n    - 负责加载用户类路径上的类</li></ol>',
    )
    const item = reset.querySelector('li') as HTMLElement
    const text = item.firstChild as Text
    setCaret(text, text.data.length)

    expect(convertListMarkerInput(reset, currentRange())).toBe(true)

    expect(item.firstChild?.textContent).toBe('平台类加载器 / 扩展类加载器：')
    const nestedList = item.querySelector('ul') as HTMLElement
    expect(nestedList).not.toBeNull()
    const nestedItem = nestedList.querySelector('li') as HTMLElement
    expect(nestedItem.textContent).toBe('负责加载用户类路径上的类')
    expect(nestedItem.contains(currentRange().startContainer)).toBe(true)
  })

  it('converts a bullet marker on the last line of a paragraph', () => {
    const { reset } = mount('<p data-block="0">前文\n- </p>')
    const paragraph = reset.querySelector('p') as HTMLElement
    setCaret(paragraph.firstChild as Text, 5)

    expect(convertListMarkerInput(reset, currentRange())).toBe(true)

    expect(paragraph.textContent).toBe('前文')
    const list = reset.querySelector('ul') as HTMLElement
    expect(list).not.toBeNull()
    expect(currentRange().startContainer).toBe(list.querySelector('li'))
  })

  it('converts a marker paragraph inside a loose list item into a nested list', () => {
    const { reset } = mount(
      '<ol data-marker="1." data-block="0"><li data-marker="1.">' +
        '<p data-block="0">公平锁/非公平锁：</p><p data-block="0">- </p>' +
        '</li></ol>',
    )
    const markerParagraph = reset.querySelectorAll('p')[1] as HTMLElement
    setCaret(markerParagraph.firstChild as Text, 2)

    expect(convertListMarkerInput(reset, currentRange())).toBe(true)

    const item = reset.querySelector('li') as HTMLElement
    expect(item.querySelectorAll('p')).toHaveLength(1)
    const nestedList = item.querySelector('ul') as HTMLElement
    expect(nestedList).not.toBeNull()
    expect(currentRange().startContainer).toBe(nestedList.querySelector('li'))
  })

  it('listener_converts_marker_after_compositionend', () => {
    const { container, reset } = mount('<p data-block="0">- </p>')
    const cleanup = setupIrListShortcut(container)
    const paragraph = reset.querySelector('p') as HTMLElement
    setCaret(paragraph.firstChild as Text, 2)

    reset.dispatchEvent(new Event('compositionend', { bubbles: true }))

    expect(reset.querySelector('ul')).not.toBeNull()
    cleanup()
  })

  it('does_not_convert_when_caret_not_at_end', () => {
    const { reset } = mount('<p data-block="0">- </p>')
    const paragraph = reset.querySelector('p') as HTMLElement
    setCaret(paragraph.firstChild as Text, 1)
    expect(convertListMarkerInput(reset, currentRange())).toBe(false)
  })

  it('listener_converts_after_input_and_re_dispatches_input_once', () => {
    const { container, reset } = mount('<p data-block="0">- </p>')
    const cleanup = setupIrListShortcut(container)
    const onInput = vi.fn()
    reset.addEventListener('input', onInput)
    const paragraph = reset.querySelector('p') as HTMLElement
    setCaret(paragraph.firstChild as Text, 2)

    reset.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ' ' }))

    expect(reset.querySelector('ul')).not.toBeNull()
    expect(onInput).toHaveBeenCalledTimes(2)
    expect(cleanup).toBeTypeOf('function')
  })

  it('listener_ignores_composing_input_and_non_list_content', () => {
    const { container, reset } = mount('<p data-block="0">- </p>')
    const cleanup = setupIrListShortcut(container)
    const paragraph = reset.querySelector('p') as HTMLElement
    setCaret(paragraph.firstChild as Text, 2)

    reset.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }))
    expect(reset.querySelector('ul')).toBeNull()

    cleanup()
    reset.dispatchEvent(new InputEvent('input', { bubbles: true }))
    expect(reset.querySelector('ul')).toBeNull()
  })
})
