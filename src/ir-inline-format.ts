import './ir-inline-format.css'

const EXPANDED_INLINE_SELECTOR = 'span.vditor-ir__node--expand'
const INLINE_CODE_SELECTOR = 'span.vditor-ir__node[data-type="code"]'
const INLINE_MARKER_SELECTOR = ':scope > .vditor-ir__marker'
const CARET_SENTINEL = '\u200b'

function caretTextBefore(reset: HTMLElement, node: HTMLElement): Text {
  if (
    node.previousSibling instanceof Text &&
    node.previousSibling.data === CARET_SENTINEL
  ) {
    return node.previousSibling
  }
  const sentinel = reset.ownerDocument.createTextNode(CARET_SENTINEL)
  node.before(sentinel)
  return sentinel
}

function caretTextAfter(reset: HTMLElement, node: HTMLElement): Text {
  if (
    node.nextSibling instanceof Text &&
    node.nextSibling.data === CARET_SENTINEL
  ) {
    return node.nextSibling
  }
  const sentinel = reset.ownerDocument.createTextNode(CARET_SENTINEL)
  node.after(sentinel)
  return sentinel
}

export function normalizeInlineCodeSelection(reset: HTMLElement): boolean {
  const selection = reset.ownerDocument.getSelection()
  if (!selection || selection.rangeCount !== 1) {
    return false
  }
  const range = selection.getRangeAt(0)
  if (!range.collapsed) {
    return false
  }
  const start = range.startContainer
  const element = start instanceof Element ? start : start.parentElement
  const marker = element?.closest<HTMLElement>('.vditor-ir__marker')
  if (!marker) {
    return false
  }
  const node = marker.closest<HTMLElement>(INLINE_CODE_SELECTOR)
  if (!node || !reset.contains(node)) {
    return false
  }
  const firstMarker = node.querySelector<HTMLElement>(INLINE_MARKER_SELECTOR)
  const nextRange = reset.ownerDocument.createRange()
  if (marker === firstMarker) {
    const text = caretTextBefore(reset, node)
    nextRange.setStart(text, text.data.length)
  } else {
    const text = caretTextAfter(reset, node)
    nextRange.setStart(text, text.data.length)
  }
  nextRange.collapse(true)
  selection.removeAllRanges()
  selection.addRange(nextRange)
  return true
}

export function collapseInactiveInlineMarkers(reset: HTMLElement): boolean {
  const selection = reset.ownerDocument.getSelection()
  if (!selection || selection.rangeCount === 0) {
    return false
  }
  const range = selection.getRangeAt(0)
  let changed = false
  for (const node of Array.from(
    reset.querySelectorAll<HTMLElement>(EXPANDED_INLINE_SELECTOR),
  )) {
    if (node.contains(range.startContainer) || node.contains(range.endContainer)) {
      continue
    }
    node.classList.remove('vditor-ir__node--expand')
    changed = true
  }
  return changed
}

export function setupIrInlineFormatting(container: HTMLElement): () => void {
  const resolveReset = (event: Event): HTMLElement | null => {
    const target = event.target
    if (!(target instanceof HTMLElement)) {
      return null
    }
    return target.closest<HTMLElement>('.vditor-ir .vditor-reset')
  }
  const onEvent = (event: Event): void => {
    const reset = resolveReset(event)
    if (!reset) {
      return
    }
    collapseInactiveInlineMarkers(reset)
  }
  const onClick = (event: Event): void => {
    const reset = resolveReset(event)
    if (!reset) {
      return
    }
    normalizeInlineCodeSelection(reset)
    collapseInactiveInlineMarkers(reset)
  }
  container.addEventListener('input', onEvent)
  container.addEventListener('compositionend', onEvent)
  container.addEventListener('keyup', onEvent)
  container.addEventListener('click', onClick)
  return () => {
    container.removeEventListener('input', onEvent)
    container.removeEventListener('compositionend', onEvent)
    container.removeEventListener('keyup', onEvent)
    container.removeEventListener('click', onClick)
  }
}
