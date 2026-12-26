const ZERO_WIDTH_PATTERN = /[\u200b\ufeff]/g

interface PendingEmptyParagraphPaste {
  block: HTMLElement
  nextSibling: ChildNode | null
}

function isBlankParagraph(block: HTMLElement): boolean {
  if (block.tagName !== 'P') {
    return false
  }
  if ((block.textContent ?? '').replace(ZERO_WIDTH_PATTERN, '').trim() !== '') {
    return false
  }
  return !block.querySelector('img, input, table, hr, pre, ul, ol, blockquote, video, audio')
}

function recordEmptyParagraphPaste(
  event: ClipboardEvent,
  container: HTMLElement,
): PendingEmptyParagraphPaste | null {
  if (event.defaultPrevented || !event.clipboardData) {
    return null
  }
  const target = event.target
  if (!(target instanceof Element)) {
    return null
  }
  const reset = target.closest<HTMLElement>('.vditor-ir .vditor-reset')
  if (!reset || !container.contains(reset)) {
    return null
  }
  const selection = reset.ownerDocument.getSelection()
  if (!selection || selection.rangeCount !== 1) {
    return null
  }
  const range = selection.getRangeAt(0)
  if (!range.collapsed) {
    return null
  }
  const block =
    range.startContainer instanceof HTMLElement
      ? range.startContainer
      : range.startContainer.parentElement
  if (
    !block ||
    block.parentElement !== reset ||
    !isBlankParagraph(block) ||
    !block.contains(range.startContainer)
  ) {
    return null
  }
  return { block, nextSibling: block.nextSibling }
}

function cleanupEmptyParagraphPaste(pending: PendingEmptyParagraphPaste): void {
  const block = pending.block
  if (!block.isConnected || !block.parentNode) {
    return
  }
  if (!isBlankParagraph(block) || block.nextSibling === pending.nextSibling) {
    return
  }
  block.remove()
}

export function setupIrEmptyParagraphPaste(
  container: HTMLElement,
): () => void {
  const onPaste = (event: Event): void => {
    const pending = recordEmptyParagraphPaste(
      event as ClipboardEvent,
      container,
    )
    if (!pending) {
      return
    }
    setTimeout(() => cleanupEmptyParagraphPaste(pending), 0)
  }
  container.addEventListener('paste', onPaste, true)
  return () => container.removeEventListener('paste', onPaste, true)
}
