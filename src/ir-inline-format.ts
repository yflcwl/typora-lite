import './ir-inline-format.css'

const EXPANDED_INLINE_SELECTOR = 'span.vditor-ir__node--expand'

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
  const onEvent = (event: Event): void => {
    const target = event.target
    if (!(target instanceof HTMLElement)) {
      return
    }
    const reset = target.closest<HTMLElement>('.vditor-ir .vditor-reset')
    if (!reset) {
      return
    }
    collapseInactiveInlineMarkers(reset)
  }
  container.addEventListener('input', onEvent)
  container.addEventListener('compositionend', onEvent)
  container.addEventListener('keyup', onEvent)
  container.addEventListener('click', onEvent)
  return () => {
    container.removeEventListener('input', onEvent)
    container.removeEventListener('compositionend', onEvent)
    container.removeEventListener('keyup', onEvent)
    container.removeEventListener('click', onEvent)
  }
}
