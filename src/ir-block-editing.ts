const HEADING_TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6'])
const HEADING_MARKER_SELECTOR = '.vditor-ir__marker--heading'
const EMPTY_TEXT_PATTERN = /[\s\u200b\ufeff]/g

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

function isHeading(element: HTMLElement): boolean {
  return HEADING_TAGS.has(element.tagName)
}

function isEmptyParagraph(element: HTMLElement): boolean {
  if (element.tagName !== 'P' || element.querySelector('img')) {
    return false
  }
  return (element.textContent ?? '').replace(EMPTY_TEXT_PATTERN, '') === ''
}

function isListElement(element: HTMLElement): boolean {
  return element.tagName === 'UL' || element.tagName === 'OL'
}

function isEmptyList(element: HTMLElement): boolean {
  if (!isListElement(element) || element.querySelector('img, input')) {
    return false
  }
  return (element.textContent ?? '').replace(EMPTY_TEXT_PATTERN, '') === ''
}

function isEmptyListItem(element: HTMLElement): boolean {
  if (
    element.tagName !== 'LI' ||
    element.querySelector('ul, ol, img, input')
  ) {
    return false
  }
  return (element.textContent ?? '').replace(EMPTY_TEXT_PATTERN, '') === ''
}

function closestListItem(reset: HTMLElement, node: Node): HTMLElement | null {
  let current: Element | null =
    node instanceof Element ? node : node.parentElement
  while (current && current !== reset) {
    if (current.tagName === 'LI') {
      return current as HTMLElement
    }
    current = current.parentElement
  }
  return null
}

function placeCaretInsideLastListItem(reset: HTMLElement, list: HTMLElement): void {
  const items = list.querySelectorAll('li')
  const last = items[items.length - 1]
  if (!last) {
    placeCaret(reset, list, false)
    return
  }
  const range = reset.ownerDocument.createRange()
  range.selectNodeContents(last)
  range.collapse(false)
  const selection = reset.ownerDocument.getSelection()
  if (!selection) {
    return
  }
  selection.removeAllRanges()
  selection.addRange(range)
}

function headingText(heading: HTMLElement): string {
  const marker = heading.querySelector(HEADING_MARKER_SELECTOR)
  return (heading.textContent ?? '').replace(marker?.textContent ?? '', '').replace(EMPTY_TEXT_PATTERN, '')
}

function isCaretAtBlockStart(block: HTMLElement, range: Range): boolean {
  const before = range.cloneRange()
  before.selectNodeContents(block)
  before.setEnd(range.startContainer, range.startOffset)
  const fragment = before.cloneContents()
  fragment.querySelectorAll(HEADING_MARKER_SELECTOR).forEach((marker) => marker.remove())
  return (fragment.textContent ?? '').replace(EMPTY_TEXT_PATTERN, '') === ''
}

function placeCaret(reset: HTMLElement, block: HTMLElement, atEnd: boolean): void {
  const range = reset.ownerDocument.createRange()
  const marker = atEnd ? null : block.querySelector(`:scope > ${HEADING_MARKER_SELECTOR}`)
  if (marker?.firstChild instanceof Text) {
    range.setStart(marker.firstChild, 0)
    range.collapse(true)
  } else if (atEnd) {
    range.selectNodeContents(block)
    range.collapse(false)
  } else {
    range.setStart(block, 0)
    range.collapse(true)
  }
  const selection = reset.ownerDocument.getSelection()
  if (!selection) {
    return
  }
  selection.removeAllRanges()
  selection.addRange(range)
}

function finish(reset: HTMLElement, event: KeyboardEvent): boolean {
  reset.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      inputType: event.key === 'Backspace' ? 'deleteContentBackward' : 'deleteContentForward',
    }),
  )
  event.preventDefault()
  event.stopPropagation()
  return true
}

export function handleIrBlockKeydown(reset: HTMLElement, event: KeyboardEvent): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
    return false
  }
  if (event.key !== 'Enter' && event.key !== 'Backspace' && event.key !== 'Delete') {
    return false
  }
  if (!(event.target instanceof Node) || !reset.contains(event.target)) {
    return false
  }
  const selection = reset.ownerDocument.getSelection()
  if (!selection || selection.rangeCount !== 1) {
    return false
  }
  const range = selection.getRangeAt(0)
  if (!range.collapsed) {
    return false
  }
  const block = topLevelBlock(reset, range.startContainer)
  if (!block) {
    return false
  }

  if (event.key === 'Enter' && isListElement(block)) {
    const item = closestListItem(reset, range.startContainer)
    if (
      item &&
      item.parentElement === block &&
      isEmptyListItem(item) &&
      item.nextElementSibling === null
    ) {
      const paragraph = reset.ownerDocument.createElement('p')
      paragraph.setAttribute('data-block', '0')
      if (block.querySelectorAll('li').length === 1) {
        block.replaceWith(paragraph)
      } else {
        item.remove()
        block.after(paragraph)
      }
      placeCaret(reset, paragraph, false)
      event.preventDefault()
      event.stopPropagation()
      return true
    }
  }

  if (isListElement(block)) {
    const item = closestListItem(reset, range.startContainer)
    if (item && item.parentElement !== block && isEmptyListItem(item)) {
      const parentList = item.parentElement as HTMLElement
      if (event.key === 'Backspace') {
        if (item.getAttribute('data-list-marker-hidden') !== 'true') {
          item.setAttribute('data-list-marker-hidden', 'true')
          placeCaret(reset, item, false)
          event.preventDefault()
          event.stopPropagation()
          return true
        }
        const previous = item.previousElementSibling
        const next = item.nextElementSibling
        const parentItem = parentList.parentElement
        item.remove()
        if (parentList.querySelector('li') === null) {
          parentList.remove()
        }
        if (previous instanceof HTMLElement) {
          placeCaret(reset, previous, true)
        } else if (next instanceof HTMLElement) {
          placeCaret(reset, next, false)
        } else if (
          parentItem instanceof HTMLElement &&
          parentItem.tagName === 'LI' &&
          reset.contains(parentItem)
        ) {
          placeCaret(reset, parentItem, true)
        }
        return finish(reset, event)
      }
      if (event.key === 'Enter' && item.nextElementSibling === null) {
        item.remove()
        if (parentList.querySelector('li') === null) {
          parentList.remove()
        }
        const paragraph = reset.ownerDocument.createElement('p')
        paragraph.setAttribute('data-block', '0')
        block.after(paragraph)
        placeCaret(reset, paragraph, false)
        event.preventDefault()
        event.stopPropagation()
        return true
      }
    }
  }

  if (event.key === 'Enter' && isHeading(block) && isCaretAtBlockStart(block, range)) {
    if (headingText(block) === '') {
      return false
    }
    const paragraph = reset.ownerDocument.createElement('p')
    paragraph.setAttribute('data-block', '0')
    paragraph.appendChild(reset.ownerDocument.createElement('br'))
    block.before(paragraph)
    placeCaret(reset, paragraph, false)
    event.preventDefault()
    event.stopPropagation()
    return true
  }

  if (
    (event.key === 'Backspace' || event.key === 'Delete') &&
    isHeading(block) &&
    headingText(block) === '' &&
    !block.querySelector('img')
  ) {
    const previous = block.previousElementSibling
    const next = block.nextElementSibling
    const preferPrevious = event.key === 'Backspace'
    let target: HTMLElement | null = null
    let atEnd = false
    if (preferPrevious && previous instanceof HTMLElement) {
      target = previous
      atEnd = true
    } else if (next instanceof HTMLElement) {
      target = next
    } else if (previous instanceof HTMLElement) {
      target = previous
      atEnd = true
    }
    if (!target) {
      const paragraph = reset.ownerDocument.createElement('p')
      paragraph.setAttribute('data-block', '0')
      paragraph.appendChild(reset.ownerDocument.createElement('br'))
      block.replaceWith(paragraph)
      placeCaret(reset, paragraph, false)
      return finish(reset, event)
    }
    block.remove()
    placeCaret(reset, target, atEnd)
    return finish(reset, event)
  }

  if (event.key === 'Backspace' && isHeading(block) && isCaretAtBlockStart(block, range)) {
    const previous = block.previousElementSibling
    if (previous instanceof HTMLElement && isEmptyParagraph(previous)) {
      previous.remove()
      placeCaret(reset, block, false)
      return finish(reset, event)
    }
    return false
  }

  if ((event.key === 'Backspace' || event.key === 'Delete') && isEmptyParagraph(block)) {
    const previous = block.previousElementSibling
    const next = block.nextElementSibling
    const preferPrevious = event.key === 'Backspace'
    let target: HTMLElement | null = null
    let atEnd = false
    if (preferPrevious && previous instanceof HTMLElement) {
      target = previous
      atEnd = true
    } else if (next instanceof HTMLElement) {
      target = next
    } else if (previous instanceof HTMLElement) {
      target = previous
      atEnd = true
    }
    if (!target) {
      return false
    }
    if (atEnd && isListElement(target)) {
      const beforeList = target.previousElementSibling
      block.remove()
      if (isEmptyList(target)) {
        target.remove()
        if (beforeList instanceof HTMLElement) {
          placeCaret(reset, beforeList, true)
        } else if (next instanceof HTMLElement) {
          placeCaret(reset, next, false)
        } else {
          const paragraph = reset.ownerDocument.createElement('p')
          paragraph.setAttribute('data-block', '0')
          paragraph.appendChild(reset.ownerDocument.createElement('br'))
          reset.appendChild(paragraph)
          placeCaret(reset, paragraph, false)
        }
      } else {
        placeCaretInsideLastListItem(reset, target)
      }
      return finish(reset, event)
    }
    block.remove()
    placeCaret(reset, target, atEnd)
    return finish(reset, event)
  }

  return false
}

export function setupIrBlockEditing(container: HTMLElement): () => void {
  const onKeydown = (event: KeyboardEvent): void => {
    const reset = container.querySelector<HTMLElement>('.vditor-ir .vditor-reset')
    if (reset) {
      handleIrBlockKeydown(reset, event)
    }
  }
  container.addEventListener('keydown', onKeydown, true)
  return () => container.removeEventListener('keydown', onKeydown, true)
}
