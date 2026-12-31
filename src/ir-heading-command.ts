const HEADING_TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6'])
const HEADING_MARKER_SELECTOR = ':scope > .vditor-ir__marker--heading'
const EMPTY_TEXT_PATTERN = /[\s\u200b\ufeff]/g

export interface HeadingBlockSnapshot {
  block: HTMLElement
  index: number
  start: number
  end: number
  empty: boolean
  siblings: Set<Element>
}

interface ContentPoint {
  node: Node
  offset: number
}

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

function headingMarker(block: HTMLElement): HTMLElement | null {
  return block.querySelector<HTMLElement>(HEADING_MARKER_SELECTOR)
}

function contentText(root: ParentNode & Node): string {
  root.querySelectorAll('.vditor-ir__marker--heading').forEach((marker) => marker.remove())
  return root.textContent ?? ''
}

function contentOffset(
  block: HTMLElement,
  marker: HTMLElement | null,
  node: Node,
  offset: number,
): number {
  if (marker && marker.contains(node)) {
    return 0
  }
  if (node === block) {
    let text = ''
    for (let index = 0; index < offset && index < block.childNodes.length; index += 1) {
      const child = block.childNodes[index]
      if (child === marker) {
        continue
      }
      text += child.textContent ?? ''
    }
    return text.length
  }
  const range = block.ownerDocument.createRange()
  try {
    if (marker) {
      range.setStartAfter(marker)
    } else {
      range.setStart(block, 0)
    }
    range.setEnd(node, offset)
  } catch {
    return 0
  }
  return contentText(range.cloneContents()).length
}

export function captureHeadingBlockSnapshot(
  reset: HTMLElement,
): HeadingBlockSnapshot | null {
  const selection = reset.ownerDocument.getSelection()
  if (!selection || selection.rangeCount !== 1) {
    return null
  }
  const range = selection.getRangeAt(0)
  if (!reset.contains(range.startContainer) || !reset.contains(range.endContainer)) {
    return null
  }
  const block = topLevelBlock(reset, range.startContainer)
  if (!block || block !== topLevelBlock(reset, range.endContainer)) {
    return null
  }
  if (block.tagName !== 'P' && !HEADING_TAGS.has(block.tagName)) {
    return null
  }
  const marker = headingMarker(block)
  const blockText = contentText(block.cloneNode(true) as HTMLElement)
  return {
    block,
    index: Array.from(reset.children).indexOf(block),
    start: contentOffset(block, marker, range.startContainer, range.startOffset),
    end: contentOffset(block, marker, range.endContainer, range.endOffset),
    empty: blockText.replace(EMPTY_TEXT_PATTERN, '') === '',
    siblings: new Set(Array.from(reset.children)),
  }
}

function locateContentPoint(
  block: HTMLElement,
  marker: HTMLElement | null,
  offset: number,
  fallback: { text: Text | null },
): ContentPoint {
  let remaining = Math.max(0, offset)
  let lastText: Text | null = null
  const walk = (parent: Node): ContentPoint | null => {
    for (const child of Array.from(parent.childNodes)) {
      if (child === marker) {
        continue
      }
      if (child === fallback.text) {
        return { node: child, offset: fallback.text.data.length }
      }
      if (child.nodeType === Node.TEXT_NODE) {
        const text = child as Text
        lastText = text
        if (remaining <= text.data.length) {
          return { node: text, offset: remaining }
        }
        remaining -= text.data.length
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const found = walk(child)
        if (found) {
          return found
        }
      }
    }
    return null
  }
  const found = walk(block)
  if (found) {
    return found
  }
  if (lastText) {
    const endText = lastText as Text
    return { node: endText, offset: endText.data.length }
  }
  if (!fallback.text) {
    const text = block.ownerDocument.createTextNode('\u200b')
    if (marker) {
      marker.after(text)
    } else {
      block.appendChild(text)
    }
    fallback.text = text
  }
  return { node: fallback.text, offset: fallback.text.data.length }
}

function isNewEmptyParagraph(element: Element): boolean {
  if (!(element instanceof HTMLElement) || element.tagName !== 'P') {
    return false
  }
  if (element.querySelector('img')) {
    return false
  }
  return (element.textContent ?? '').replace(EMPTY_TEXT_PATTERN, '') === ''
}

export function restoreHeadingSelection(
  reset: HTMLElement,
  snapshot: HeadingBlockSnapshot,
): boolean {
  const candidate =
    snapshot.block.isConnected &&
    snapshot.block.parentElement === reset &&
    HEADING_TAGS.has(snapshot.block.tagName)
      ? snapshot.block
      : reset.children[snapshot.index]
  if (
    !(candidate instanceof HTMLElement) ||
    candidate.parentElement !== reset ||
    !HEADING_TAGS.has(candidate.tagName)
  ) {
    return false
  }
  if (snapshot.empty) {
    Array.from(reset.children).forEach((child) => {
      if (child !== candidate && !snapshot.siblings.has(child) && isNewEmptyParagraph(child)) {
        child.remove()
      }
    })
  }
  const marker = headingMarker(candidate)
  const fallback: { text: Text | null } = { text: null }
  const start = locateContentPoint(candidate, marker, snapshot.start, fallback)
  const end = locateContentPoint(candidate, marker, snapshot.end, fallback)
  const range = reset.ownerDocument.createRange()
  range.setStart(start.node, start.offset)
  range.setEnd(end.node, end.offset)
  const selection = reset.ownerDocument.getSelection()
  if (!selection) {
    return false
  }
  selection.removeAllRanges()
  selection.addRange(range)
  return true
}
