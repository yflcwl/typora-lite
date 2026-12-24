import { describe, expect, it } from 'vitest'
import {
  fileNameFromPath,
  isDirty,
  suggestDocumentFileName,
  windowTitle,
} from './file-state'

describe('file-state', () => {
  it('isDirty compares current content with saved baseline', () => {
    expect(isDirty('abc', 'abc')).toBe(false)
    expect(isDirty('# 新标题', '# 旧标题')).toBe(true)
  })

  it('fileNameFromPath supports Windows and POSIX paths', () => {
    expect(fileNameFromPath(null)).toBe('未命名')
    expect(fileNameFromPath('')).toBe('未命名')
    expect(fileNameFromPath('C:\\notes\\日记 2026.md')).toBe('日记 2026.md')
    expect(fileNameFromPath('/home/me/a.md')).toBe('a.md')
  })

  it('windowTitle marks dirty documents with a leading dot', () => {
    expect(windowTitle(null, false)).toBe('未命名 — Typora Lite')
    expect(windowTitle('C:\\notes\\日记.md', true)).toBe('● 日记.md — Typora Lite')
  })

  it('suggestDocumentFileName uses the first level-1 heading', () => {
    expect(suggestDocumentFileName('# 我的笔记\n正文')).toBe('我的笔记.md')
    expect(suggestDocumentFileName('\n## 二级标题\n\n# 真正标题 #\n')).toBe(
      '真正标题.md',
    )
  })

  it('suggestDocumentFileName ignores headings inside fenced code blocks', () => {
    expect(
      suggestDocumentFileName('```bash\n# 注释\n```\n\n# 文档标题\n'),
    ).toBe('文档标题.md')
  })

  it('suggestDocumentFileName sanitizes markdown and invalid filename characters', () => {
    expect(suggestDocumentFileName('# **计划**: A/B?\n')).toBe('计划 A B.md')
    expect(suggestDocumentFileName('# CON\n')).toBe('_CON.md')
  })

  it('suggestDocumentFileName falls back to the first few characters', () => {
    expect(
      suggestDocumentFileName(
        '\n\n一二三四五六七八九十一二三四五六七八九十多余内容\n第二行',
      ),
    ).toBe('一二三四五六七八九十一二三四五六七八九十.md')
    expect(suggestDocumentFileName('**开始的**文字\n第二行')).toBe(
      '开始的文字.md',
    )
  })

  it('suggestDocumentFileName falls back to untitled for empty content', () => {
    expect(suggestDocumentFileName('')).toBe('未命名.md')
    expect(suggestDocumentFileName('   \n\n')).toBe('未命名.md')
  })
})
