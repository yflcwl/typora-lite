// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setupIrInlineCodeShortcut } from './ir-inline-code-shortcut'

function mount(innerHtml: string) {
  document.body.innerHTML =
    `<div id="editor"><div class="vditor-ir"><pre class="vditor-reset" contenteditable="true">${innerHtml}</pre></div></div>`
  const container = document.getElementById('editor') as HTMLElement
  const reset = container.querySelector('.vditor-reset') as HTMLElement
  return { container, reset }
}

function selectRange(range: Range) {
  const selection = window.getSelection() as Selection
  selection.removeAllRanges()
  selection.addRange(range)
}

function selectText(node: Node) {
  const range = document.createRange()
  range.selectNodeContents(node)
  selectRange(range)
}

function backtickEvent(overrides: KeyboardEventInit = {}) {
  return new KeyboardEvent('keydown', {
    key: '`',
    code: 'Backquote',
    bubbles: true,
    cancelable: true,
    ...overrides,
  })
}

describe('ir inline code backtick shortcut', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    window.getSelection()?.removeAllRanges()
  })

  it('wraps selected text when pressing backtick', () => {
    const { container, reset } = mount('<p data-block="0">hello world</p>')
    const text = reset.querySelector('p')?.firstChild as Text
    const range = document.createRange()
    range.setStart(text, 0)
    range.setEnd(text, 5)
    selectRange(range)
    const wrap = vi.fn()
    const resetKeydown = vi.fn()
    reset.addEventListener('keydown', resetKeydown)
    const cleanup = setupIrInlineCodeShortcut(container, wrap)

    const event = backtickEvent()
    reset.dispatchEvent(event)

    expect(wrap).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
    expect(resetKeydown).not.toHaveBeenCalled()
    cleanup()
  })

  it('wraps selected text inside a list item', () => {
    const { container, reset } = mount(
      '<ul data-tight="true" data-marker="-" data-block="0">' +
        '<li data-marker="-">list text</li></ul>',
    )
    selectText(reset.querySelector('li')?.firstChild as Text)
    const wrap = vi.fn()
    const cleanup = setupIrInlineCodeShortcut(container, wrap)

    reset.dispatchEvent(backtickEvent())

    expect(wrap).toHaveBeenCalledTimes(1)
    cleanup()
  })

  it('ignores a collapsed caret', () => {
    const { container, reset } = mount('<p data-block="0">hello</p>')
    const text = reset.querySelector('p')?.firstChild as Text
    const range = document.createRange()
    range.setStart(text, 2)
    range.collapse(true)
    selectRange(range)
    const wrap = vi.fn()
    const cleanup = setupIrInlineCodeShortcut(container, wrap)

    const event = backtickEvent()
    reset.dispatchEvent(event)

    expect(wrap).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
    cleanup()
  })

  it('ignores modified backtick and composition events', () => {
    const { container, reset } = mount('<p data-block="0">hello</p>')
    selectText(reset.querySelector('p')?.firstChild as Text)
    const wrap = vi.fn()
    const cleanup = setupIrInlineCodeShortcut(container, wrap)

    reset.dispatchEvent(
      backtickEvent({ ctrlKey: true, shiftKey: true, key: '~' }),
    )
    reset.dispatchEvent(backtickEvent({ ctrlKey: true }))
    reset.dispatchEvent(backtickEvent({ isComposing: true }))
    reset.dispatchEvent(backtickEvent({ repeat: true }))

    expect(wrap).not.toHaveBeenCalled()
    cleanup()
  })

  it('ignores selections inside code blocks and across blocks', () => {
    const { container, reset } = mount(
      '<p data-block="0"><span class="vditor-ir__node" data-type="code-block">' +
        '<code>code text</code></span></p>' +
        '<p data-block="0">first</p><p data-block="0">second</p>',
    )
    const wrap = vi.fn()
    const cleanup = setupIrInlineCodeShortcut(container, wrap)

    selectText(reset.querySelector('code')?.firstChild as Text)
    reset.dispatchEvent(backtickEvent())
    expect(wrap).not.toHaveBeenCalled()

    const paragraphs = reset.querySelectorAll('p')
    const range = document.createRange()
    range.setStart(paragraphs[1].firstChild as Text, 0)
    range.setEnd(paragraphs[2].firstChild as Text, 3)
    selectRange(range)
    reset.dispatchEvent(backtickEvent())
    expect(wrap).not.toHaveBeenCalled()
    cleanup()
  })
})
