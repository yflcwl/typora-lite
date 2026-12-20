import { describe, expect, it } from 'vitest'
import { countStats, formatStats } from './stats'

describe('stats', () => {
  it('counts_cjk_chars_and_latin_words', () => {
    expect(countStats('你好 Typora Lite 2026!')).toEqual({
      words: 5,
      characters: 17,
    })
  })

  it('counts_empty_markdown_as_zero', () => {
    expect(countStats('')).toEqual({ words: 0, characters: 0 })
    expect(countStats('  \n\t ')).toEqual({ words: 0, characters: 0 })
  })

  it('formats_stats', () => {
    expect(formatStats({ words: 3, characters: 8 })).toBe('字数 3 · 字符 8')
  })
})
