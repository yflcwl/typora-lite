// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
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

const STYLE_TEXT = readFileSync(
  resolve(process.cwd(), 'src/ir-inline-format.css'),
  'utf8',
)

function mount(innerHtml = STRONG_HTML) {
  document.body.innerHTML =
    `<div id="editor"><div class="vditor-ir"><pre class="vditor-reset" contenteditable="true">${innerHtml}</pre></div></div>`
  const container = document.getElementById('editor') as HTMLElement
  const reset = container.querySelector('.vditor-reset') as HTMLElement
  return { container, reset }
}

function mountWithStyles(innerHtml = STRONG_HTML) {
  document.body.innerHTML =
    `<style>${STYLE_TEXT}</style>` +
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
    expect(selection.anchorNode?.nodeType).toBe(Node.TEXT_NODE)
    expect(selection.anchorNode?.textContent).toBe('\u200b')
    expect((selection.anchorNode as Text).parentElement).toBe(reset.querySelector('p'))
    expect(selection.anchorOffset).toBe(1)
    expect((selection.anchorNode as Text).previousElementSibling).toBe(node)

    const setupCleanup = setupIrInlineFormatting(container)
    const event = new MouseEvent('click', { bubbles: true })
    range.setStart(markers[0], 0)
    range.collapse(true)
    selection.removeAllRanges()
    selection.addRange(range)
    markers[0].dispatchEvent(event)
    expect(selection.anchorNode?.nodeType).toBe(Node.TEXT_NODE)
    expect(selection.anchorNode?.textContent).toBe('\u200b')
    expect((selection.anchorNode as Text).parentElement).toBe(reset.querySelector('p'))
    expect(selection.anchorOffset).toBe(1)
    expect((selection.anchorNode as Text).nextElementSibling).toBe(node)
    setupCleanup()
  })

  it('places a caret in a sentinel before existing text after inline code', () => {
    const { reset } = mount(
      '<p data-block="0"><span data-type="code" class="vditor-ir__node">' +
        '<span class="vditor-ir__marker">`</span>' +
        '<code data-newline="1">synchronized</code>' +
        '<span class="vditor-ir__marker">`</span>' +
        '</span>获取</p>',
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
    expect(selection.anchorNode?.nodeType).toBe(Node.TEXT_NODE)
    expect(selection.anchorNode?.textContent).toBe('\u200b')
    expect(selection.anchorOffset).toBe(1)
    expect(node.nextSibling).toBe(selection.anchorNode)
    expect((selection.anchorNode as Text).nextSibling?.textContent).toBe('获取')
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

  it('reveals strong markers while the strong node is expanded', () => {
    const { reset } = mountWithStyles()
    const marker = reset.querySelector('.vditor-ir__marker--bi') as HTMLElement

    expect(marker.textContent).toBe('**')
    expect(getComputedStyle(marker).display).not.toBe('none')
  })

  it('renders expanded strong content with normal weight', () => {
    const { reset } = mountWithStyles()
    const strong = reset.querySelector('strong') as HTMLElement

    expect(getComputedStyle(strong).fontWeight).toBe('400')
  })

  it('keeps strong markers hidden and content bold while collapsed', () => {
    const { reset } = mountWithStyles(
      '<p data-block="0">before<span data-type="strong" class="vditor-ir__node">' +
        '<span class="vditor-ir__marker vditor-ir__marker--bi">**</span>' +
        '<strong data-newline="1">bold</strong>' +
        '<span class="vditor-ir__marker vditor-ir__marker--bi">**</span>' +
        '</span>after</p>',
    )
    const marker = reset.querySelector('.vditor-ir__marker--bi') as HTMLElement
    const strong = reset.querySelector('strong') as HTMLElement

    expect(getComputedStyle(marker).display).toBe('none')
    expect(getComputedStyle(strong).fontWeight).toBe('700')
  })
})
