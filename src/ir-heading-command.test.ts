// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import {
  captureHeadingBlockSnapshot,
  restoreHeadingSelection,
} from './ir-heading-command'

function mount(innerHtml: string) {
  document.body.innerHTML =
    `<div id="editor"><div class="vditor-ir"><pre class="vditor-reset" contenteditable="true">${innerHtml}</pre></div></div>`
  const container = document.getElementById('editor') as HTMLElement
  const reset = container.querySelector('.vditor-reset') as HTMLElement
  return { container, reset }
}

function setCaret(node: Node, offset: number): void {
  const range = document.createRange()
  range.setStart(node, offset)
  range.collapse(true)
  const selection = window.getSelection() as Selection
  selection.removeAllRanges()
  selection.addRange(range)
}

function setSelection(node: Node, start: number, end: number): void {
  const range = document.createRange()
  range.setStart(node, start)
  range.setEnd(node, end)
  const selection = window.getSelection() as Selection
  selection.removeAllRanges()
  selection.addRange(range)
}

const H2_MARKER =
  '<span class="vditor-ir__marker vditor-ir__marker--heading" data-type="heading-marker">## </span>'

describe('ir heading command', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    window.getSelection()?.removeAllRanges()
  })

  it('keeps the caret at the same text offset after converting a paragraph', () => {
    const { reset } = mount('<p data-block="0">记忆笔记特征</p>')
    const text = reset.querySelector('p')?.firstChild as Text
    setCaret(text, 4)

    const snapshot = captureHeadingBlockSnapshot(reset)
    expect(snapshot).not.toBeNull()

    reset.innerHTML =
      `<h2 data-block="0" class="vditor-ir__node vditor-ir__node--expand" data-marker="#">${H2_MARKER}记忆笔记特征</h2>`
    const heading = reset.querySelector('h2') as HTMLElement
    setCaret(heading, heading.childNodes.length)

    expect(restoreHeadingSelection(reset, snapshot!)).toBe(true)
    const selection = getSelection() as Selection
    expect(selection.anchorNode?.textContent).toBe('记忆笔记特征')
    expect(selection.anchorOffset).toBe(4)
    expect(selection.anchorNode?.parentElement).toBe(heading)
  })

  it('preserves a selected text range when converting to a heading', () => {
    const { reset } = mount('<p data-block="0">记忆笔记特征</p>')
    const text = reset.querySelector('p')?.firstChild as Text
    setSelection(text, 1, 3)

    const snapshot = captureHeadingBlockSnapshot(reset)
    reset.innerHTML = `<h2 data-block="0">${H2_MARKER}记忆笔记特征</h2>`
    const heading = reset.querySelector('h2') as HTMLElement
    setCaret(heading, 0)

    expect(restoreHeadingSelection(reset, snapshot!)).toBe(true)
    const selection = getSelection() as Selection
    expect(selection.toString()).toBe('忆笔')
    expect(selection.anchorNode?.parentElement).toBe(heading)
  })

  it('removes the extra empty paragraph and keeps the caret in an empty heading', () => {
    const { reset } = mount(
      '<p data-block="0">上一段</p><p data-block="0" id="blank"><br></p><p data-block="0">下一段</p>',
    )
    const blank = reset.querySelector('#blank') as HTMLElement
    setCaret(blank, 0)

    const snapshot = captureHeadingBlockSnapshot(reset)
    expect(snapshot?.empty).toBe(true)

    reset.innerHTML =
      `<p data-block="0">上一段</p>` +
      `<h2 data-block="0" class="vditor-ir__node" id="empty-h2">${H2_MARKER}</h2>` +
      '<p data-block="0" id="extra"></p>' +
      `<p data-block="0">下一段</p>`
    setCaret(reset.querySelector('#extra') as HTMLElement, 0)

    expect(restoreHeadingSelection(reset, snapshot!)).toBe(true)
    const heading = reset.querySelector('#empty-h2') as HTMLElement
    expect(reset.querySelector('#extra')).toBeNull()
    expect(Array.from(reset.children)).toEqual([
      reset.children[0],
      heading,
      reset.children[2],
    ])
    const selection = getSelection() as Selection
    expect(selection.anchorNode?.nodeType).toBe(Node.TEXT_NODE)
    expect(selection.anchorNode?.textContent).toBe('\u200b')
    expect((selection.anchorNode as Text).previousElementSibling).toBe(
      heading.querySelector('.vditor-ir__marker--heading'),
    )
    expect(selection.anchorOffset).toBe(1)
  })

  it('keeps the caret inside inline formatting when changing heading level', () => {
    const { reset } = mount(
      `<h2 data-block="0">${H2_MARKER}ab<strong>cd</strong>ef</h2>`,
    )
    const strongText = reset.querySelector('strong')?.firstChild as Text
    setCaret(strongText, 1)

    const snapshot = captureHeadingBlockSnapshot(reset)
    reset.innerHTML =
      '<h3 data-block="0"><span class="vditor-ir__marker vditor-ir__marker--heading" data-type="heading-marker">### </span>ab<strong>cd</strong>ef</h3>'
    const heading = reset.querySelector('h3') as HTMLElement
    setCaret(heading, 0)

    expect(restoreHeadingSelection(reset, snapshot!)).toBe(true)
    const selection = getSelection() as Selection
    expect(selection.anchorNode?.textContent).toBe('cd')
    expect(selection.anchorOffset).toBe(1)
  })

  it('ignores blocks other than paragraphs and headings', () => {
    const { reset } = mount(
      '<ul data-tight="true"><li>item</li></ul>',
    )
    const text = reset.querySelector('li')?.firstChild as Text
    setCaret(text, 1)

    expect(captureHeadingBlockSnapshot(reset)).toBeNull()
  })
})
