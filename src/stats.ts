export interface DocumentStats {
  words: number
  characters: number
}

const CJK_PATTERN = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/g
const WORD_PATTERN = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g

export function countStats(markdown: string): DocumentStats {
  const cjkCount = markdown.match(CJK_PATTERN)?.length ?? 0
  const wordCount = markdown.match(WORD_PATTERN)?.length ?? 0
  return {
    words: cjkCount + wordCount,
    characters: Array.from(markdown.replace(/\s/g, '')).length,
  }
}

export function formatStats(stats: DocumentStats): string {
  return `字数 ${stats.words} · 字符 ${stats.characters}`
}
