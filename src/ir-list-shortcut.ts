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

function applyOrderedListStart(list: HTMLElement, marker: string): void {
  const start = Number.parseInt(marker, 10)
  if (Number.isFinite(start) && start !== 1) {
    list.setAttribute('start', String(start))
  }
}

function isCaretAtBlockEnd(block: HTMLElement, range: Range): boolean {
  const after = range.cloneRange()
  after.selectNodeContents(block)
  after.setStart(range.endContainer, range.endOffset)
  return (after.toString() ?? '').replace(ZERO_WIDTH_PATTERN, '') === ''
}

function closestListItem(reset: HTMLElement, node: Node): HTMLElement | null {
  let current: Element | null = node instanceof Element ? node : node.parentElement
  while (current && current !== reset) {
    if (current.tagName === 'LI') {
      return current as HTMLElement
    }
    current = current.parentElement
  }
  return null
}

function placeCaretAtItemStart(reset: HTMLElement, item: HTMLElement): void {
  const nextRange = reset.ownerDocument.createRange()
  nextRange.setStart(item, 0)
  nextRange.collapse(true)
  const selection = reset.ownerDocument.getSelection()
  if (selection) {
    selection.removeAllRanges()
    selection.addRange(nextRange)
  }
}

function convertListItemMarker(
  reset: HTMLElement,
  block: HTMLElement,
  range: Range,
): boolean {
  const item = closestListItem(reset, range.startContainer)
  if (!item || !block.contains(item) || !item.contains(range.startContainer)) {
    return false
  }
  if (item.querySelector('ul, ol, img, input')) {
    return false
  }
  if (!isCaretAtBlockEnd(item, range)) {
    return false
  }
  const text = (item.textContent ?? '').replace(ZERO_WIDTH_PATTERN, '')
  const match = LIST_MARKER_PATTERN.exec(text)
  if (!match) {
    return false
  }
  const parentList = item.parentElement
  if (
    !(parentList instanceof HTMLElement) ||
    (parentList.tagName !== 'UL' && parentList.tagName !== 'OL')
  ) {
    return false
  }
  const marker = match[1]
  const desiredTag = /\d/.test(marker) ? 'OL' : 'UL'
  if (parentList.tagName === desiredTag) {
    return false
  }

  const doc = reset.ownerDocument
  const replacement = doc.createElement(desiredTag.toLowerCase())
  replacement.setAttribute('data-tight', parentList.getAttribute('data-tight') ?? 'true')
  replacement.setAttribute('data-marker', marker)
  replacement.setAttribute('data-block', parentList.getAttribute('data-block') ?? '0')
  if (desiredTag === 'OL') {
    applyOrderedListStart(replacement, marker)
  }

  const trailingList = parentList.cloneNode(false) as HTMLElement
  let next = item.nextElementSibling
  while (next) {
    const following = next.nextElementSibling
    trailingList.appendChild(next)
    next = following
  }

  item.textContent = ''
  item.removeAttribute('data-list-marker-hidden')
  item.setAttribute('data-marker', marker)
  replacement.appendChild(item)
  parentList.after(replacement)
  if (trailingList.childElementCount > 0) {
    replacement.after(trailingList)
  }
  if (parentList.querySelector('li') === null) {
    parentList.remove()
  }
  placeCaretAtItemStart(reset, item)
  return true
}

export function convertListMarkerInput(reset: HTMLElement, range: Range): boolean {
  if (!range.collapsed) {
    return false
  }
  const block = topLevelBlock(reset, range.startContainer)
  if (!block) {
    return false
  }
  if (block.tagName === 'UL' || block.tagName === 'OL') {
    return convertListItemMarker(reset, block, range)
  }
  if (block.tagName !== 'P') {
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
  if (ordered) {
    applyOrderedListStart(list, marker)
  }
  const item = reset.ownerDocument.createElement('li')
  item.setAttribute('data-marker', marker)
  list.appendChild(item)
  block.replaceWith(list)
  placeCaretAtItemStart(reset, item)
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
