export interface HeadingItem {
  level: 1 | 2 | 3 | 4 | 5 | 6
  text: string
  index: number
}

export function extractHeadings(markdown: string): HeadingItem[] {
  const headings: HeadingItem[] = []
  let fenceChar = ''
  let fenceLength = 0
  let nextIndex = 0

  for (const line of markdown.split(/\r?\n/)) {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/)
    if (fenceMatch) {
      const marker = fenceMatch[1]
      const char = marker[0]
      if (!fenceChar) {
        fenceChar = char
        fenceLength = marker.length
        continue
      }
      const isClosingFence =
        char === fenceChar &&
        marker.length >= fenceLength &&
        /^\s*[`~]+\s*$/.test(line)
      if (isClosingFence) {
        fenceChar = ''
        fenceLength = 0
      }
      continue
    }
    if (fenceChar) {
      continue
    }

    const headingMatch = line.match(/^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/)
    if (!headingMatch) {
      continue
    }
    const level = headingMatch[1].length as HeadingItem['level']
    const text = headingMatch[2].trim()
    if (!text) {
      continue
    }
    headings.push({ level, text, index: nextIndex })
    nextIndex += 1
  }

  return headings
}

export function renderOutline(
  container: HTMLElement,
  headings: HeadingItem[],
  onSelect: (heading: HeadingItem) => void,
): void {
  container.replaceChildren()

  if (headings.length === 0) {
    const empty = document.createElement('div')
    empty.className = 'outline-empty'
    empty.textContent = '暂无大纲'
    container.appendChild(empty)
    return
  }

  for (const heading of headings) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = `outline-item outline-level-${heading.level}`
    button.dataset.index = String(heading.index)
    button.title = heading.text
    button.textContent = heading.text
    button.addEventListener('click', () => {
      onSelect(heading)
    })
    container.appendChild(button)
  }
}
