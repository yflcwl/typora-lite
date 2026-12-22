const ZERO_WIDTH_PATTERN = /[\u200b\ufeff]/g
const LIST_MARKER_PATTERN = /^([-*+]|\d+\.) +$/

function topLevelBlock(reset: HTMLElement, node: Node): HTMLElement | null {
  if (node === reset) {
    return null
  }
  let current: Node | null = node
  while (current && current.parentNode !== reset) {
    current = current.parentNode
  }
  return current instanceof HTMLElement ? current : null
}

function isCaretAtBlockEnd(block: HTMLElement, range: Range): boolean {
  const after = range.cloneRange()
  after.selectNodeContents(block)
  after.setStart(range.endContainer, range.endOffset)
  return (after.toString() ?? '').replace(ZERO_WIDTH_PATTERN, '') === ''
}

export function convertListMarkerInput(reset: HTMLElement, range: Range): boolean {
  if (!range.collapsed) {
    return false
  }
  const block = topLevelBlock(reset, range.startContainer)
  if (!block || block.tagName !== 'P') {
    return false
  }
  if (!block.contains(range.startContainer)) {
    return false
  }
  if (!isCaretAtBlockEnd(block, range)) {
    return false
  }
  const text = (block.textContent ?? '').replace(/[\u200b\ufeff]/g, '')
  const match = LIST_MARKER_PATTERN.exec(text)
  if (!match) {
    return false
  }
  const marker = match[1]
  const ordered = /\d/.test(marker)
  const list = reset.ownerDocument.createElement(ordered ? 'ol' : 'ul')
  list.setAttribute('data-tight', 'true')
  list.setAttribute('data-marker', marker)
  list.setAttribute('data-block', '0')
  const item = reset.ownerDocument.createElement('li')
  item.setAttribute('data-marker', marker)
  list.appendChild(item)
  block.replaceWith(list)

  const nextRange = reset.ownerDocument.createRange()
  nextRange.setStart(item, 0)
  nextRange.collapse(true)
  const selection = reset.ownerDocument.getSelection()
  if (selection) {
    selection.removeAllRanges()
    selection.addRange(nextRange)
  }
  return true
}

export function setupIrListShortcut(container: HTMLElement): () => void {
  const onInput = (event: Event): void => {
    const inputEvent = event as InputEvent
    if (inputEvent.isComposing) {
      return
    }
    const target = event.target
    if (!(target instanceof HTMLElement)) {
      return
    }
    const reset = target.closest<HTMLElement>('.vditor-ir .vditor-reset')
    if (!reset) {
      return
    }
    const selection = reset.ownerDocument.getSelection()
    if (!selection || selection.rangeCount === 0) {
      return
    }
    const range = selection.getRangeAt(0)
    if (!reset.contains(range.startContainer)) {
      return
    }
    if (convertListMarkerInput(reset, range)) {
      reset.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          inputType: 'insertText',
          data: ' ',
        }),
      )
    }
  }
  container.addEventListener('input', onInput)
  return () => container.removeEventListener('input', onInput)
}
