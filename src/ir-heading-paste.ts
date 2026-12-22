const HEADING_TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6'])
const HEADING_LINE_PATTERN = /^#{1,6}(?:[ \t]+(.*))?$/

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

export function normalizeHeadingPasteText(rawText: string): string {
  const normalized = rawText.replace(/\r\n?/g, '\n').trim()
  if (!normalized) {
    return ''
  }
  return normalized
    .split('\n')
    .map((line) => {
      const trimmed = line.trim()
      const headingMatch = HEADING_LINE_PATTERN.exec(trimmed)
      return headingMatch ? (headingMatch[1] ?? '').trim() : trimmed
    })
    .filter((line) => line !== '')
    .join(' ')
}

export function isRangeInHeading(reset: HTMLElement, range: Range): boolean {
  if (!reset.contains(range.startContainer) || !reset.contains(range.endContainer)) {
    return false
  }
  const block = topLevelBlock(reset, range.startContainer)
  return Boolean(block && HEADING_TAGS.has(block.tagName) && block.contains(range.endContainer))
}

export function handleIrHeadingPaste(event: ClipboardEvent, reset: HTMLElement): boolean {
  if (event.defaultPrevented || !event.clipboardData) {
    return false
  }
  if (event.target instanceof Node && !reset.contains(event.target)) {
    return false
  }
  const selection = reset.ownerDocument.getSelection()
  if (!selection || selection.rangeCount !== 1) {
    return false
  }
  const range = selection.getRangeAt(0)
  if (!isRangeInHeading(reset, range)) {
    return false
  }
  const text = normalizeHeadingPasteText(event.clipboardData.getData('text/plain'))
  if (text === '') {
    return false
  }
  event.preventDefault()
  event.stopPropagation()
  return reset.ownerDocument.execCommand('insertText', false, text)
}

export function setupIrHeadingPaste(container: HTMLElement): () => void {
  const onPaste = (event: ClipboardEvent): void => {
    const reset = container.querySelector<HTMLElement>('.vditor-ir .vditor-reset')
    if (reset) {
      handleIrHeadingPaste(event, reset)
    }
  }
  container.addEventListener('paste', onPaste, true)
  return () => container.removeEventListener('paste', onPaste, true)
}
