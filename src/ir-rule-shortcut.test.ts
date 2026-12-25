// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  convertHorizontalRuleInput,
  setupIrRuleShortcut,
} from './ir-rule-shortcut'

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

describe('ir rule shortcut', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    window.getSelection()?.removeAllRanges()
  })

  it('converts dashes followed by space into a horizontal rule', () => {
    const { reset } = mount('<p data-block="0">--- </p>')
    const paragraph = reset.querySelector('p') as HTMLElement
    setCaret(paragraph.firstChild as Text, 4)

    expect(convertHorizontalRuleInput(reset, currentRange())).toBe(true)

    const rule = reset.querySelector('hr') as HTMLElement
    expect(rule).not.toBeNull()
    expect(rule.getAttribute('data-block')).toBe('0')
    const next = reset.querySelector('p') as HTMLElement
    expect(next).not.toBeNull()
    expect(next.textContent).toBe('\n')
    expect(reset.querySelectorAll('hr, p').length).toBe(2)
    const range = currentRange()
    expect(range.startContainer).toBe(next.firstChild)
    expect(range.startOffset).toBe(0)
  })

  it('supports star and underscore markers and unicode spaces', () => {
    for (const text of ['*** ', '___ ', '---\u3000', '---\u00a0']) {
      document.body.innerHTML = ''
      const { reset } = mount(`<p data-block="0">${text}</p>`)
      const paragraph = reset.querySelector('p') as HTMLElement
      setCaret(paragraph.firstChild as Text, text.length)
      expect(convertHorizontalRuleInput(reset, currentRange())).toBe(true)
      expect(reset.querySelectorAll('hr').length).toBe(1)
    }
  })

  it('does not convert partial markers, text, or list items', () => {
    const cases: Array<[string, string, number]> = [
      ['-- ', '<p data-block="0">-- </p>', 3],
      ['- item', '<p data-block="0">- item</p>', 6],
      ['--- text', '<p data-block="0">--- text</p>', 8],
      ['list', '<ul data-block="0"><li>--- </li></ul>', 4],
    ]
    for (const [, html, offset] of cases) {
      document.body.innerHTML = ''
      const { reset } = mount(html)
      const node = reset.querySelector('p, li')?.firstChild as Text
      setCaret(node, offset)
      expect(convertHorizontalRuleInput(reset, currentRange())).toBe(false)
      expect(reset.querySelector('hr')).toBeNull()
    }
  })

  it('requires the caret at the block end', () => {
    const { reset } = mount('<p data-block="0">--- </p>')
    const paragraph = reset.querySelector('p') as HTMLElement
    setCaret(paragraph.firstChild as Text, 3)
    expect(convertHorizontalRuleInput(reset, currentRange())).toBe(false)
  })

  it('listener converts rule on input and re-dispatches input once', () => {
    const { container, reset } = mount('<p data-block="0">--- </p>')
    const cleanup = setupIrRuleShortcut(container)
    const onInput = vi.fn()
    reset.addEventListener('input', onInput)
    const paragraph = reset.querySelector('p') as HTMLElement
    setCaret(paragraph.firstChild as Text, 4)

    reset.dispatchEvent(
      new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ' ' }),
    )

    expect(reset.querySelector('hr')).not.toBeNull()
    expect(onInput).toHaveBeenCalledTimes(2)
    expect(cleanup).toBeTypeOf('function')
  })

  it('listener ignores composing input', () => {
    const { container, reset } = mount('<p data-block="0">--- </p>')
    const cleanup = setupIrRuleShortcut(container)
    const paragraph = reset.querySelector('p') as HTMLElement
    setCaret(paragraph.firstChild as Text, 4)

    reset.dispatchEvent(
      new InputEvent('input', { bubbles: true, isComposing: true }),
    )
    expect(reset.querySelector('hr')).toBeNull()
    cleanup()
  })
})
