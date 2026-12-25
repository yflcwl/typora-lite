const ZERO_WIDTH_PATTERN = /[\u200b\ufeff]/g
const RULE_MARKER_PATTERN = /^(?:-{3,}|\*{3,}|_{3,})[^\S\r\n]+$/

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

export function convertHorizontalRuleInput(
  reset: HTMLElement,
  range: Range,
): boolean {
  if (!range.collapsed) {
    return false
  }
  const block = topLevelBlock(reset, range.startContainer)
  if (!block || block.tagName !== 'P') {
    return false
  }
  if (!block.contains(range.startContainer) || !isCaretAtBlockEnd(block, range)) {
    return false
  }
  const text = (block.textContent ?? '').replace(ZERO_WIDTH_PATTERN, '')
  if (!RULE_MARKER_PATTERN.test(text)) {
    return false
  }

  const doc = reset.ownerDocument
  const rule = doc.createElement('hr')
  rule.setAttribute('data-block', '0')
  const paragraph = doc.createElement('p')
  paragraph.setAttribute('data-block', '0')
  const newline = doc.createTextNode('\n')
  paragraph.appendChild(newline)
  block.replaceWith(rule)
  rule.after(paragraph)

  const nextRange = doc.createRange()
  nextRange.setStart(newline, 0)
  nextRange.collapse(true)
  const selection = doc.getSelection()
  if (selection) {
    selection.removeAllRanges()
    selection.addRange(nextRange)
  }
  return true
}

export function setupIrRuleShortcut(container: HTMLElement): () => void {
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
    if (convertHorizontalRuleInput(reset, range)) {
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
