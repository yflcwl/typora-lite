const HEADING_TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6'])
const HEADING_MARKER_SELECTOR = '.vditor-ir__marker--heading'
const EMPTY_TEXT_PATTERN = /[\s\u200b\ufeff]/g
const TAB_INDENT = '    '
const BLOCK_TAGS = new Set([
  'BLOCKQUOTE',
  'DIV',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HR',
  'OL',
  'P',
  'PRE',
  'TABLE',
  'UL',
])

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

function isBlockNode(node: Node): node is HTMLElement {
  return (
    node instanceof HTMLElement &&
    (BLOCK_TAGS.has(node.tagName) || node.hasAttribute('data-block'))
  )
}

function wrapInlineContentInParagraph(item: HTMLElement): void {
  const doc = item.ownerDocument
  let paragraph: HTMLElement | null = null
  for (const child of Array.from(item.childNodes)) {
    if (isBlockNode(child)) {
      paragraph = null
      continue
    }
    if (!paragraph) {
      paragraph = doc.createElement('p')
      paragraph.setAttribute('data-block', '0')
      item.insertBefore(paragraph, child)
    }
    paragraph.appendChild(child)
  }
}

function makeListLoose(list: HTMLElement): void {
  list.removeAttribute('data-tight')
  for (const item of Array.from(list.children)) {
    if (item instanceof HTMLElement && item.tagName === 'LI') {
      wrapInlineContentInParagraph(item)
    }
  }
}

function convertNestedEmptyItemToParagraph(
  reset: HTMLElement,
  item: HTMLElement,
): HTMLElement | null {
  const nestedList = item.parentElement
  const parentItem = nestedList?.parentElement
  if (
    !(nestedList instanceof HTMLElement) ||
    (nestedList.tagName !== 'OL' && nestedList.tagName !== 'UL') ||
    !(parentItem instanceof HTMLElement) ||
    parentItem.tagName !== 'LI'
  ) {
    return null
  }
  item.remove()
  if (nestedList.querySelector('li') === null) {
    nestedList.remove()
  }
  const paragraph = reset.ownerDocument.createElement('p')
  paragraph.setAttribute('data-block', '0')
  paragraph.appendChild(reset.ownerDocument.createElement('br'))
  if (nestedList.isConnected) {
    nestedList.after(paragraph)
  } else {
    parentItem.appendChild(paragraph)
  }
  let list: HTMLElement | null = parentItem.parentElement
  while (list && list !== reset) {
    if (list.tagName === 'OL' || list.tagName === 'UL') {
      makeListLoose(list)
    }
    list = list.parentElement
  }
  placeCaret(reset, paragraph, false)
  return paragraph
}

function placeCaretInsideLastListItem(reset: HTMLElement, list: HTMLElement): void {
  const items = list.querySelectorAll('li')
  const last = items[items.length - 1]
  if (!last) {
    placeCaret(reset, list, false)
    return
  }
  placeCaret(reset, last, true)
}

function placeCaretInsideFirstListItem(reset: HTMLElement, list: HTMLElement): void {
  const first = list.querySelector('li')
  if (!first) {
    placeCaret(reset, list, false)
    return
  }
  const firstBlock = first.firstElementChild
  if (firstBlock instanceof HTMLElement && firstBlock.tagName === 'P') {
    placeCaret(reset, firstBlock, false)
    return
  }
  placeCaret(reset, first, false)
}

function placeCaretInListItem(
  reset: HTMLElement,
  item: HTMLElement,
  atEnd: boolean,
): void {
  const content = atEnd ? item.lastElementChild : item.firstElementChild
  if (content instanceof HTMLElement && content.tagName === 'P') {
    placeCaret(reset, content, atEnd)
    return
  }
  placeCaret(reset, item, atEnd)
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

function codeBlockContentForCaret(
  block: HTMLElement,
  atEnd: boolean,
): HTMLElement | null {
  const candidate = block.matches('[data-type="code-block"]')
    ? block
    : atEnd
      ? block.lastElementChild
      : block.firstElementChild
  if (
    !(candidate instanceof HTMLElement) ||
    !candidate.matches('[data-type="code-block"]')
  ) {
    return null
  }
  return candidate.querySelector<HTMLElement>(
    'pre.vditor-ir__marker--pre > code',
  )
}

function placeCaret(reset: HTMLElement, block: HTMLElement, atEnd: boolean): void {
  const range = reset.ownerDocument.createRange()
  const code = codeBlockContentForCaret(block, atEnd)
  if (code) {
    const text = code.firstChild
    if (text && text.nodeType === Node.TEXT_NODE) {
      const value = text.textContent ?? ''
      const offset = atEnd
        ? value.endsWith('\n')
          ? Math.max(0, value.length - 1)
          : value.length
        : 0
      range.setStart(text, offset)
      range.collapse(true)
    } else {
      range.selectNodeContents(code)
      range.collapse(atEnd)
    }
  } else {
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
  }
  const selection = reset.ownerDocument.getSelection()
  if (!selection) {
    return
  }
  selection.removeAllRanges()
  selection.addRange(range)
}

function prepareListItemTabSelection(
  reset: HTMLElement,
  event: KeyboardEvent,
): void {
  if (
    event.key !== 'Tab' ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey
  ) {
    return
  }
  const selection = reset.ownerDocument.getSelection()
  if (!selection || selection.rangeCount !== 1) {
    return
  }
  const range = selection.getRangeAt(0)
  if (!range.collapsed) {
    return
  }
  const item = closestListItem(reset, range.startContainer)
  if (!item) {
    return
  }
  const start = range.startContainer
  const recognizedByVditor =
    range.startOffset === 0 &&
    ((start.nodeType === Node.TEXT_NODE && start.previousSibling === null) ||
      (start.nodeType !== Node.TEXT_NODE && start.nodeName === 'LI'))
  if (recognizedByVditor) {
    return
  }
  const startElement =
    start instanceof Element ? start : start.parentElement
  const paragraph = startElement?.closest<HTMLElement>('p') ?? null
  if (
    !paragraph ||
    paragraph.parentElement !== item ||
    item.firstElementChild !== paragraph
  ) {
    return
  }
  const before = range.cloneRange()
  before.selectNodeContents(item)
  before.setEnd(range.startContainer, range.startOffset)
  if (
    (before.cloneContents().textContent ?? '').replace(
      EMPTY_TEXT_PATTERN,
      '',
    ) !== ''
  ) {
    return
  }
  const listItemRange = reset.ownerDocument.createRange()
  listItemRange.setStart(item, 0)
  listItemRange.collapse(true)
  selection.removeAllRanges()
  selection.addRange(listItemRange)
}

function closestCodeBlockContent(
  reset: HTMLElement,
  node: Node,
): HTMLElement | null {
  const element = node instanceof Element ? node : node.parentElement
  const pre = element?.closest<HTMLElement>('pre.vditor-ir__marker--pre')
  if (!pre || !reset.contains(pre)) {
    return null
  }
  const code = pre.querySelector<HTMLElement>(':scope > code')
  return code && code.contains(node) ? code : null
}

function textOffsetInCode(
  code: HTMLElement,
  node: Node,
  offset: number,
): number {
  const range = code.ownerDocument.createRange()
  range.setStart(code, 0)
  range.setEnd(node, offset)
  return range.toString().length
}

function setCodeSelection(
  code: HTMLElement,
  start: number,
  end: number,
): void {
  code.normalize()
  const text = code.firstChild
  if (!text || text.nodeType !== Node.TEXT_NODE) {
    return
  }
  const length = text.textContent?.length ?? 0
  const startOffset = Math.max(0, Math.min(start, length))
  const endOffset = Math.max(startOffset, Math.min(end, length))
  const range = code.ownerDocument.createRange()
  range.setStart(text, startOffset)
  range.setEnd(text, endOffset)
  const selection = code.ownerDocument.getSelection()
  if (!selection) {
    return
  }
  selection.removeAllRanges()
  selection.addRange(range)
}

function selectedLineStarts(text: string, start: number, end: number): number[] {
  const firstLineStart = text.lastIndexOf('\n', start - 1) + 1
  const lineStarts = [firstLineStart]
  let newline = text.indexOf('\n', firstLineStart)
  while (newline !== -1 && newline + 1 < end) {
    lineStarts.push(newline + 1)
    newline = text.indexOf('\n', newline + 1)
  }
  return lineStarts
}

function indentCodeBlockSelection(
  code: HTMLElement,
  start: number,
  end: number,
): { start: number; end: number } | null {
  const text = code.textContent ?? ''
  if (start === end) {
    code.textContent =
      text.slice(0, start) + TAB_INDENT + text.slice(start)
    return {
      start: start + TAB_INDENT.length,
      end: end + TAB_INDENT.length,
    }
  }
  const lineStarts = selectedLineStarts(text, start, end)
  let nextText = text
  for (let index = lineStarts.length - 1; index >= 0; index -= 1) {
    const offset = lineStarts[index]
    nextText = nextText.slice(0, offset) + TAB_INDENT + nextText.slice(offset)
  }
  code.textContent = nextText
  return {
    start: start + TAB_INDENT.length,
    end: end + lineStarts.length * TAB_INDENT.length,
  }
}

function outdentLeadingLength(text: string, lineStart: number): number {
  if (text[lineStart] === '\t') {
    return 1
  }
  let count = 0
  while (count < TAB_INDENT.length && text[lineStart + count] === ' ') {
    count += 1
  }
  return count
}

function outdentCodeBlockSelection(
  code: HTMLElement,
  start: number,
  end: number,
): { start: number; end: number; changed: boolean } {
  const text = code.textContent ?? ''
  const lineStarts = selectedLineStarts(text, start, end)
  const changes = lineStarts.map((lineStart) => ({
    start: lineStart,
    remove: outdentLeadingLength(text, lineStart),
  }))
  if (!changes.some((change) => change.remove > 0)) {
    return { start, end, changed: false }
  }
  let nextText = ''
  let cursor = 0
  for (const change of changes) {
    nextText += text.slice(cursor, change.start)
    cursor = change.start + change.remove
  }
  nextText += text.slice(cursor)
  code.textContent = nextText
  const mapOffset = (position: number): number => {
    let removed = 0
    for (const change of changes) {
      if (change.start >= position) {
        break
      }
      removed += Math.min(change.remove, position - change.start)
    }
    return position - removed
  }
  return {
    start: mapOffset(start),
    end: mapOffset(end),
    changed: true,
  }
}

function handleCodeBlockTab(
  reset: HTMLElement,
  event: KeyboardEvent,
): boolean {
  if (
    event.key !== 'Tab' ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.isComposing
  ) {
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
  const code = closestCodeBlockContent(reset, range.startContainer)
  if (
    !code ||
    closestCodeBlockContent(reset, range.endContainer) !== code
  ) {
    return false
  }
  const start = textOffsetInCode(code, range.startContainer, range.startOffset)
  const end = textOffsetInCode(code, range.endContainer, range.endOffset)
  let offsets: { start: number; end: number } | null
  if (event.shiftKey) {
    const result = outdentCodeBlockSelection(code, start, end)
    if (!result.changed) {
      event.preventDefault()
      event.stopPropagation()
      return true
    }
    offsets = result
  } else {
    offsets = indentCodeBlockSelection(code, start, end)
  }
  if (!offsets) {
    return false
  }
  event.preventDefault()
  event.stopPropagation()
  setCodeSelection(code, offsets.start, offsets.start)
  reset.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      inputType: event.shiftKey ? 'deleteContentBackward' : 'insertText',
    }),
  )
  const current = reset.ownerDocument.getSelection()
  const anchorNode = current?.anchorNode ?? null
  const updatedCode = anchorNode
    ? closestCodeBlockContent(reset, anchorNode)
    : null
  if (updatedCode) {
    setCodeSelection(updatedCode, offsets.start, offsets.end)
  }
  return true
}

function handleCodeBlockArrowUp(
  reset: HTMLElement,
  event: KeyboardEvent,
): boolean {
  if (
    event.key !== 'ArrowUp' ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.shiftKey ||
    event.isComposing
  ) {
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
  const code = closestCodeBlockContent(reset, range.startContainer)
  if (!code) {
    return false
  }
  const offset = textOffsetInCode(
    code,
    range.startContainer,
    range.startOffset,
  )
  const text = code.textContent ?? ''
  if (text.slice(0, offset).includes('\n')) {
    return false
  }
  const block = code.closest<HTMLElement>('[data-type="code-block"]')
  if (!block || block.parentElement !== reset || block.previousElementSibling) {
    return false
  }
  const paragraph = reset.ownerDocument.createElement('p')
  paragraph.setAttribute('data-block', '0')
  paragraph.appendChild(reset.ownerDocument.createElement('br'))
  block.before(paragraph)
  event.preventDefault()
  event.stopPropagation()
  placeCaret(reset, paragraph, false)
  reset.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      inputType: 'insertText',
    }),
  )
  return true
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
  prepareListItemTabSelection(reset, event)
  if (handleCodeBlockTab(reset, event)) {
    return true
  }
  if (handleCodeBlockArrowUp(reset, event)) {
    return true
  }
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
    if (
      (event.key === 'Backspace' || event.key === 'Delete') &&
      item &&
      item.parentElement === block &&
      isEmptyListItem(item)
    ) {
      const previous = item.previousElementSibling
      const next = item.nextElementSibling
      const preferPrevious = event.key === 'Backspace'
      const target =
        (preferPrevious ? previous : next) ?? (preferPrevious ? next : previous)
      if (target instanceof HTMLElement) {
        const atEnd = target === previous
        item.remove()
        placeCaretInListItem(reset, target, atEnd)
        return finish(reset, event)
      }
      const paragraph = reset.ownerDocument.createElement('p')
      paragraph.setAttribute('data-block', '0')
      paragraph.appendChild(reset.ownerDocument.createElement('br'))
      block.replaceWith(paragraph)
      placeCaret(reset, paragraph, false)
      return finish(reset, event)
    }
    const startElement =
      range.startContainer instanceof Element
        ? range.startContainer
        : range.startContainer.parentElement
    const paragraph = startElement?.closest<HTMLElement>('p') ?? null
    if (
      (event.key === 'Backspace' || event.key === 'Delete') &&
      item &&
      paragraph &&
      paragraph.parentElement === item &&
      isEmptyParagraph(paragraph)
    ) {
      const previous = paragraph.previousElementSibling
      const next = paragraph.nextElementSibling
      const preferPrevious = event.key === 'Backspace'
      const target =
        (preferPrevious ? previous : next) ?? (preferPrevious ? next : previous)
      paragraph.remove()
      if (target instanceof HTMLElement) {
        if (isListElement(target)) {
          if (target === previous) {
            placeCaretInsideLastListItem(reset, target)
          } else {
            placeCaretInsideFirstListItem(reset, target)
          }
        } else {
          placeCaret(reset, target, target === previous)
        }
      }
      return finish(reset, event)
    }
    if (item && item.parentElement !== block && isEmptyListItem(item)) {
      const parentList = item.parentElement as HTMLElement
      if (event.key === 'Backspace') {
        if (convertNestedEmptyItemToParagraph(reset, item)) {
          return finish(reset, event)
        }
        return false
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
    if (isListElement(target)) {
      const beforeList = target.previousElementSibling
      const targetIsNext = target === next
      block.remove()
      if (isEmptyList(target)) {
        target.remove()
        if (beforeList instanceof HTMLElement) {
          placeCaret(reset, beforeList, true)
        } else if (next instanceof HTMLElement && !targetIsNext) {
          placeCaret(reset, next, false)
        } else {
          const paragraph = reset.ownerDocument.createElement('p')
          paragraph.setAttribute('data-block', '0')
          paragraph.appendChild(reset.ownerDocument.createElement('br'))
          reset.appendChild(paragraph)
          placeCaret(reset, paragraph, false)
        }
      } else if (atEnd) {
        placeCaretInsideLastListItem(reset, target)
      } else {
        placeCaretInsideFirstListItem(reset, target)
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
