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
