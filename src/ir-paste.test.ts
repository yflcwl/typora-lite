// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setupIrEmptyParagraphPaste } from './ir-paste'

const LIST_HTML =
  '<ul data-tight="true" data-marker="-" data-block="0"><li data-marker="-">item</li></ul>'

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
}

function pasteEvent() {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', {
    value: {
      getData: (type: string) => (type === 'text/plain' ? '- item' : ''),
      files: [],
    },
  })
  return event
}

describe('ir empty paragraph paste', () => {
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
    window.getSelection()?.removeAllRanges()
  })

  it('removes the empty paragraph when a block is pasted after it', () => {
    vi.useFakeTimers()
    const { container, reset } = mount(
      '<h2 data-block="0">2.拆解计划</h2><p data-block="0"></p>',
    )
    const paragraph = reset.querySelector('p') as HTMLElement
    setCaret(paragraph, 0)
    const cleanup = setupIrEmptyParagraphPaste(container)
    reset.addEventListener('paste', () => {
      paragraph.insertAdjacentHTML('afterend', LIST_HTML)
    })

    reset.dispatchEvent(pasteEvent())
    expect(reset.querySelector('p')).not.toBeNull()

    vi.runAllTimers()
    expect(reset.querySelector('p')).toBeNull()
    expect(reset.querySelector('ul')).not.toBeNull()
    cleanup()
  })

  it('keeps an empty paragraph when paste inserts content into it', () => {
    vi.useFakeTimers()
    const { container, reset } = mount('<p data-block="0"></p>')
    const paragraph = reset.querySelector('p') as HTMLElement
    setCaret(paragraph, 0)
    const cleanup = setupIrEmptyParagraphPaste(container)
    reset.addEventListener('paste', () => {
      paragraph.textContent = 'inline'
    })

    reset.dispatchEvent(pasteEvent())
    vi.runAllTimers()

    expect(reset.querySelector('p')?.textContent).toBe('inline')
    cleanup()
  })

  it('keeps an empty paragraph when paste is handled elsewhere', () => {
    vi.useFakeTimers()
    const { container, reset } = mount(
      '<h2 data-block="0">2.拆解计划</h2><p data-block="0"></p>',
    )
    const paragraph = reset.querySelector('p') as HTMLElement
    setCaret(paragraph, 0)
    container.addEventListener(
      'paste',
      (event) => {
        event.preventDefault()
        paragraph.insertAdjacentHTML('afterend', LIST_HTML)
      },
      true,
    )
    const cleanup = setupIrEmptyParagraphPaste(container)

    reset.dispatchEvent(pasteEvent())
    vi.runAllTimers()

    expect(reset.querySelector('p')).not.toBeNull()
    cleanup()
  })

  it('keeps an existing next block when paste inserts nothing', () => {
    vi.useFakeTimers()
    const { container, reset } = mount(
      '<p data-block="0"></p>' + LIST_HTML,
    )
    const paragraph = reset.querySelector('p') as HTMLElement
    setCaret(paragraph, 0)
    const cleanup = setupIrEmptyParagraphPaste(container)

    reset.dispatchEvent(pasteEvent())
    vi.runAllTimers()

    expect(reset.querySelector('p')).not.toBeNull()
    cleanup()
  })
})
