const BOLD_SENTINEL = '\u200a'
const CARET_SENTINEL = '\u200b'
const SKIP_TEXT_SELECTOR = 'code, pre, script, style, textarea, .vditor-ir__node'
const BLOCK_SELECTOR = 'p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote, div'
const RAW_BOLD_PATTERN = /\*\*((?:(?!\*\*)[^\r\n])+?)\*\*(?=[^\s\p{P}\p{S}])/gu
const EDGE_PUNCTUATION_PATTERN = /[\p{P}\p{S}]$/u
const NEXT_TEXT_PATTERN = /[^\s\p{P}\p{S}]/u
const installedLutes = new WeakSet<object>()

function createStrongNode(doc: Document, content: string): HTMLElement {
  const node = doc.createElement('span')
  node.setAttribute('data-type', 'strong')
  node.className = 'vditor-ir__node'
  const openMarker = doc.createElement('span')
  openMarker.className = 'vditor-ir__marker vditor-ir__marker--bi'
  openMarker.textContent = '**'
  const strong = doc.createElement('strong')
  strong.setAttribute('data-newline', '1')
  strong.textContent = content
  const closeMarker = doc.createElement('span')
  closeMarker.className = 'vditor-ir__marker vditor-ir__marker--bi'
  closeMarker.textContent = '**'
  node.append(openMarker, strong, closeMarker)
  return node
}

function nextMeaningfulTextNode(node: Node): Text | null {
  let current = node.nextSibling
  while (current) {
    if (current.nodeType === Node.TEXT_NODE) {
      if ((current.textContent ?? '') !== '') {
        return current as Text
      }
    } else if (!(current instanceof HTMLElement && current.tagName === 'WBR')) {
      return null
    }
    current = current.nextSibling
  }
  return null
}

export function convertUnparsedBoldHtml(html: string): string {
  if (!html.includes('**')) {
    return html
  }
  const template = document.createElement('template')
  template.innerHTML = html
  const doc = template.content.ownerDocument
  const walker = doc.createTreeWalker(template.content, NodeFilter.SHOW_TEXT)
  const targets: Text[] = []
  let current = walker.nextNode()
  while (current) {
    const textNode = current as Text
    const parent = textNode.parentElement
    if (parent && !parent.closest(SKIP_TEXT_SELECTOR)) {
      RAW_BOLD_PATTERN.lastIndex = 0
      if (RAW_BOLD_PATTERN.test(textNode.data)) {
        targets.push(textNode)
      }
    }
    current = walker.nextNode()
  }
  if (targets.length === 0) {
    return html
  }
  for (const textNode of targets) {
    const value = textNode.data
    RAW_BOLD_PATTERN.lastIndex = 0
    const fragment = doc.createDocumentFragment()
    let cursor = 0
    let match = RAW_BOLD_PATTERN.exec(value)
    while (match) {
      if (match.index > cursor) {
        fragment.appendChild(doc.createTextNode(value.slice(cursor, match.index)))
      }
      fragment.appendChild(createStrongNode(doc, match[1]))
      cursor = match.index + match[0].length
      match = RAW_BOLD_PATTERN.exec(value)
    }
    if (cursor < value.length) {
      fragment.appendChild(doc.createTextNode(value.slice(cursor)))
    }
    textNode.replaceWith(fragment)
  }
  return template.innerHTML
}

export function addBoldParseSentinels(html: string): {
  html: string
  changed: boolean
} {
  if (!html.includes('**')) {
    return { html, changed: false }
  }
  const template = document.createElement('template')
  template.innerHTML = html
  const doc = template.content.ownerDocument
  let changed = false

  const groups = new Map<Element, Text[]>()
  const walker = doc.createTreeWalker(template.content, NodeFilter.SHOW_TEXT)
  let current = walker.nextNode()
  while (current) {
    const textNode = current as Text
    const parent = textNode.parentElement
    if (parent && !parent.closest(SKIP_TEXT_SELECTOR)) {
      const block = parent.closest(BLOCK_SELECTOR) ?? parent
      const list = groups.get(block)
      if (list) {
        list.push(textNode)
      } else {
        groups.set(block, [textNode])
      }
    }
    current = walker.nextNode()
  }

  const insertions = new Map<Text, number[]>()
  const recordInsertion = (textNode: Text, offset: number): void => {
    const list = insertions.get(textNode)
    if (list) {
      list.push(offset)
    } else {
      insertions.set(textNode, [offset])
    }
    changed = true
  }

  for (const nodes of groups.values()) {
    const combined = nodes.map((node) => node.data).join('')
    if (!combined.includes('**')) {
      continue
    }
    RAW_BOLD_PATTERN.lastIndex = 0
    let match = RAW_BOLD_PATTERN.exec(combined)
    const positions: number[] = []
    while (match) {
      positions.push(match.index + match[0].length)
      match = RAW_BOLD_PATTERN.exec(combined)
    }
    if (positions.length === 0) {
      continue
    }
    let offset = 0
    let nodeIndex = 0
    for (const position of positions) {
      while (
        nodeIndex < nodes.length - 1 &&
        position > offset + nodes[nodeIndex].data.length
      ) {
        offset += nodes[nodeIndex].data.length
        nodeIndex += 1
      }
      const node = nodes[nodeIndex]
      const localOffset = Math.max(
        0,
        Math.min(node.data.length, position - offset),
      )
      recordInsertion(node, localOffset)
    }
  }

  for (const [node, offsets] of insertions) {
    const sorted = Array.from(new Set(offsets)).sort((a, b) => b - a)
    let value = node.data
    for (const offset of sorted) {
      value = value.slice(0, offset) + BOLD_SENTINEL + value.slice(offset)
    }
    node.data = value
  }

  const strongSpans = Array.from(
    template.content.querySelectorAll<HTMLElement>(
      'span.vditor-ir__node[data-type="strong"]',
    ),
  )
  for (const span of strongSpans) {
    if (span.parentElement?.closest('.vditor-ir__node')) {
      continue
    }
    const content = span.querySelector<HTMLElement>(':scope > strong')?.textContent ?? ''
    if (!EDGE_PUNCTUATION_PATTERN.test(content)) {
      continue
    }
    const nextText = nextMeaningfulTextNode(span)
    if (!nextText || !NEXT_TEXT_PATTERN.test(nextText.data[0] ?? '')) {
      continue
    }
    span.after(doc.createTextNode(BOLD_SENTINEL))
    changed = true
  }

  if (!changed) {
    return { html, changed: false }
  }
  return { html: template.innerHTML, changed: true }
}

function stripBoldSentinels(html: string): string {
  return html.includes(BOLD_SENTINEL)
    ? html.split(BOLD_SENTINEL).join('')
    : html
}

function addInlineCaretSentinels(html: string): string {
  if (
    (!html.includes('data-type="strong"') &&
      !html.includes('data-type="code"')) ||
    !html.includes('<wbr')
  ) {
    return html
  }
  const template = document.createElement('template')
  template.innerHTML = html
  const doc = template.content.ownerDocument
  let changed = false
  for (const span of Array.from(
    template.content.querySelectorAll<HTMLElement>(
      'span.vditor-ir__node[data-type="strong"], span.vditor-ir__node[data-type="code"]',
    ),
  )) {
    if (span.parentElement?.closest('.vditor-ir__node')) {
      continue
    }
    if (span.nextSibling instanceof HTMLElement && span.nextSibling.tagName === 'WBR') {
      span.nextSibling.before(doc.createTextNode(CARET_SENTINEL))
      changed = true
    }
    if (
      span.previousSibling instanceof HTMLElement &&
      span.previousSibling.tagName === 'WBR'
    ) {
      span.previousSibling.after(doc.createTextNode(CARET_SENTINEL))
      changed = true
    }
  }
  return changed ? template.innerHTML : html
}

export interface LuteMarkdownCompatTarget {
  Md2VditorIRDOM?: (markdown: string) => string
  SpinVditorIRDOM?: (html: string) => string
}

export function installLuteMarkdownCompat(
  lute: LuteMarkdownCompatTarget | null | undefined,
): void {
  if (!lute || installedLutes.has(lute)) {
    return
  }
  installedLutes.add(lute)

  const originalMd2 = lute.Md2VditorIRDOM
  if (typeof originalMd2 === 'function') {
    lute.Md2VditorIRDOM = (markdown: string): string =>
      convertUnparsedBoldHtml(originalMd2.call(lute, markdown))
  }

  const originalSpin = lute.SpinVditorIRDOM
  if (typeof originalSpin === 'function') {
    lute.SpinVditorIRDOM = (html: string): string => {
      const prepared = addBoldParseSentinels(html)
      const output = originalSpin.call(lute, prepared.html)
      const withoutSentinels = prepared.changed
        ? stripBoldSentinels(output)
        : output
      return addInlineCaretSentinels(convertUnparsedBoldHtml(withoutSentinels))
    }
  }
}
