// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  collapseInactiveInlineMarkers,
  setupIrInlineFormatting,
} from './ir-inline-format'

const STRONG_HTML =
  '<p data-block="0">before<span data-type="strong" class="vditor-ir__node vditor-ir__node--expand">' +
  '<span class="vditor-ir__marker vditor-ir__marker--bi">**</span>' +
  '<strong data-newline="1">bold</strong>' +
  '<span class="vditor-ir__marker vditor-ir__marker--bi">**</span>' +
  '</span>after</p>'

function mount(innerHtml = STRONG_HTML) {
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

describe('ir inline formatting markers', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    window.getSelection()?.removeAllRanges()
  })

  it('collapses expanded markers when the caret is after the inline node', () => {
    const { reset } = mount()
    const paragraph = reset.querySelector('p') as HTMLElement
    setCaret(paragraph, paragraph.childNodes.length)

    expect(collapseInactiveInlineMarkers(reset)).toBe(true)
    const node = reset.querySelector('.vditor-ir__node') as HTMLElement
    expect(node.classList.contains('vditor-ir__node--expand')).toBe(false)
  })

  it('keeps markers expanded while the caret is inside the inline node', () => {
    const { reset } = mount()
    const boldText = reset.querySelector('strong')?.firstChild as Text
    setCaret(boldText, 2)

    expect(collapseInactiveInlineMarkers(reset)).toBe(false)
    const node = reset.querySelector('.vditor-ir__node') as HTMLElement
    expect(node.classList.contains('vditor-ir__node--expand')).toBe(true)
  })

  it('collapses markers for another inline node when the caret is elsewhere', () => {
    const { reset } = mount()
    const text = reset.querySelector('strong')?.firstChild as Text
    setCaret(text, 1)

    const other = document.createElement('span')
    other.className = 'vditor-ir__node vditor-ir__node--expand'
    other.setAttribute('data-type', 'em')
    reset.querySelector('p')?.appendChild(other)

    expect(collapseInactiveInlineMarkers(reset)).toBe(true)
    expect(other.classList.contains('vditor-ir__node--expand')).toBe(false)
    const strong = reset.querySelector(
      '[data-type="strong"]',
    ) as HTMLElement
    expect(strong.classList.contains('vditor-ir__node--expand')).toBe(true)
  })

  it('runs after input events bubble from the editor reset', () => {
    const { container, reset } = mount()
    const cleanup = setupIrInlineFormatting(container)
    const paragraph = reset.querySelector('p') as HTMLElement
    setCaret(paragraph, paragraph.childNodes.length)

    reset.dispatchEvent(
      new InputEvent('input', { bubbles: true, inputType: 'insertText' }),
    )

    const node = reset.querySelector('.vditor-ir__node') as HTMLElement
    expect(node.classList.contains('vditor-ir__node--expand')).toBe(false)
    cleanup()
  })

  it('collapses boundary expansion after click and keyup outside the node', () => {
    const { container, reset } = mount()
    const cleanup = setupIrInlineFormatting(container)
    const paragraph = reset.querySelector('p') as HTMLElement
    const afterText = paragraph.lastChild as Text
    setCaret(afterText, 0)
    const node = reset.querySelector('.vditor-ir__node') as HTMLElement

    reset.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(node.classList.contains('vditor-ir__node--expand')).toBe(false)

    node.classList.add('vditor-ir__node--expand')
    reset.dispatchEvent(new KeyboardEvent('keyup', { key: 'Unidentified', bubbles: true }))
    expect(node.classList.contains('vditor-ir__node--expand')).toBe(false)
    cleanup()
  })
})
