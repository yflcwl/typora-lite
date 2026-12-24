// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { handleIrBlockKeydown, setupIrBlockEditing } from './ir-block-editing'

const HEADING_HTML =
  '<h1 data-block="0" class="vditor-ir__node vditor-ir__node--expand" data-marker="#">' +
  '<span class="vditor-ir__marker vditor-ir__marker--heading" data-type="heading-marker"># </span>' +
  'ReAct、Plan-and-Execute</h1>'

function mountIr(innerHtml: string) {
  document.body.innerHTML =
    `<div id="editor"><div class="vditor-ir"><pre class="vditor-reset" contenteditable="true">${innerHtml}</pre></div></div>`
  const container = document.getElementById('editor') as HTMLElement
  const reset = container.querySelector('.vditor-reset') as HTMLElement
  const cleanup = setupIrBlockEditing(container)
  const onInput = vi.fn()
  reset.addEventListener('input', onInput)
  return { container, reset, cleanup, onInput }
}

function setCaret(node: Node, offset: number): void {
  const range = document.createRange()
  range.setStart(node, offset)
  range.collapse(true)
  const selection = window.getSelection() as Selection
  selection.removeAllRanges()
  selection.addRange(range)
}

function selectRange(node: Node, start: number, end: number): void {
  const range = document.createRange()
  range.setStart(node, start)
  range.setEnd(node, end)
  const selection = window.getSelection() as Selection
  selection.removeAllRanges()
  selection.addRange(range)
}

function mountCodeBlock(text: string) {
  const mounted = mountIr(
    '<div class="vditor-ir__node" data-type="code-block">' +
      '<pre class="vditor-ir__marker--pre"><code>' +
      text +
      '</code></pre></div>',
  )
  const code = mounted.reset.querySelector(
    'pre.vditor-ir__marker--pre > code',
  ) as HTMLElement
  return { ...mounted, code }
}

function pressKey(target: EventTarget, key: string, modifiers: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...modifiers,
  })
  target.dispatchEvent(event)
  return event
}

function headingMarker(reset: HTMLElement): Text {
  const marker = reset.querySelector('.vditor-ir__marker--heading') as HTMLElement
  return marker.firstChild as Text
}

describe('ir block editing', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    window.getSelection()?.removeAllRanges()
  })

  it('keeps heading when backspace deletes an empty paragraph above it', () => {
    const { reset, onInput } = mountIr(`<p data-block="0"></p>${HEADING_HTML}`)
    setCaret(headingMarker(reset), 0)

    const event = pressKey(reset, 'Backspace')

    expect(event.defaultPrevented).toBe(true)
    expect(reset.querySelector('p')).toBeNull()
    const heading = reset.querySelector('h1') as HTMLElement
    expect(heading).not.toBeNull()
    expect(heading.textContent).toContain('ReAct、Plan-and-Execute')
    expect(onInput).toHaveBeenCalledTimes(1)
    expect((onInput.mock.calls[0][0] as InputEvent).inputType).toBe('deleteContentBackward')
  })

  it('keeps heading when delete removes an empty paragraph above it', () => {
    const { reset, onInput } = mountIr(`<p data-block="0"><br></p>${HEADING_HTML}`)
    setCaret(reset.querySelector('p') as HTMLElement, 0)

    const event = pressKey(reset, 'Delete')

    expect(event.defaultPrevented).toBe(true)
    expect(reset.querySelector('p')).toBeNull()
    expect(reset.querySelector('h1')?.textContent).toContain('ReAct、Plan-and-Execute')
    expect(onInput).toHaveBeenCalledTimes(1)
    expect((onInput.mock.calls[0][0] as InputEvent).inputType).toBe('deleteContentForward')
  })

  it('removes a leading empty paragraph with delete or backspace', () => {
    const { reset, onInput } = mountIr(`<p data-block="0"><br></p>${HEADING_HTML}`)
    setCaret(reset.querySelector('p') as HTMLElement, 0)

    const event = pressKey(reset, 'Backspace')

    expect(event.defaultPrevented).toBe(true)
    expect(reset.querySelector('p')).toBeNull()
    expect(reset.querySelector('h1')).not.toBeNull()
    expect(onInput).toHaveBeenCalledTimes(1)
  })

  it('removes an empty paragraph between paragraphs and moves caret', () => {
    const { reset } = mountIr(
      '<p data-block="0">前</p><p data-block="0"></p><p data-block="0">后</p>',
    )
    setCaret(reset.querySelectorAll('p')[1], 0)

    pressKey(reset, 'Backspace')

    const paragraphs = reset.querySelectorAll('p')
    expect(paragraphs.length).toBe(2)
    expect(paragraphs[0].textContent).toBe('前')
    expect(paragraphs[1].textContent).toBe('后')
    const selection = window.getSelection() as Selection
    expect(selection.anchorNode?.textContent).toBe('前')
    expect(selection.anchorOffset).toBe(1)

    document.body.innerHTML = ''
    const second = mountIr(
      '<p data-block="0">前</p><p data-block="0"></p><p data-block="0">后</p>',
    )
    setCaret(second.reset.querySelectorAll('p')[1], 0)
    pressKey(second.reset, 'Delete')
    const secondParagraphs = second.reset.querySelectorAll('p')
    expect(secondParagraphs.length).toBe(2)
    const selectionAfterDelete = window.getSelection() as Selection
    expect(selectionAfterDelete.anchorNode?.textContent).toBe('后')
    expect(selectionAfterDelete.anchorOffset).toBe(0)
  })

  it('removes an empty leading heading with backspace or delete', () => {
    const emptyHeading =
      '<h1 data-block="0" class="vditor-ir__node vditor-ir__node--expand" data-marker="#">' +
      '<span class="vditor-ir__marker vditor-ir__marker--heading" data-type="heading-marker"># </span></h1>'
    const headingWithText =
      '<h1 data-block="0" class="vditor-ir__node" data-marker="#">' +
      '<span class="vditor-ir__marker vditor-ir__marker--heading" data-type="heading-marker"># </span>' +
      '标题</h1>'

    let env = mountIr(`${emptyHeading}${headingWithText}`)
    setCaret(env.reset.querySelector('h1') as HTMLElement, 0)
    let event = pressKey(env.reset, 'Backspace')
    expect(event.defaultPrevented).toBe(true)
    expect(env.reset.querySelectorAll('h1').length).toBe(1)
    expect(env.reset.querySelector('h1')?.textContent).toContain('标题')
    expect(env.onInput).toHaveBeenCalledTimes(1)
    let selection = window.getSelection() as Selection
    expect(selection.anchorNode?.parentElement?.closest('h1')).toBe(env.reset.querySelector('h1'))

    document.body.innerHTML = ''
    env = mountIr(`${emptyHeading}${headingWithText}`)
    setCaret(env.reset.querySelector('h1') as HTMLElement, 0)
    event = pressKey(env.reset, 'Delete')
    expect(event.defaultPrevented).toBe(true)
    expect(env.reset.querySelectorAll('h1').length).toBe(1)
    expect(env.reset.querySelector('h1')?.textContent).toContain('标题')
    selection = window.getSelection() as Selection
    expect(selection.anchorNode?.parentElement?.closest('h1')).toBe(env.reset.querySelector('h1'))
  })

  it('removes an empty heading between blocks and converts a sole empty heading', () => {
    const emptyHeading =
      '<h1 data-block="0" class="vditor-ir__node" data-marker="#">' +
      '<span class="vditor-ir__marker vditor-ir__marker--heading" data-type="heading-marker"># </span></h1>'
    let env = mountIr(`<p data-block="0">前</p>${emptyHeading}<p data-block="0">后</p>`)
    setCaret(env.reset.querySelector('h1') as HTMLElement, 0)
    pressKey(env.reset, 'Backspace')
    expect(env.reset.querySelector('h1')).toBeNull()
    expect(env.reset.querySelectorAll('p').length).toBe(2)
    let selection = window.getSelection() as Selection
    expect(selection.anchorNode?.textContent).toBe('前')
    expect(selection.anchorOffset).toBe(1)

    document.body.innerHTML = ''
    env = mountIr(`<p data-block="0">前</p>${emptyHeading}<p data-block="0">后</p>`)
    setCaret(env.reset.querySelector('h1') as HTMLElement, 0)
    pressKey(env.reset, 'Delete')
    expect(env.reset.querySelector('h1')).toBeNull()
    selection = window.getSelection() as Selection
    expect(selection.anchorNode?.textContent).toBe('后')
    expect(selection.anchorOffset).toBe(0)

    document.body.innerHTML = ''
    env = mountIr(emptyHeading)
    setCaret(env.reset.querySelector('h1') as HTMLElement, 0)
    pressKey(env.reset, 'Backspace')
    expect(env.reset.querySelector('h1')).toBeNull()
    expect(env.reset.querySelectorAll('p').length).toBe(1)
    selection = window.getSelection() as Selection
    expect(selection.anchorNode).toBe(env.reset.querySelector('p'))
  })

  it('exits an empty list item into a paragraph after the list on enter', () => {
    const { reset, onInput } = mountIr(
      '<p data-block="0">前</p><ul data-tight="true" data-marker="-" data-block="0"><li data-marker="-">甲</li><li data-marker="-"></li></ul>',
    )
    const items = reset.querySelectorAll('li')
    setCaret(items[1], 0)

    const event = pressKey(reset, 'Enter')

    expect(event.defaultPrevented).toBe(true)
    expect(reset.querySelectorAll('li').length).toBe(1)
    const children = Array.from(reset.children)
    expect(children.map((child) => child.tagName)).toEqual(['P', 'UL', 'P'])
    expect(children[2].getAttribute('data-block')).toBe('0')
    const selection = window.getSelection() as Selection
    expect(selection.anchorNode).toBe(children[2])
    expect(onInput).not.toHaveBeenCalled()
  })

  it('replaces a sole empty list item with an empty paragraph on enter', () => {
    const { reset } = mountIr(
      '<p data-block="0">前</p><ul data-tight="true" data-marker="-" data-block="0"><li data-marker="-"></li></ul>',
    )
    setCaret(reset.querySelector('li') as HTMLElement, 0)

    const event = pressKey(reset, 'Enter')

    expect(event.defaultPrevented).toBe(true)
    expect(reset.querySelector('ul')).toBeNull()
    const children = Array.from(reset.children)
    expect(children.map((child) => child.tagName)).toEqual(['P', 'P'])
    expect((window.getSelection() as Selection).anchorNode).toBe(children[1])
  })

  it('moves tab caret from an empty loose list paragraph to the list item start', () => {
    const { reset } = mountIr(
      '<ol data-marker="2." data-block="0"><li data-marker="2."><p data-block="0">硬件层</p></li><li data-marker="3."><p data-block="0"></p></li></ol>',
    )
    const item = reset.querySelector('ol > li:last-child') as HTMLElement
    const paragraph = item.querySelector('p') as HTMLElement
    setCaret(paragraph, 0)

    const event = pressKey(reset, 'Tab')

    expect(event.defaultPrevented).toBe(false)
    const selection = window.getSelection() as Selection
    expect(selection.anchorNode).toBe(item)
    expect(selection.anchorOffset).toBe(0)
  })

  it('keeps the text caret for tab at the start of a normal loose list paragraph', () => {
    const { reset } = mountIr(
      '<ol data-marker="1." data-block="0"><li data-marker="1."><p data-block="0">JVM 层</p></li><li data-marker="2."><p data-block="0">硬件层</p></li></ol>',
    )
    const text = reset.querySelectorAll('ol > li p')[1].firstChild as Text
    setCaret(text, 0)

    pressKey(reset, 'Tab')

    const selection = window.getSelection() as Selection
    expect(selection.anchorNode).toBe(text)
    expect(selection.anchorOffset).toBe(0)
  })

  it('indents every selected line in a code block on tab', () => {
    const { reset, code, onInput } = mountCodeBlock('first\n  second\nthird')
    selectRange(code.firstChild as Text, 0, 'first\n  second'.length)

    const event = pressKey(reset, 'Tab')

    expect(event.defaultPrevented).toBe(true)
    expect(code.textContent).toBe('    first\n      second\nthird')
    const selection = window.getSelection() as Selection
    expect(selection.anchorNode).toBe(code.firstChild)
    expect(selection.anchorOffset).toBe(4)
    expect(selection.focusNode).toBe(code.firstChild)
    expect(selection.focusOffset).toBe('first\n  second'.length + 8)
    expect(onInput).toHaveBeenCalledTimes(1)
  })

  it('does not indent the line after a selection that ends at its start', () => {
    const { reset, code } = mountCodeBlock('first\nsecond\nthird')
    selectRange(code.firstChild as Text, 0, 'first\n'.length)

    const event = pressKey(reset, 'Tab')

    expect(event.defaultPrevented).toBe(true)
    expect(code.textContent).toBe('    first\nsecond\nthird')
    const selection = window.getSelection() as Selection
    expect(selection.anchorOffset).toBe(4)
    expect(selection.focusOffset).toBe('first\n'.length + 4)
  })

  it('indents the first line of a code block inside a list item on collapsed tab', () => {
    const { reset, onInput } = mountIr(
      '<ol data-tight="true" data-marker="1." data-block="0"><li data-marker="1.">' +
        '<p data-block="0">步骤</p>' +
        '<div class="vditor-ir__node" data-type="code-block">' +
        '<pre class="vditor-ir__marker--pre"><code>// comment\nline2</code></pre>' +
        '</div></li></ol>',
    )
    const code = reset.querySelector(
      'pre.vditor-ir__marker--pre > code',
    ) as HTMLElement
    setCaret(code.firstChild as Text, 0)

    const event = pressKey(reset, 'Tab')

    expect(event.defaultPrevented).toBe(true)
    expect(code.textContent).toBe('    // comment\nline2')
    const selection = window.getSelection() as Selection
    expect(selection.anchorNode).toBe(code.firstChild)
    expect(selection.anchorOffset).toBe(4)
    expect(onInput).toHaveBeenCalledTimes(1)
  })

  it('does not intercept tab on code block language info', () => {
    const { reset } = mountIr(
      '<div class="vditor-ir__node" data-type="code-block">' +
        '<span class="vditor-ir__marker vditor-ir__marker--info" data-type="code-block-info">java</span>' +
        '<pre class="vditor-ir__marker--pre"><code>first</code></pre>' +
        '</div>',
    )
    const info = reset.querySelector('.vditor-ir__marker--info') as HTMLElement
    setCaret(info.firstChild as Text, 4)

    const event = pressKey(reset, 'Tab')

    expect(event.defaultPrevented).toBe(false)
  })

  it('indents at a collapsed caret inside a code block on tab', () => {
    const { reset, code, onInput } = mountCodeBlock('first\n  second')
    setCaret(code.firstChild as Text, 3)

    const event = pressKey(reset, 'Tab')

    expect(event.defaultPrevented).toBe(true)
    expect(code.textContent).toBe('fir    st\n  second')
    const selection = window.getSelection() as Selection
    expect(selection.anchorOffset).toBe(7)
    expect(onInput).toHaveBeenCalledTimes(1)
  })

  it('outdents every selected line in a code block on shift+tab', () => {
    const { reset, code, onInput } = mountCodeBlock(
      '    first\n      second\nthird',
    )
    const selectedText = '    first\n      second'
    selectRange(code.firstChild as Text, 0, selectedText.length)

    const event = pressKey(reset, 'Tab', { shiftKey: true })

    expect(event.defaultPrevented).toBe(true)
    expect(code.textContent).toBe('first\n  second\nthird')
    const selection = window.getSelection() as Selection
    expect(selection.anchorNode).toBe(code.firstChild)
    expect(selection.anchorOffset).toBe(0)
    expect(selection.focusNode).toBe(code.firstChild)
    expect(selection.focusOffset).toBe('first\n  second'.length)
    expect(onInput).toHaveBeenCalledTimes(1)
  })

  it('outdents the first line of a code block inside a list item on collapsed shift+tab', () => {
    const { reset, onInput } = mountIr(
      '<ol data-tight="true" data-marker="1." data-block="0"><li data-marker="1.">' +
        '<p data-block="0">步骤</p>' +
        '<div class="vditor-ir__node" data-type="code-block">' +
        '<pre class="vditor-ir__marker--pre"><code>    // comment\nline2</code></pre>' +
        '</div></li></ol>',
    )
    const code = reset.querySelector(
      'pre.vditor-ir__marker--pre > code',
    ) as HTMLElement
    setCaret(code.firstChild as Text, 0)

    const event = pressKey(reset, 'Tab', { shiftKey: true })

    expect(event.defaultPrevented).toBe(true)
    expect(code.textContent).toBe('// comment\nline2')
    const selection = window.getSelection() as Selection
    expect(selection.anchorNode).toBe(code.firstChild)
    expect(selection.anchorOffset).toBe(0)
    expect(onInput).toHaveBeenCalledTimes(1)
  })

  it('inserts an empty paragraph above a first-line code block on arrow up', () => {
    const { reset, code, onInput } = mountCodeBlock('// comment\nline2')
    setCaret(code.firstChild as Text, 3)

    const event = pressKey(reset, 'ArrowUp')

    expect(event.defaultPrevented).toBe(true)
    const first = reset.firstElementChild as HTMLElement
    expect(first.tagName).toBe('P')
    expect(first.getAttribute('data-block')).toBe('0')
    expect(first.nextElementSibling?.getAttribute('data-type')).toBe('code-block')
    expect(code.textContent).toBe('// comment\nline2')
    const selection = window.getSelection() as Selection
    expect(first.contains(selection.anchorNode)).toBe(true)
    expect(onInput).toHaveBeenCalledTimes(1)
  })

  it('does not insert a paragraph on arrow up from later code lines', () => {
    const { reset, code, onInput } = mountCodeBlock('// comment\nline2')
    setCaret(code.firstChild as Text, 12)

    const event = pressKey(reset, 'ArrowUp')

    expect(event.defaultPrevented).toBe(false)
    expect(reset.firstElementChild?.getAttribute('data-type')).toBe('code-block')
    expect(code.textContent).toBe('// comment\nline2')
    expect(onInput).not.toHaveBeenCalled()
  })

  it('removes an empty paragraph after a list ending with a code block on backspace', () => {
    const { reset, onInput } = mountIr(
      '<ol start="3" data-marker="3." data-block="0"><li data-marker="3.">' +
        '<p data-block="0">修饰代码块</p>' +
        '<div class="vditor-ir__node" data-type="code-block">' +
        '<pre class="vditor-ir__marker--pre"><code>synchronized(this) {\n    //业务代码\n}\n</code></pre>' +
        '</div></li></ol>' +
        '<p data-block="0"><br></p>' +
        '<h2 data-block="0" class="vditor-ir__node" data-marker="#">' +
        '<span class="vditor-ir__marker vditor-ir__marker--heading" data-type="heading-marker">## </span>实例锁</h2>',
    )
    const empty = reset.querySelector(':scope > p') as HTMLElement
    const code = reset.querySelector(
      'pre.vditor-ir__marker--pre > code',
    ) as HTMLElement
    setCaret(empty, 0)

    const event = pressKey(reset, 'Backspace')

    expect(event.defaultPrevented).toBe(true)
    expect(reset.querySelector(':scope > p')).toBeNull()
    expect(reset.children.length).toBe(2)
    const selection = window.getSelection() as Selection
    expect(selection.anchorNode).toBe(code.firstChild)
    expect(selection.anchorOffset).toBe(
      (code.textContent ?? '').length - 1,
    )
    expect(onInput).toHaveBeenCalledTimes(1)
  })

  it('removes an empty paragraph after a code block inside a list item on backspace', () => {
    const { reset, onInput } = mountIr(
      '<ol start="3" data-marker="3." data-block="0"><li data-marker="3.">' +
        '<p data-block="0">修饰代码块</p>' +
        '<div class="vditor-ir__node" data-type="code-block">' +
        '<pre class="vditor-ir__marker--pre"><code>synchronized(this) {\n    //业务代码\n}\n</code></pre>' +
        '</div>' +
        '<p data-block="0"></p>' +
        '</li></ol>',
    )
    const item = reset.querySelector('li') as HTMLElement
    const empty = item.querySelector(':scope > p:last-child') as HTMLElement
    const code = reset.querySelector(
      'pre.vditor-ir__marker--pre > code',
    ) as HTMLElement
    setCaret(empty, 0)

    const event = pressKey(reset, 'Backspace')

    expect(event.defaultPrevented).toBe(true)
    expect(item.querySelector(':scope > p:last-child')).toBeNull()
    const selection = window.getSelection() as Selection
    expect(selection.anchorNode).toBe(code.firstChild)
    expect(selection.anchorOffset).toBe(
      (code.textContent ?? '').length - 1,
    )
    expect(onInput).toHaveBeenCalledTimes(1)
  })

  it('keeps unindented code lines unchanged on shift+tab', () => {
    const { reset, code, onInput } = mountCodeBlock('first\nsecond')
    selectRange(code.firstChild as Text, 0, 'first\nsecond'.length)

    const event = pressKey(reset, 'Tab', { shiftKey: true })

    expect(event.defaultPrevented).toBe(true)
    expect(code.textContent).toBe('first\nsecond')
    expect(onInput).not.toHaveBeenCalled()
  })

  it('removes an empty top-level list item on backspace and moves caret to the next item', () => {
    const { reset, onInput } = mountIr(
      '<ol data-tight="true" data-marker="1." data-block="0"><li data-marker="1."></li><li data-marker="2.">JVM 层</li><li data-marker="3.">硬件层</li></ol>',
    )
    setCaret(reset.querySelector('ol > li') as HTMLElement, 0)

    const event = pressKey(reset, 'Backspace')

    expect(event.defaultPrevented).toBe(true)
    const items = reset.querySelectorAll('ol > li')
    expect(items.length).toBe(2)
    expect(items[0].textContent).toBe('JVM 层')
    expect(items[1].textContent).toBe('硬件层')
    const selection = window.getSelection() as Selection
    expect(items[0].contains(selection.anchorNode)).toBe(true)
    expect(onInput).toHaveBeenCalledTimes(1)
  })

  it('removes an empty paragraph before a non-empty list on backspace or delete', () => {
    for (const key of ['Backspace', 'Delete']) {
      document.body.innerHTML = ''
      const { reset, onInput } = mountIr(
        '<p data-block="0"><br></p><ol data-tight="true" data-marker="1." data-block="0"><li data-marker="1.">JVM 层</li><li data-marker="2.">硬件层</li></ol>',
      )
      setCaret(reset.querySelector('p') as HTMLElement, 0)

      const event = pressKey(reset, key)

      expect(event.defaultPrevented).toBe(true)
      expect(reset.querySelector('p')).toBeNull()
      const items = reset.querySelectorAll('ol > li')
      expect(items.length).toBe(2)
      expect(items[0].textContent).toBe('JVM 层')
      expect(items[1].textContent).toBe('硬件层')
      const selection = window.getSelection() as Selection
      expect(items[0].contains(selection.anchorNode)).toBe(true)
      expect(onInput).toHaveBeenCalledTimes(1)
    }
  })

  it('removes an empty continuation paragraph inside a list item with delete', () => {
    const { reset, onInput } = mountIr(
      '<ol data-marker="1." data-block="0"><li data-marker="1."><p data-block="0">JVM 层</p><p data-block="0"><br></p></li><li data-marker="2."><p data-block="0">硬件层</p></li></ol>',
    )
    const paragraphs = reset.querySelectorAll('ol > li:first-child > p')
    setCaret(paragraphs[1], 0)

    const event = pressKey(reset, 'Delete')

    expect(event.defaultPrevented).toBe(true)
    expect(reset.querySelectorAll('ol > li:first-child > p').length).toBe(1)
    expect(reset.querySelector('ol > li:first-child')?.textContent).toBe('JVM 层')
    const selection = window.getSelection() as Selection
    expect(paragraphs[0].contains(selection.anchorNode)).toBe(true)
    expect(onInput).toHaveBeenCalledTimes(1)
  })

  it('converts a sole nested empty list item into an unnumbered paragraph on backspace', () => {
    const { reset, onInput } = mountIr(
      '<ul data-tight="true" data-marker="-" data-block="0"><li data-marker="-">硬件层<ul data-tight="true" data-marker="-" data-block="0"><li data-marker="-"></li></ul></li></ul>',
    )
    const nestedItem = reset.querySelector('ul ul li') as HTMLElement
    setCaret(nestedItem, 0)

    const event = pressKey(reset, 'Backspace')

    expect(event.defaultPrevented).toBe(true)
    expect(reset.querySelector('ul ul')).toBeNull()
    const list = reset.querySelector('ul') as HTMLElement
    expect(list.hasAttribute('data-tight')).toBe(false)
    const outerItem = list.querySelector(':scope > li') as HTMLElement
    const paragraphs = outerItem.querySelectorAll(':scope > p')
    expect(paragraphs.length).toBe(2)
    expect(paragraphs[0].textContent).toBe('硬件层')
    expect(reset.querySelectorAll('li').length).toBe(1)
    const selection = window.getSelection() as Selection
    expect(selection.anchorNode).toBe(paragraphs[1])
    expect(selection.anchorOffset).toBe(0)
    expect(onInput).toHaveBeenCalledTimes(1)
    expect((onInput.mock.calls[0][0] as InputEvent).inputType).toBe('deleteContentBackward')
  })

  it('turns a nested empty list item with siblings into a paragraph and removes it on second backspace', () => {
    const { reset, onInput } = mountIr(
      '<ul data-tight="true" data-marker="-" data-block="0"><li data-marker="-">甲<ul data-tight="true" data-marker="-" data-block="0"><li data-marker="-">子项</li><li data-marker="-"></li></ul></li></ul>',
    )
    setCaret(reset.querySelector('ul ul li:last-child') as HTMLElement, 0)

    const first = pressKey(reset, 'Backspace')
    expect(first.defaultPrevented).toBe(true)
    expect(reset.querySelectorAll('li').length).toBe(2)
    expect(reset.querySelector('ul ul')).not.toBeNull()
    const outerItem = reset.querySelector('ul > li') as HTMLElement
    const paragraphs = outerItem.querySelectorAll(':scope > p')
    expect(paragraphs.length).toBe(2)
    expect(paragraphs[0].textContent).toBe('甲')
    const selection = window.getSelection() as Selection
    expect(selection.anchorNode).toBe(paragraphs[1])
    expect(onInput).toHaveBeenCalledTimes(1)

    const second = pressKey(reset, 'Backspace')
    expect(second.defaultPrevented).toBe(true)
    expect(reset.querySelectorAll('li').length).toBe(2)
    const previous = reset.querySelector('ul ul li') as HTMLElement
    const selectionAfter = window.getSelection() as Selection
    expect(previous.contains(selectionAfter.anchorNode)).toBe(true)
    expect(onInput).toHaveBeenCalledTimes(2)
  })

  it('exits a last nested empty list item into a paragraph on enter', () => {
    const { reset, onInput } = mountIr(
      '<ul data-tight="true" data-marker="-" data-block="0"><li data-marker="-">甲<ul data-tight="true" data-marker="-" data-block="0"><li data-marker="-">子项</li><li data-marker="-"></li></ul></li></ul>',
    )
    setCaret(reset.querySelector('ul ul li:last-child') as HTMLElement, 0)

    const event = pressKey(reset, 'Enter')

    expect(event.defaultPrevented).toBe(true)
    expect(reset.querySelectorAll('li').length).toBe(2)
    expect(reset.querySelector('li p')).toBeNull()
    const children = Array.from(reset.children)
    expect(children.map((child) => child.tagName)).toEqual(['UL', 'P'])
    const selection = window.getSelection() as Selection
    expect(selection.anchorNode).toBe(children[1])
    expect(onInput).not.toHaveBeenCalled()
  })

  it('removes an empty paragraph after a non-empty list and keeps caret in last item', () => {
    const { reset, onInput } = mountIr(
      '<ul data-tight="true" data-marker="-" data-block="0"><li data-marker="-">甲</li></ul><p data-block="0"></p>',
    )
    setCaret(reset.querySelector('p') as HTMLElement, 0)

    const event = pressKey(reset, 'Backspace')

    expect(event.defaultPrevented).toBe(true)
    expect(reset.querySelector('p')).toBeNull()
    const list = reset.querySelector('ul') as HTMLElement
    expect(list).not.toBeNull()
    const item = list.querySelector('li') as HTMLElement
    const selection = window.getSelection() as Selection
    expect(selection.anchorNode).toBe(item)
    expect(selection.anchorOffset).toBe(item.childNodes.length)
    expect(onInput).toHaveBeenCalledTimes(1)
  })

  it('removes an empty paragraph and the empty list before it on backspace', () => {
    const { reset, onInput } = mountIr(
      '<p data-block="0">前</p><ul data-tight="true" data-marker="-" data-block="0"><li data-marker="-"></li></ul><p data-block="0"></p><p data-block="0">后</p>',
    )
    setCaret(reset.querySelectorAll('p')[1], 0)

    const event = pressKey(reset, 'Backspace')

    expect(event.defaultPrevented).toBe(true)
    expect(reset.querySelector('ul')).toBeNull()
    expect(reset.querySelectorAll('p').length).toBe(2)
    const selection = window.getSelection() as Selection
    expect(selection.anchorNode?.textContent).toBe('前')
    expect(selection.anchorOffset).toBe(1)
    expect(onInput).toHaveBeenCalledTimes(1)
  })

  it('inserts a paragraph instead of another heading on enter at heading start', () => {
    const { reset, onInput } = mountIr(HEADING_HTML)
    setCaret(headingMarker(reset), 0)

    const event = pressKey(reset, 'Enter')

    expect(event.defaultPrevented).toBe(true)
    const children = Array.from(reset.children)
    expect(children.length).toBe(2)
    expect(children[0].tagName).toBe('P')
    expect(children[0].getAttribute('data-block')).toBe('0')
    expect(children[1].tagName).toBe('H1')
    expect(children[1].textContent).toContain('ReAct、Plan-and-Execute')
    expect(onInput).not.toHaveBeenCalled()
    const selection = window.getSelection() as Selection
    expect(selection.anchorNode).toBe(children[0])
    expect(selection.anchorOffset).toBe(0)
  })

  it('inserts a paragraph on enter at heading content start after the marker', () => {
    const { reset } = mountIr(HEADING_HTML)
    const heading = reset.querySelector('h1') as HTMLElement
    const contentText = Array.from(heading.childNodes).find(
      (node) => node.nodeType === Node.TEXT_NODE,
    ) as Text
    setCaret(contentText, 0)

    const event = pressKey(reset, 'Enter')

    expect(event.defaultPrevented).toBe(true)
    expect(reset.children.length).toBe(2)
    expect(reset.children[0].tagName).toBe('P')
    expect(reset.children[1].tagName).toBe('H1')
  })

  it('does not intercept normal backspace or enter away from heading start', () => {
    const { reset, onInput } = mountIr(`<p data-block="0">上一行</p>${HEADING_HTML}`)
    setCaret(headingMarker(reset), 0)

    const backspaceEvent = pressKey(reset, 'Backspace')
    expect(backspaceEvent.defaultPrevented).toBe(false)
    expect(reset.querySelector('p')).not.toBeNull()
    expect(onInput).not.toHaveBeenCalled()

    const heading = reset.querySelector('h1') as HTMLElement
    const contentText = Array.from(heading.childNodes).find(
      (node) => node.nodeType === Node.TEXT_NODE,
    ) as Text
    setCaret(contentText, 2)
    const enterEvent = pressKey(reset, 'Enter')
    expect(enterEvent.defaultPrevented).toBe(false)
    expect(reset.querySelector('p')).not.toBeNull()
  })

  it('ignores empty paragraphs with media and keys in source mode', () => {
    const { container, reset } = mountIr('<p data-block="0"><img src="x.png"></p>')
    setCaret(reset.querySelector('p') as HTMLElement, 0)
    const mediaEvent = pressKey(reset, 'Delete')
    expect(mediaEvent.defaultPrevented).toBe(false)
    expect(reset.querySelector('p')).not.toBeNull()

    container.insertAdjacentHTML('beforeend', '<textarea class="vditor-sv"></textarea>')
    const textarea = container.querySelector('textarea') as HTMLTextAreaElement
    const sourceEvent = pressKey(textarea, 'Backspace')
    expect(sourceEvent.defaultPrevented).toBe(false)

    const directEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    })
    const handled = handleIrBlockKeydown(reset, directEvent)
    expect(handled).toBe(false)
  })
})
