export type UnsavedChoice = 'save' | 'discard' | 'cancel'

const UNTITLED_NAME = '未命名'
const HEADING_NAME_MAX_LENGTH = 80
const LEADING_TEXT_MAX_LENGTH = 20
const RESERVED_WINDOWS_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i
const FENCE_PATTERN = /^\s{0,3}(`{3,}|~{3,})/

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/<[^>]*>/g, '')
}

function sanitizeFileName(text: string, maxLength: number): string {
  let name = text
    .replace(/[\u200b\ufeff]/g, '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!name) {
    return ''
  }
  if (RESERVED_WINDOWS_NAME.test(name)) {
    name = `_${name}`
  }
  const characters = Array.from(name)
  if (characters.length > maxLength) {
    name = characters.slice(0, maxLength).join('')
  }
  return name.replace(/[. ]+$/g, '').trim()
}

function withMarkdownExtension(name: string): string {
  if (!name) {
    return `${UNTITLED_NAME}.md`
  }
  return /\.md$/i.test(name) ? name : `${name}.md`
}

function findFirstLevelHeading(markdown: string): string | null {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  let inFence = false
  for (const line of lines) {
    if (FENCE_PATTERN.test(line)) {
      inFence = !inFence
      continue
    }
    if (inFence) {
      continue
    }
    const match = line.match(/^\s{0,3}#\s+(.+?)\s*$/)
    if (!match) {
      continue
    }
    const text = stripInlineMarkdown(
      match[1].replace(/\s+#+\s*$/, ''),
    ).trim()
    if (text) {
      return text
    }
  }
  return null
}

function findLeadingText(markdown: string): string | null {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  let inFence = false
  for (const rawLine of lines) {
    if (FENCE_PATTERN.test(rawLine)) {
      inFence = !inFence
      continue
    }
    if (inFence) {
      continue
    }
    let line = rawLine.trim()
    if (!line || /^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
      continue
    }
    line = line
      .replace(/^#{1,6}\s+/, '')
      .replace(/^(>\s*)+/, '')
      .replace(/^(?:[-*+]|\d+\.)\s+/, '')
      .replace(/^\[[ xX]\]\s+/, '')
    const text = stripInlineMarkdown(line).trim()
    if (text) {
      return text
    }
  }
  return null
}

export function suggestDocumentFileName(markdown: string): string {
  const heading = findFirstLevelHeading(markdown)
  if (heading) {
    const name = sanitizeFileName(heading, HEADING_NAME_MAX_LENGTH)
    if (name) {
      return withMarkdownExtension(name)
    }
  }
  const leading = findLeadingText(markdown)
  if (leading) {
    const name = sanitizeFileName(leading, LEADING_TEXT_MAX_LENGTH)
    if (name) {
      return withMarkdownExtension(name)
    }
  }
  return `${UNTITLED_NAME}.md`
}

export function isDirty(content: string, savedContent: string): boolean {
  return content !== savedContent
}

export function fileNameFromPath(path: string | null): string {
  if (!path) {
    return '未命名'
  }
  const trimmed = path.replace(/[\\/]+$/, '')
  if (!trimmed) {
    return '未命名'
  }
  const parts = trimmed.split(/[\\/]/)
  return parts[parts.length - 1] || '未命名'
}

export function windowTitle(path: string | null, dirty: boolean): string {
  return `${dirty ? '● ' : ''}${fileNameFromPath(path)} — Typora Lite`
}
