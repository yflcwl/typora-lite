// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  handleIrHeadingPaste,
  normalizeHeadingPasteText,
  setupIrHeadingPaste,
} from './ir-heading-paste'

const EMPTY_H2_HTML =
  '<h2 data-block="0" class="vditor-ir__node vditor-ir__node--expand" data-marker="#">' +
  '<span class="vditor-ir__marker vditor-ir__marker--heading" data-type="heading-marker">## </span>' +
  '</h2>'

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

function pasteEvent(text: string, html = ''): ClipboardEvent {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', {
    value: {
      getData: (type: string) => {
        if (type === 'text/plain') return text
        if (type === 'text/html') return html
        return ''
      },
    },
  })
  return event as ClipboardEvent
}

describe('ir heading paste', () => {
  let execCommand: ReturnType<typeof vi.fn>

  beforeEach(() => {
    document.body.innerHTML = ''
    window.getSelection()?.removeAllRanges()
    execCommand = vi.fn(() => true)
    Object.defineProperty(document, 'execCommand', {
      value: execCommand,
      configurable: true,
    })
  })

  it('normalizes heading markdown into a single inline line', () => {
    expect(normalizeHeadingPasteText('AtomicInteger')).toBe('AtomicInteger')
    expect(normalizeHeadingPasteText('### AtomicInteger')).toBe('AtomicInteger')
    expect(normalizeHeadingPasteText('### **AtomicInteger**\n')).toBe('**AtomicInteger**')
    expect(normalizeHeadingPasteText('### AtomicInteger\n\nnext')).toBe('AtomicInteger next')
    expect(normalizeHeadingPasteText('### ')).toBe('')
    expect(normalizeHeadingPasteText('')).toBe('')
  })

  it('inserts clipboard heading text inline into the current heading', () => {
    const { container, reset } = mount(EMPTY_H2_HTML)
    const marker = reset.querySelector('.vditor-ir__marker--heading') as HTMLElement
    setCaret(marker.firstChild as Text, (marker.firstChild as Text).length)
    const event = pasteEvent('AtomicInteger', '<h3>AtomicInteger</h3>')

    const handled = handleIrHeadingPaste(event, reset)

    expect(handled).toBe(true)
    expect(event.defaultPrevented).toBe(true)
    expect(execCommand).toHaveBeenCalledExactlyOnceWith('insertText', false, 'AtomicInteger')
    expect(container.querySelector('h2')).not.toBeNull()
  })

  it('strips copied markdown heading markers before pasting into a heading', () => {
    const { reset } = mount(EMPTY_H2_HTML)
    const marker = reset.querySelector('.vditor-ir__marker--heading') as HTMLElement
    setCaret(marker.firstChild as Text, (marker.firstChild as Text).length)
    const event = pasteEvent('### AtomicInteger', '')

    expect(handleIrHeadingPaste(event, reset)).toBe(true)
    expect(execCommand).toHaveBeenCalledExactlyOnceWith('insertText', false, 'AtomicInteger')
  })

  it('does not intercept pastes outside headings', () => {
    const { reset } = mount('<p data-block="0">正文</p>')
    setCaret(reset.querySelector('p') as HTMLElement, 0)
    const event = pasteEvent('AtomicInteger', '<h3>AtomicInteger</h3>')

    expect(handleIrHeadingPaste(event, reset)).toBe(false)
    expect(event.defaultPrevented).toBe(false)
    expect(execCommand).not.toHaveBeenCalled()
  })

  it('flattens multi-line pastes into the heading and ignores handled pastes', () => {
    const { reset } = mount(EMPTY_H2_HTML)
    const marker = reset.querySelector('.vditor-ir__marker--heading') as HTMLElement
    setCaret(marker.firstChild as Text, (marker.firstChild as Text).length)
    const multiLine = pasteEvent('first\nsecond')
    expect(handleIrHeadingPaste(multiLine, reset)).toBe(true)
    expect(execCommand).toHaveBeenCalledExactlyOnceWith('insertText', false, 'first second')

    execCommand.mockClear()
    const handled = pasteEvent('AtomicInteger')
    handled.preventDefault()
    expect(handleIrHeadingPaste(handled, reset)).toBe(false)
    expect(execCommand).not.toHaveBeenCalled()
  })

  it('setup intercepts native paste in capture phase and cleans up', () => {
    const { container, reset } = mount(EMPTY_H2_HTML)
    const marker = reset.querySelector('.vditor-ir__marker--heading') as HTMLElement
    setCaret(marker.firstChild as Text, (marker.firstChild as Text).length)
    const cleanup = setupIrHeadingPaste(container)

    try {
      const event = pasteEvent('AtomicInteger', '<h3>AtomicInteger</h3>')
      reset.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
      expect(execCommand).toHaveBeenCalledExactlyOnceWith('insertText', false, 'AtomicInteger')
    } finally {
      cleanup()
    }

    execCommand.mockClear()
    const afterCleanup = pasteEvent('AtomicInteger', '<h3>AtomicInteger</h3>')
    reset.dispatchEvent(afterCleanup)
    expect(afterCleanup.defaultPrevented).toBe(false)
    expect(execCommand).not.toHaveBeenCalled()
  })
})
