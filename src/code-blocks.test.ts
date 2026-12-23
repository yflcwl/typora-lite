// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setupCodeBlockEnhancements } from './code-blocks'

function mountCodeBlock(text: string) {
  document.body.innerHTML =
    '<div id="editor">' +
    '<div class="vditor"><div class="vditor-ir">' +
    '<pre class="vditor-reset" contenteditable="true">' +
    '<div class="vditor-ir__node" data-type="code-block">' +
    '<span class="vditor-ir__marker vditor-ir__marker--info" data-type="code-block-info">java</span>' +
    '<pre class="vditor-ir__marker--pre"><code>' +
    text +
    '</code></pre>' +
    '</div>' +
    '</pre></div></div></div>'
  return document.getElementById('editor') as HTMLElement
}

describe('code block copy action', () => {
  beforeEach(() => {
    HTMLElement.prototype.scrollIntoView = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        disconnect(): void {}
        unobserve(): void {}
      },
    )
    vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(0)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: HTMLElement) {
        const isEditor = this.id === 'editor'
        const left = isEditor ? 0 : 100
        const top = isEditor ? 0 : 50
        const width = isEditor ? 800 : 300
        const height = isEditor ? 600 : 100
        return {
          x: left,
          y: top,
          left,
          top,
          width,
          height,
          right: left + width,
          bottom: top + height,
          toJSON: () => ({}),
        }
      },
    )
    window.hljs = {
      getLanguage: () => ({ aliases: [] }),
      listLanguages: () => ['java'],
      highlight: (code: string) => ({ value: code }),
      highlightAuto: (code: string) => ({ value: code }),
    }
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('renders a copy button and copies code without the trailing newline', async () => {
    const container = mountCodeBlock('int a = 1;\n')
    const copyText = vi.fn().mockResolvedValue(undefined)
    const cleanup = setupCodeBlockEnhancements(container, { copyText })
    const button = container.querySelector(
      '.code-copy-button',
    ) as HTMLButtonElement | null

    expect(button).not.toBeNull()
    expect(button?.style.display).not.toBe('none')
    expect(button?.style.left).toBe('390px')
    expect(button?.textContent).toContain('复制')

    button?.click()
    await new Promise((resolve) => window.setTimeout(resolve, 0))

    expect(copyText).toHaveBeenCalledExactlyOnceWith('int a = 1;')
    expect(button?.querySelector('.code-copy-label')?.textContent).toBe('已复制')
    expect(button?.classList.contains('is-copied')).toBe(true)
    cleanup()
  })

  it('moves the caret from language info into the code block on arrow left', () => {
    const container = mountCodeBlock('\n')
    const cleanup = setupCodeBlockEnhancements(container, {
      copyText: vi.fn(),
    })
    const info = container.querySelector(
      '.vditor-ir__marker--info',
    ) as HTMLElement
    const code = container.querySelector(
      'pre.vditor-ir__marker--pre > code',
    ) as HTMLElement

    info.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    const dropdown = document.querySelector(
      '.code-language-dropdown',
    ) as HTMLElement
    expect(dropdown.hidden).toBe(false)

    const event = new KeyboardEvent('keydown', {
      key: 'ArrowLeft',
      bubbles: true,
      cancelable: true,
    })
    info.dispatchEvent(event)

    const selection = window.getSelection() as Selection
    expect(event.defaultPrevented).toBe(true)
    expect(dropdown.hidden).toBe(true)
    expect(selection.anchorNode).toBe(code.firstChild)
    expect(selection.anchorOffset).toBe(0)
    cleanup()
  })

  it('moves the caret to the end of the last code line on arrow left', () => {
    const container = mountCodeBlock('line1\nline2\n')
    const cleanup = setupCodeBlockEnhancements(container, {
      copyText: vi.fn(),
    })
    const info = container.querySelector(
      '.vditor-ir__marker--info',
    ) as HTMLElement
    const code = container.querySelector(
      'pre.vditor-ir__marker--pre > code',
    ) as HTMLElement

    info.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    const event = new KeyboardEvent('keydown', {
      key: 'ArrowLeft',
      bubbles: true,
      cancelable: true,
    })
    info.dispatchEvent(event)

    const selection = window.getSelection() as Selection
    expect(event.defaultPrevented).toBe(true)
    expect(selection.anchorNode).toBe(code.firstChild)
    expect(selection.anchorOffset).toBe('line1\nline2'.length)
    cleanup()
  })

  it('does not intercept arrow left inside code content', () => {
    const container = mountCodeBlock('int a = 1;\n')
    const cleanup = setupCodeBlockEnhancements(container, {
      copyText: vi.fn(),
    })
    const code = container.querySelector(
      'pre.vditor-ir__marker--pre > code',
    ) as HTMLElement
    const text = code.firstChild as Text
    const range = document.createRange()
    range.setStart(text, 3)
    range.collapse(true)
    const selection = window.getSelection() as Selection
    selection.removeAllRanges()
    selection.addRange(range)

    const event = new KeyboardEvent('keydown', {
      key: 'ArrowLeft',
      bubbles: true,
      cancelable: true,
    })
    code.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(false)
    expect(selection.anchorNode).toBe(text)
    expect(selection.anchorOffset).toBe(3)
    cleanup()
  })

  it('shows a failure label when copying fails', async () => {
    const container = mountCodeBlock('int a = 1;\n')
    const copyText = vi.fn().mockRejectedValue(new Error('denied'))
    const cleanup = setupCodeBlockEnhancements(container, { copyText })
    const button = container.querySelector(
      '.code-copy-button',
    ) as HTMLButtonElement | null

    button?.click()
    await new Promise((resolve) => window.setTimeout(resolve, 0))

    expect(button?.querySelector('.code-copy-label')?.textContent).toBe('复制失败')
    expect(button?.classList.contains('is-copied')).toBe(false)
    cleanup()
  })
})
