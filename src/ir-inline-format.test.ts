// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  collapseInactiveInlineMarkers,
  normalizeInlineCodeSelection,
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

  it('moves a caret placed in closing code markers to after the inline code', () => {
    const { container, reset } = mount(
      '<p data-block="0"><span data-type="code" class="vditor-ir__node">' +
        '<span class="vditor-ir__marker">`</span>' +
        '<code data-newline="1">synchronized</code>' +
        '<span class="vditor-ir__marker">`</span>' +
        '</span></p>',
    )
    const node = reset.querySelector(
      'span.vditor-ir__node[data-type="code"]',
    ) as HTMLElement
    const markers = node.querySelectorAll<HTMLElement>('.vditor-ir__marker')
    const range = document.createRange()
    range.setStart(markers[1], 0)
    range.collapse(true)
    const selection = window.getSelection() as Selection
    selection.removeAllRanges()
    selection.addRange(range)

    expect(normalizeInlineCodeSelection(reset)).toBe(true)
    expect(selection.anchorNode).toBe(reset.querySelector('p'))
    expect(selection.anchorOffset).toBe(1)

    const setupCleanup = setupIrInlineFormatting(container)
    const event = new MouseEvent('click', { bubbles: true })
    range.setStart(markers[0], 0)
    range.collapse(true)
    selection.removeAllRanges()
    selection.addRange(range)
    markers[0].dispatchEvent(event)
    expect(selection.anchorNode).toBe(reset.querySelector('p'))
    expect(selection.anchorOffset).toBe(0)
    setupCleanup()
  })

  it('leaves a caret inside inline code content unchanged', () => {
    const { reset } = mount(
      '<p data-block="0"><span data-type="code" class="vditor-ir__node">' +
        '<span class="vditor-ir__marker">`</span>' +
        '<code data-newline="1">synchronized</code>' +
        '<span class="vditor-ir__marker">`</span>' +
        '</span></p>',
    )
    const code = reset.querySelector('code') as HTMLElement
    setCaret(code.firstChild as Text, 4)
    const selection = window.getSelection() as Selection

    expect(normalizeInlineCodeSelection(reset)).toBe(false)
    expect(selection.anchorNode).toBe(code.firstChild)
    expect(selection.anchorOffset).toBe(4)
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
