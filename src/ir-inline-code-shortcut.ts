const BLOCK_SELECTOR =
  'p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote'
const PROTECTED_SELECTOR = [
  'pre',
  'textarea',
  'input',
  '.vditor-ir__node[data-type="code-block"]',
  '.vditor-ir__node[data-type="math-block"]',
  '.vditor-ir__node[data-type="html-block"]',
].join(', ')

function closestBlock(
  reset: HTMLElement,
  node: Node,
): HTMLElement | null {
  let current = node instanceof HTMLElement ? node : node.parentElement
  while (current && current !== reset) {
    if (current.matches(BLOCK_SELECTOR)) {
      return current
    }
    current = current.parentElement
  }
  return null
}

function isInProtectedContext(reset: HTMLElement, node: Node): boolean {
  const element = node instanceof Element ? node : node.parentElement
  const protectedElement = element?.closest(PROTECTED_SELECTOR)
  return Boolean(
    protectedElement &&
      protectedElement !== reset &&
      reset.contains(protectedElement),
  )
}

export function setupIrInlineCodeShortcut(
  container: HTMLElement,
  wrapSelection: () => void,
): () => void {
  const onKeydown = (event: KeyboardEvent): void => {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.repeat ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.key !== '`'
    ) {
      return
    }
    const target = event.target
    if (!(target instanceof Element)) {
      return
    }
    const reset = target.closest<HTMLElement>('.vditor-ir .vditor-reset')
    if (!reset || !container.contains(reset)) {
      return
    }
    const selection = reset.ownerDocument.getSelection()
    if (!selection || selection.rangeCount !== 1) {
      return
    }
    const range = selection.getRangeAt(0)
    if (range.collapsed) {
      return
    }
    if (
      !reset.contains(range.startContainer) ||
      !reset.contains(range.endContainer)
    ) {
      return
    }
    if (
      isInProtectedContext(reset, range.startContainer) ||
      isInProtectedContext(reset, range.endContainer)
    ) {
      return
    }
    const startBlock = closestBlock(reset, range.startContainer)
    const endBlock = closestBlock(reset, range.endContainer)
    if (!startBlock || startBlock !== endBlock) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    wrapSelection()
  }
  container.addEventListener('keydown', onKeydown, true)
  return () => container.removeEventListener('keydown', onKeydown, true)
}
