const ZERO_WIDTH_PATTERN = /[\u200b\ufeff]/g
const LIST_MARKER_PATTERN = /^[^\S\r\n]*([-*+]|\d+\.) +$/
const TRAILING_MARKER_CONTENT_PATTERN =
  /^[^\S\r\n]*([-*+]|\d+\.) +(.+)$/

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

function placeCaretAtItemEnd(reset: HTMLElement, item: HTMLElement): void {
  const nextRange = reset.ownerDocument.createRange()
  nextRange.selectNodeContents(item)
  nextRange.collapse(false)
  const selection = reset.ownerDocument.getSelection()
  if (selection) {
    selection.removeAllRanges()
    selection.addRange(nextRange)
  }
}

function createListWithItem(
  reset: HTMLElement,
  marker: string,
): { list: HTMLElement; item: HTMLElement } {
  const doc = reset.ownerDocument
  const ordered = /\d/.test(marker)
  const list = doc.createElement(ordered ? 'ol' : 'ul')
  list.setAttribute('data-tight', 'true')
  list.setAttribute('data-marker', marker)
  list.setAttribute('data-block', '0')
  if (ordered) {
    applyOrderedListStart(list, marker)
  }
  const item = doc.createElement('li')
  item.setAttribute('data-marker', marker)
  list.appendChild(item)
  return { list, item }
}

function parseTrailingLineMarker(
  value: string,
  strip: (text: string) => string,
): { marker: string; content: string } | null {
  const normalized = strip(value)
  const markerOnly = LIST_MARKER_PATTERN.exec(normalized)
  if (markerOnly) {
    return { marker: markerOnly[1], content: '' }
  }
  const withContent = TRAILING_MARKER_CONTENT_PATTERN.exec(normalized)
  if (!withContent) {
    return null
  }
  return {
    marker: withContent[1],
    content: withContent[2].replace(ZERO_WIDTH_PATTERN, '').trim(),
  }
}

function trailingLineMarker(block: HTMLElement): {
  marker: string
  content: string
  removeMarkerLine: (replacement?: HTMLElement) => void
} | null {
  const lastChild = block.lastChild
  if (!lastChild) {
    return null
  }
  const strip = (value: string): string => value.replace(ZERO_WIDTH_PATTERN, '')

  if (lastChild instanceof HTMLElement && lastChild.tagName === 'P') {
    const text = strip(lastChild.textContent ?? '')
    const parsed = parseTrailingLineMarker(text, strip)
    if (!parsed) {
      return null
    }
    const prefix = strip(block.textContent ?? '')
    if (prefix.length <= text.length) {
      return null
    }
    return {
      marker: parsed.marker,
      content: parsed.content,
      removeMarkerLine: (replacement?: HTMLElement) => {
        if (replacement) {
          lastChild.replaceWith(replacement)
        } else {
          lastChild.remove()
        }
      },
    }
  }

  if (lastChild.nodeType !== Node.TEXT_NODE) {
    return null
  }
  const data = lastChild.textContent ?? ''
  const newlineIndex = data.lastIndexOf('\n')
  if (newlineIndex >= 0) {
    const suffix = data.slice(newlineIndex + 1)
    const parsed = parseTrailingLineMarker(suffix, strip)
    if (!parsed) {
      return null
    }
    const prefix = strip(block.textContent ?? '')
    if (prefix.length <= suffix.length) {
      return null
    }
    return {
      marker: parsed.marker,
      content: parsed.content,
      removeMarkerLine: () => {
        lastChild.textContent = data.slice(0, newlineIndex)
      },
    }
  }

  const previous = lastChild.previousSibling
  if (
    previous instanceof HTMLElement &&
    previous.tagName === 'BR'
  ) {
    const parsed = parseTrailingLineMarker(data, strip)
    if (!parsed) {
      return null
    }
    const prefix = strip(block.textContent ?? '')
    if (prefix.length <= data.length) {
      return null
    }
    return {
      marker: parsed.marker,
      content: parsed.content,
      removeMarkerLine: () => {
        lastChild.remove()
        previous.remove()
      },
    }
  }
  return null
}

function convertTrailingLineMarker(
  reset: HTMLElement,
  block: HTMLElement,
  range: Range,
): boolean {
  if (!block.contains(range.startContainer) || !isCaretAtBlockEnd(block, range)) {
    return false
  }
  const trailing = trailingLineMarker(block)
  if (!trailing) {
    return false
  }
  const { list, item } = createListWithItem(reset, trailing.marker)
  if (trailing.content) {
    item.textContent = trailing.content
  }
  if (block.tagName === 'LI') {
    trailing.removeMarkerLine()
    block.appendChild(list)
  } else {
    trailing.removeMarkerLine()
    block.after(list)
  }
  if (trailing.content) {
    placeCaretAtItemEnd(reset, item)
  } else {
    placeCaretAtItemStart(reset, item)
  }
  return true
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
    item.textContent = ''
    item.removeAttribute('data-list-marker-hidden')
    placeCaretAtItemStart(reset, item)
    return true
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
    if (convertListItemMarker(reset, block, range)) {
      return true
    }
    const item = closestListItem(reset, range.startContainer)
    if (!item || item.querySelector('ul, ol, img, input')) {
      return false
    }
    return convertTrailingLineMarker(reset, item, range)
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
    return convertTrailingLineMarker(reset, block, range)
  }
  const marker = match[1]
  const { list, item } = createListWithItem(reset, marker)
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
  container.addEventListener('compositionend', onInput)
  return () => {
    container.removeEventListener('input', onInput)
    container.removeEventListener('compositionend', onInput)
  }
}
